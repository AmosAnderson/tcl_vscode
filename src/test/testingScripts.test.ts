import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { createTestExecutionScript, TEST_RESULT_PREFIX } from '../testing/testExecution';
import { createCoverageExecutionScript, COVERAGE_BEGIN, COVERAGE_END } from '../testing/coverageExecution';

suite('Tcl test and coverage execution', () => {
    let directory: string;

    setup(function () {
        if (spawnSync('tclsh', [], { input: 'exit 0\n', timeout: 5000 }).error) {
            this.skip();
        }
        directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tcl-runtime-tests-'));
    });

    teardown(() => {
        if (directory) { fs.rmSync(directory, { recursive: true, force: true }); }
    });

    function write(name: string, text: string): string {
        const file = path.join(directory, name);
        fs.writeFileSync(file, text);
        return file;
    }

    function execute(script: string) {
        const file = write('runner.tcl', script);
        return spawnSync('tclsh', [file], { cwd: directory, encoding: 'utf8', timeout: 5000 });
    }

    const declarations = [
        'package require tcltest',
        'namespace import ::tcltest::*',
        'test alpha-1.0 {passes} -body {expr {2 + 2}} -result 4',
        'test beta-1.0 {fails} -body {puts UNSELECTED_SIDE_EFFECT; expr {2 + 2}} -result 5',
        'test skipped-1.0 {skips} -constraints neverEnabled -body {error SHOULD_NOT_RUN} -result 0',
        'test {literal[1]* name} {exact name} -body {expr {3 + 3}} -result 6',
        'cleanupTests'
    ].join('\n');

    test('selects one imported declaration before sourcing and survives cleanupTests', () => {
        const file = write('sample.test', declarations);
        const result = execute(createTestExecutionScript(file, 'alpha-1.0', 'tcltest'));
        assert.strictEqual(result.status, 0, result.stderr);
        assert.ok(result.stdout.includes(`${TEST_RESULT_PREFIX}passed`), result.stdout);
        assert.ok(!result.stdout.includes('UNSELECTED_SIDE_EFFECT'), result.stdout);
        assert.match(result.stdout, /Total\s+1\s+Passed\s+1/);
    });

    test('preserves tcltest iteration counts when selecting a single test', function () {
        if (execute('package require tcltest\n::tcltest::configure -iterations 1').status !== 0) this.skip();
        const file = write('repeated.test', [
            'package require tcltest',
            '::tcltest::configure -iterations 3',
            'set n 0',
            '::tcltest::test repeated {selected} -body {incr n; return -level 0 ok} -result ok',
            '::tcltest::test other {unselected} -body {error UNSELECTED}',
            'puts "ran $n times"',
            '::tcltest::cleanupTests'
        ].join('\n'));
        const result = execute(createTestExecutionScript(file, 'repeated', 'tcltest'));
        assert.strictEqual(result.status, 0, result.stderr + result.stdout);
        assert.ok(result.stdout.includes(TEST_RESULT_PREFIX + 'passed'), result.stdout);
        assert.match(result.stdout, /ran 3 times/);
        assert.doesNotMatch(result.stdout, /UNSELECTED/);
    });

    test('retains a selected assertion failure after counters are cleared', () => {
        const file = write('sample.test', declarations);
        const result = execute(createTestExecutionScript(file, 'beta-1.0', 'tcltest'));
        assert.strictEqual(result.status, 1);
        assert.ok(result.stdout.includes(`${TEST_RESULT_PREFIX}failed`), result.stdout);
    });

    test('reports constraints as skipped and matches names literally', () => {
        const file = write('sample.test', declarations);
        const skipped = execute(createTestExecutionScript(file, 'skipped-1.0', 'tcltest'));
        assert.strictEqual(skipped.status, 0, skipped.stderr);
        assert.ok(skipped.stdout.includes(`${TEST_RESULT_PREFIX}skipped`), skipped.stdout);
        const exact = execute(createTestExecutionScript(file, 'literal[1]* name', 'tcltest'));
        assert.strictEqual(exact.status, 0, exact.stderr);
        assert.ok(exact.stdout.includes(`${TEST_RESULT_PREFIX}passed`), exact.stdout);
        assert.ok(!exact.stdout.includes('UNSELECTED_SIDE_EFFECT'));
    });

    test('procedure tests retain global scope and safely quote their source path', () => {
        const file = write('sample [literal] {path}.tcl', [
            'set value 7',
            'proc test_pass {} {global value; if {$value != 7} {error WRONG_SCOPE}}',
            'proc test_fail {} {error EXPECTED_FAILURE}'
        ].join('\n'));
        const passed = execute(createTestExecutionScript(file, 'test_pass', 'procedure'));
        assert.strictEqual(passed.status, 0, passed.stderr);
        assert.ok(passed.stdout.includes(`${TEST_RESULT_PREFIX}passed`));
        const failed = execute(createTestExecutionScript(file, 'test_fail', 'procedure'));
        assert.strictEqual(failed.status, 1);
        assert.match(failed.stderr, /EXPECTED_FAILURE/);
    });

    test('missing test cases fail instead of producing a false pass', () => {
        const file = write('sample.test', declarations);
        const result = execute(createTestExecutionScript(file, 'missing', 'tcltest'));
        assert.strictEqual(result.status, 1);
        assert.match(result.stderr, /Test not found/);
    });

    test('sourcing a test leaves its scalar and array globals intact', () => {
        for (const name of ['result', 'result(answer)']) {
            const file = write('globals.tcl', `set ${name} 42\nproc test_global {} {puts $::${name}}\n`);
            const result = execute(createTestExecutionScript(file, '::test_global', 'procedure'));
            assert.strictEqual(result.status, 0, result.stderr);
            assert.strictEqual(result.stdout.replace(/\r\n/g, '\n'), `42\n${TEST_RESULT_PREFIX}passed\n`);
        }
    });

    test('coverage preserves source semantics and records hits and unvisited branches', () => {
        const source = [
            'set literal {α first',
            'second}',
            'set value 7',
            'proc check {} {',
            '    global value',
            '    if {$value == 7} {',
            '        puts PASS',
            '    } else {',
            '        puts FAIL',
            '    }',
            '}',
            'puts $literal',
            'check',
            'switch $value {',
            '    7 {puts SEVEN}',
            '    default {puts OTHER}',
            '}'
        ].join('\n');
        const file = write('coverage [literal].tcl', source);
        const native = spawnSync('tclsh', [file], { cwd: directory, encoding: 'utf8', timeout: 5000 });
        const covered = execute(createCoverageExecutionScript([file], [directory]));
        assert.strictEqual(covered.status, 0, covered.stderr);
        assert.strictEqual(covered.stdout.split(COVERAGE_BEGIN)[0], native.stdout);
        const report = covered.stdout.split(COVERAGE_BEGIN)[1].split(COVERAGE_END)[0];
        assert.match(report, /^LINE:7:1$/m);
        assert.match(report, /^LINE:9:0$/m);
        assert.match(report, /^LINE:16:0$/m);
        assert.ok(!/^LINE:2:/m.test(report), 'Multiline literal content is not executable');
        assert.ok(!fs.existsSync(path.join(directory, 'coverage.dat')), 'No stale shared coverage file');
    });

    test('coverage preserves Tcl 9.1 filtering, timers, child interpreter variables and substitutions', function () {
        if (execute('package require Tcl 9.1').status !== 0) this.skip();
        const file = write('modern.tcl', [
            'const threshold 0d2',
            'set selected [lfilter n [lseq 1 to 4] {expr {$n > $threshold}}]',
            'set child [interp create -safe]',
            'interp set $child items $selected',
            'set text [interp set $child items]',
            'interp delete $child',
            'switch -integer [llength $text] { 0x2 {set result [subst -variables {items=$text}]} }',
            'timer in 0 ms {set done 1}',
            'vwait done',
            'puts [list $result [regexp {4\\z} $text] [divmod 17 5]]'
        ].join('\n'));
        const covered = execute(createCoverageExecutionScript([file], [directory]));
        assert.strictEqual(covered.status, 0, covered.stderr + covered.stdout);
        assert.strictEqual(covered.stdout.split(COVERAGE_BEGIN)[0].trim(), '{items=3 4} 1 {3 2}');
        assert.match(covered.stdout, /^LINE:10:[1-9]\d*$/m);
    });

    test('coverage compiles uncalled procedure bodies without evaluating substitutions', () => {
        const file = write('uncalled.tcl', [
            'proc never_called {} {',
            '    set value [error COVERAGE_MUST_NOT_EVALUATE]',
            '    if {$value} {',
            '        puts UNVISITED_TRUE',
            '    } else {',
            '        puts UNVISITED_FALSE',
            '    }',
            '}',
            'puts FINISHED'
        ].join('\n'));
        const covered = execute(createCoverageExecutionScript([file], [directory]));
        assert.strictEqual(covered.status, 0, covered.stderr);
        assert.strictEqual(covered.stdout.split(COVERAGE_BEGIN)[0].replace(/\r\n/g, '\n'), 'FINISHED\n');
        const report = covered.stdout.split(COVERAGE_BEGIN)[1].split(COVERAGE_END)[0];
        assert.match(report, /^LINE:2:0$/m);
        assert.match(report, /^LINE:4:0$/m);
        assert.match(report, /^LINE:6:0$/m);
        assert.match(report, /^LINE:9:1$/m);
    });

    test('coverage reporting does not write into user globals', () => {
        const file = write('globals.tcl', [
            'set file(1) first',
            'set lines(1) first',
            'set line(1) first',
            'set fileHex(1) first'
        ].join('\n'));
        const covered = execute(createCoverageExecutionScript([file], [directory]));
        assert.strictEqual(covered.status, 0, covered.stderr);
        assert.match(covered.stdout, /^LINE:4:1$/m);
        assert.ok(covered.stdout.includes(COVERAGE_END));
    });

    test('coverage runs procedure tests and handles empty input', () => {
        const file = write('procedure.tcl', 'proc test_one {} {puts PROCEDURE_RAN}\n');
        const result = execute(createCoverageExecutionScript([file], [directory]));
        assert.strictEqual(result.status, 0, result.stderr);
        assert.match(result.stdout, /PROCEDURE_RAN/);
        const empty = execute(createCoverageExecutionScript([], [directory]));
        assert.strictEqual(empty.status, 0, empty.stderr);
        assert.ok(empty.stdout.includes(COVERAGE_BEGIN));
    });

    test('coverage retains reports but signals assertion and source failures', () => {
        const file = write('failing.test', declarations);
        const failed = execute(createCoverageExecutionScript([file], [directory]));
        assert.strictEqual(failed.status, 1, failed.stdout + failed.stderr);
        assert.ok(failed.stdout.includes(COVERAGE_END), 'Failure must not discard measured coverage');
        const broken = write('broken.tcl', 'set value 1\nerror EXPECTED_SOURCE_ERROR\n');
        const sourceError = execute(createCoverageExecutionScript([broken], [directory]));
        assert.strictEqual(sourceError.status, 1);
        assert.match(sourceError.stderr, /EXPECTED_SOURCE_ERROR/);
        assert.ok(sourceError.stdout.includes(COVERAGE_END));
    });
});
