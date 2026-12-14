/**
 * Shared TCL utility functions used across multiple providers.
 */

import * as os from 'os';
import * as path from 'path';
import * as crypto from 'crypto';
import * as fs from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

/** Escape special regex characters in a literal string. */
export function escapeRegex(lit: string): string {
    return lit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Each extension host owns a private directory, even when several windows run tests. */
export class TclTempFiles {
    private directory?: string;

    public createPath(label: string): string {
        if (!/^\w+$/.test(label)) throw new Error('Invalid Tcl temporary file label');
        this.directory ??= fs.mkdtempSync(path.join(os.tmpdir(), 'tcl-vscode-'));
        return path.join(this.directory, `tcl_${label}_${crypto.randomUUID()}.tcl`);
    }

    public dispose(): void {
        if (!this.directory) return;
        try {
            fs.rmSync(this.directory, { recursive: true, force: true });
        } catch { /* A child process may still hold a file on Windows. */ }
        this.directory = undefined;
    }
}

export const tempTclFiles = new TclTempFiles();

export function createTempTclPath(label: string): string {
    return tempTclFiles.createPath(label);
}

/** Normalize a file path to forward slashes (for embedding in TCL scripts). */
export function toForwardSlashes(p: string): string {
    return p.replace(/\\/g, '/');
}

/**
 * Escape a string for safe embedding inside a TCL double-quoted context.
 * Handles backslashes, double quotes, dollar signs, and square brackets.
 */
export function escapeTclString(str: string): string {
    return str
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/\[/g, '\\[')
        .replace(/\]/g, '\\]');
}

/**
 * Resolve a command name to an absolute path, similar to Unix `which`.
 * Returns the resolved path or `null` if not found.
 */
export async function which(cmd: string): Promise<string | null> {
    // If it's already an absolute path, just check existence
    if (path.isAbsolute(cmd)) {
        return fs.existsSync(cmd) ? cmd : null;
    }

    try {
        const command = process.platform === 'win32' ? 'where' : 'which';
        const { stdout } = await execFileAsync(command, [cmd], { timeout: 5000 });
        const resolved = stdout.trim().split(/\r?\n/)[0];
        return resolved || null;
    } catch {
        return null;
    }
}

/**
 * Count consecutive backslashes ending at (and including) position `pos` in `str`,
 * walking backwards from `pos - 1`.  Useful for determining whether a character
 * at `pos` is escaped (odd count) or literal (even count).
 */
export function countBackslashes(str: string, pos: number): number {
    let count = 0;
    let checkPos = pos - 1;
    while (checkPos >= 0 && str[checkPos] === '\\') {
        count++;
        checkPos--;
    }
    return count;
}

/**
 * Starting from an opening brace at `openIdx`, find the index of the
 * matching closing brace, respecting string quoting and backslash escapes.
 * Returns -1 if no match is found.
 */
export function findMatchingBrace(text: string, openIdx: number): number {
    let depth = 0;
    let inString = false;

    for (let i = openIdx; i < text.length; i++) {
        const char = text[i];

        // TCL only uses double-quote for string quoting, not single-quote
        if (char === '"') {
            const isEscaped = countBackslashes(text, i) % 2 === 1;

            if (!isEscaped) {
                inString = !inString;
            }
            continue;
        }

        if (!inString) {
            if (char === '{') {
                depth++;
            } else if (char === '}') {
                depth--;
                if (depth === 0) {
                    return i;
                }
            }
        }
    }
    return -1;
}

/**
 * For each line in `lines`, compute whether the line starts inside a
 * multiline double-quoted string.  Returns a boolean array of the same
 * length as `lines` where `true` means the line is a continuation of a
 * string that opened on a previous line.
 *
 * Comments are honored consistently with `TclDiagnosticProvider.validateBasicSyntax`:
 * a `#` at command position (line start or after whitespace) while not inside a
 * string terminates scanning for the remainder of that line, so quote characters
 * inside comments do not toggle string state.
 */
export function computeMultilineStringLines(lines: string[]): boolean[] {
    const result: boolean[] = new Array(lines.length).fill(false);
    let inString = false;

    for (let i = 0; i < lines.length; i++) {
        result[i] = inString;
        const line = lines[i];
        for (let c = 0; c < line.length; c++) {
            const ch = line[c];
            if (ch === '"' && countBackslashes(line, c) % 2 === 0) {
                inString = !inString;
                continue;
            }
            // A `#` at command position starts a comment that runs to end of line.
            // Quote characters inside the comment must not toggle string state.
            if (!inString && ch === '#' && (c === 0 || /\s/.test(line[c - 1]))) {
                break;
            }
        }
    }
    return result;
}
