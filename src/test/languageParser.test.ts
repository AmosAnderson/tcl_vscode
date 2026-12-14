import * as assert from 'assert';
import { getExpressionWords, getScriptWords, isStaticWord, parseTclExpressionSubstitutions, parseTclList, parseTclScript, walkTclCommands } from '../utils/tclParser';

suite('Tcl source parser', () => {
    test('Tcl 9 expression comments hide substitutions while quoted and braced hashes remain data', () => {
        for (const newline of ['\n', '\r\n']) {
            const text = ['expr {{"#"}lt[real] && "#[inside]" ne $a(index#1) # $ignored [fake] \\', ' [continued]', ' && $keep# [tail]}'].join(newline);
            const expression = parseTclScript(text).commands[0].words[1];
            const parsed = parseTclExpressionSubstitutions(text, expression.contentStart, expression.contentEnd);
            assert.deepStrictEqual(parsed.errors, []);
            assert.deepStrictEqual(parsed.spans.map(s => text.slice(s.start, s.end)), ['[real]', '[inside]']);
            assert.deepStrictEqual(parsed.operands.map(s => text.slice(s.start, s.end)), ['{"#"}', '"#[inside]"', '$a(index#1)', '$keep']);
            assert.strictEqual(parsed.comments.length, 2);
            assert.deepStrictEqual(walkTclCommands(text).map(command => command.words[0].value), ['expr', 'real', 'inside']);
        }
    });

    test('Tcl 9 script positions leave lists, options and non-script arguments opaque', () => {
        for (const source of [
            'lfilter {x y} {not code} z {more data} {run $x $z}',
            'array for {k v} values {run $k $v}', 'foreachLine line {file name.txt} {run $line}',
            'timer idle {run}', 'timer in 5 milliseconds {run}', 'timer at 50 seconds {run}',
            'timerate -direct -overhead 1 {run} 10 3', 'dict filter {k v} script {k v} {run}',
            'switch -integer -- 1 {1 {run} default -}',
            'oo::define Example method Report -export {arg} {run $arg}',
            'oo::define Example private method read {arg} {run $arg}',
        ]) {
            const command = parseTclScript(source).commands[0];
            assert.deepStrictEqual(walkTclCommands(source).map(item => item.words[0].value), [command.words[0].value, 'run'], source);
        }
        for (const source of ['timer cancel {run}', 'timer sleep for 10 {run}', 'lfilter {*}$args {run}', 'lseq 1 .. {run}', 'const literal {run}', 'array default set items {run}', 'interp set child x {run}']) {
            assert.deepStrictEqual(getScriptWords(parseTclScript(source).commands[0]), [], source);
        }
    });

    test('Tcl 9 metaclasses, class methods and method visibility options have executable bodies', () => {
        for (const kind of ['oo::abstract', 'oo::singleton', 'oo::configurable']) {
            const text = `${kind} create C {initialize {setup}; classmethod make {} {factory}; private {method local {} {hidden}}; method public -unexport {} {call}}`;
            assert.deepStrictEqual(walkTclCommands(text).map(command => command.words[0].value),
                [kind, 'initialize', 'setup', 'classmethod', 'factory', 'private', 'method', 'hidden', 'method', 'call']);
            assert.deepStrictEqual(walkTclCommands(`${kind} new {method call {} {run}}`).map(command => command.words[0].value), [kind, 'method', 'run']);
        }
        for (const source of ['oo::class new {literal}', 'oo::object new {literal}', 'oo::object create O {literal}']) {
            assert.deepStrictEqual(getScriptWords(parseTclScript(source).commands[0]), []);
        }
    });

    test('non-ASCII spaces are word content in scripts and lists', () => {
        const text = 'list a\u00a0b \u2003 \ufeffvalue\vlast';
        const expected = ['list', 'a\u00a0b', '\u2003', '\ufeffvalue', 'last'];
        assert.deepStrictEqual(parseTclScript(text).commands[0].words.map(word => word.value), expected);
        assert.deepStrictEqual(parseTclList(text).words.map(word => word.value), expected);
        assert.ok(parseTclScript('list {a}\u00a0b').errors.length);
    });

    test('continuations preserve LF and CRLF offsets and respect escaped backslashes in comments', () => {
        for (const newline of ['\n', '\r\n']) {
            const text = ['# comment \\', 'still a comment', '# two \\\\', 'list a\\', '  {*}\\', '  {b\\', 'c}'].join(newline);
            const parsed = parseTclScript(text);
            assert.deepStrictEqual(parsed.errors, []);
            assert.strictEqual(parsed.commands.length, 1);
            const words = parsed.commands[0].words;
            assert.deepStrictEqual(words.map(word => word.value), ['list', 'a', '*', 'b\\' + newline + 'c']);
            assert.strictEqual(words[0].start, text.indexOf('list'));
            assert.strictEqual(words[2].expanded, false);
            assert.strictEqual(isStaticWord(words[3]), false);
        }
    });

    test('an if branch without an else keyword is still a script', () => {
        for (const keyword of ['', 'else ']) {
            const text = 'if {0} then {first} elseif {[check]} {second} ' + keyword + '{third; puts {data}}';
            const command = parseTclScript(text).commands[0];
            assert.deepStrictEqual(getExpressionWords(command).map(word => word.value), ['0', '[check]']);
            assert.deepStrictEqual(walkTclCommands(text).map(item => item.words[0].value), ['if', 'check', 'first', 'second', 'third', 'puts']);
        }
    });

    test('preserves literal words, embedded quotes, escaped braces and command comments', () => {
        const text = 'set a {[}; set b {a\\}b}; puts x"y;# [not code]\nputs $a\n';
        const parsed = parseTclScript(text);
        assert.deepStrictEqual(parsed.errors, []);
        assert.deepStrictEqual(parsed.commands.map(command => command.words[0].value), ['set', 'set', 'puts', 'puts']);
        assert.strictEqual(parsed.commands[0].words[2].value, '[');
        assert.strictEqual(parsed.commands[1].words[2].value, 'a\\}b');
        assert.strictEqual(parsed.commands[2].words[1].value, 'x"y');
    });

    test('tracks bracket substitutions and absolute nested spans', () => {
        const text = 'puts "x [list [string length {hello world}] ok] y"';
        const parsed = parseTclScript(text);
        assert.deepStrictEqual(parsed.errors, []);
        const word = parsed.commands[0].words[1];
        assert.strictEqual(word.substitutions[0].words[0].value, 'list');
        assert.strictEqual(text.slice(word.commandSubstitutions[0].start, word.commandSubstitutions[0].end), '[list [string length {hello world}] ok]');
        assert.deepStrictEqual(walkTclCommands(text).map(command => command.words[0].value), ['puts', 'list', 'string']);
    });

    test('walks executable bodies and expressions without entering data', () => {
        const text = 'proc sample {x} {\n if {[sample $x]} {sample 1}\n set literal {sample 2}\n switch $x {a {sample 3} default {sample 4}}\n}';
        const commands = walkTclCommands(text);
        assert.strictEqual(commands.filter(command => command.words[0].value === 'sample').length, 4);
        assert.ok(!commands.some(command => command.words[0].value === 'sample' && command.words[1]?.value === '2'));
    });

    test('Tcl lists preserve semicolons and nested default argument offsets', () => {
        const text = 'prefix x {y {a;b [literal]}} args suffix';
        const parsed = parseTclList(text, 7, text.indexOf(' suffix'));
        assert.deepStrictEqual(parsed.errors, []);
        assert.deepStrictEqual(parsed.words.map(word => word.value), ['x', 'y {a;b [literal]}', 'args']);
        assert.strictEqual(parsed.words[1].contentStart, 10);
    });

    test('rejects incomplete and malformed words without inventing closing delimiters', () => {
        for (const text of ['set x {abc', 'set x "abc', 'puts [list a', 'set x {a}suffix', 'puts "x"suffix', 'puts $arr(missing']) {
            assert.ok(parseTclScript(text).errors.length, text);
        }
        for (const text of ['puts }', 'puts ]', 'set x {[}', 'set x {"}', 'set x #value', 'puts $arr(a b)', 'puts $(' ]) {
            assert.deepStrictEqual(parseTclScript(text).errors, [], text);
        }
    });

    test('keeps Unicode array variable substitutions within one word', () => {
        const parsed = parseTclScript('puts $é(a b)');
        assert.deepStrictEqual(parsed.errors, []);
        assert.strictEqual(parsed.commands[0].words.length, 2);
        assert.strictEqual(parsed.commands[0].words[1].value, '$é(a b)');
    });

    test('declines body/expression inference for argument expansion', () => {
        for (const text of ['if {*}$args {set data {literal}}', 'proc {*}$args {set data {literal}}', 'expr {*}$args']) {
            const command = parseTclScript(text).commands[0];
            assert.deepStrictEqual(getScriptWords(command), []);
            assert.deepStrictEqual(getExpressionWords(command), []);
        }
    });
});
