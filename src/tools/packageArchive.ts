import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import { gunzip } from 'zlib';

const decompress = promisify(gunzip);

async function readArchive(archive: string): Promise<Buffer> {
    const file = await fs.promises.open(archive, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
    try {
        const stat = await file.stat();
        if (!stat.isFile()) throw new Error('Package archive must be a regular file');
        if (stat.size > 64 * 1024 * 1024) throw new Error('Package archive exceeds 64 MiB');
        // Keep the read bounded even if the file grows after stat().
        const bytes = Buffer.alloc(stat.size);
        for (let offset = 0; offset < bytes.length;) {
            const { bytesRead } = await file.read(bytes, offset, bytes.length - offset);
            if (!bytesRead) throw new Error('Truncated package archive');
            offset += bytesRead;
        }
        return bytes;
    } finally { await file.close(); }
}

/** Extract regular files from a bounded ustar archive. Links and special entries are rejected. */
export async function extractPackageArchive(archive: string, destination: string): Promise<void> {
    const bytes = await readArchive(archive);
    const data = /\.(tgz|gz)$/i.test(archive) ? await decompress(bytes, { maxOutputLength: 128 * 1024 * 1024 }) : bytes;
    const entries: { target: string; data?: Buffer }[] = [];
    const root = path.resolve(destination);
    const files = new Set<string>();
    for (let offset = 0; offset + 512 <= data.length;) {
        const header = data.subarray(offset, offset + 512);
        if (header.every(byte => byte === 0)) break;
        if (entries.length >= 10000) throw new Error('Package archive exceeds 10000 entries');
        const field = (start: number, length: number) => header.subarray(start, start + length).toString('utf8').replace(/\0.*$/, '');
        const checksum = parseInt(field(148, 8).trim(), 8);
        const actual = header.reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0);
        if (actual !== checksum) throw new Error('Invalid tar header checksum');
        const sizeText = field(124, 12).trim();
        if (!/^[0-7]+$/.test(sizeText)) throw new Error('Unsupported tar size encoding');
        const size = parseInt(sizeText, 8);
        const name = [field(345, 155), field(0, 100)].filter(Boolean).join('/');
        const normalized = name.replace(/^\.\//, '');
        if (path.posix.isAbsolute(normalized) || normalized.includes('\\') || /^[A-Za-z]:/.test(normalized) || normalized.split('/').includes('..')) {
            throw new Error('Archive contains a path outside its destination');
        }
        const type = field(156, 1);
        if (!['', '0', '5'].includes(type)) throw new Error('Only regular files and directories are supported in package archives');
        if (offset + 512 + Math.ceil(size / 512) * 512 > data.length) throw new Error('Truncated package archive');
        const target = path.resolve(root, normalized);
        if (target !== root && !target.startsWith(root + path.sep)) throw new Error('Unsafe archive path');
        if (type !== '5') {
            if (target === root || files.has(target)) throw new Error('Invalid or duplicate archive file');
            files.add(target);
        }
        entries.push({ target, data: type === '5' ? undefined : data.subarray(offset + 512, offset + 512 + size) });
        offset += 512 + Math.ceil(size / 512) * 512;
    }
    if (!entries.length) throw new Error('Empty or unsupported package archive');
    // A pre-existing directory tree could redirect writes through links.
    await fs.promises.mkdir(root, { recursive: true });
    if (!(await fs.promises.lstat(root)).isDirectory() || (await fs.promises.readdir(root)).length) {
        throw new Error('Extraction requires an empty directory');
    }
    for (const entry of entries) {
        if (entry.data) {
            await fs.promises.mkdir(path.dirname(entry.target), { recursive: true });
            await fs.promises.writeFile(entry.target, entry.data, { flag: 'wx' });
        } else await fs.promises.mkdir(entry.target, { recursive: true });
    }
}
