import * as assert from 'assert';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { TclProjectTemplates } from '../tools/projectTemplates';

suite('Local web server scaffold', () => {
    test('serves files from the project and echoes UTF-8 with byte-accurate headers', async function () {
        if (spawnSync('tclsh', [], { input: 'exit 0\n' }).error) this.skip();
        const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tcl-web-test-'));
        try {
            const project = path.join(directory, 'project');
            await new TclProjectTemplates().createProject('web-server', project);
            // Exercise the real request parser without opening a listening socket.
            const runner = path.join(directory, 'request.tcl');
            fs.writeFileSync(runner, `
source project/server.tcl
rename send_response write_response
proc send_response {client status type body} {
    write_response stdout $status $type $body
}
fconfigure stdin -translation crlf -encoding iso8859-1
handle_request stdin
`);
            const request = (input: string, status: number) => {
                const response = spawnSync('tclsh', [runner], { cwd: directory, input, timeout: 5000 });
                assert.strictEqual(response.status, 0, response.stderr?.toString());
                const start = response.stdout.indexOf('\r\n\r\n');
                assert.ok(start > 0);
                const headers = response.stdout.subarray(0, start).toString();
                const body = response.stdout.subarray(start + 4);
                assert.ok(headers.startsWith(`HTTP/1.1 ${status} `), headers);
                assert.ok(headers.split('\r\n').includes(`Content-Length: ${body.length}`));
                return body;
            };
            const index = fs.readFileSync(path.join(project, 'public/index.html'));
            assert.deepStrictEqual(request('GET / HTTP/1.1\r\n\r\n', 200), index);
            assert.strictEqual(request('GET /missing HTTP/1.1\r\n\r\n', 404).toString(), 'File not found');
            request('invalid\r\n\r\n', 400);
            request('POST /api/echo HTTP/1.1\r\nContent-Length: 1048577\r\n\r\n', 413);
            const body = 'こんにちは "Tcl" \\ \t\r\n';
            const echoed = request(`POST /api/echo HTTP/1.1\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`, 200);
            assert.deepStrictEqual(JSON.parse(echoed.toString()), { received: body });
        } finally { fs.rmSync(directory, { recursive: true, force: true }); }
    });
});
