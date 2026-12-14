import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { TCL_MATH_FUNCTIONS } from '../data/tclCommands';

interface Rule {
    name?: string;
    include?: string;
    match?: string;
    begin?: string;
    end?: string;
    patterns?: Rule[];
}

function readJson(file: string) {
    return JSON.parse(fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8'));
}

const grammar: Rule & { repository: Record<string, Rule> } = readJson('syntaxes/tcl.tmLanguage.json');
const snippets: Record<string, { prefix: string; body: string[] }> = readJson('snippets/tcl.json');

// These individual rules use the regular expression subset common to JS and Oniguruma.
function matchRule(group: string, text: string) {
    const root = grammar.repository[group];
    for (const rule of root.patterns ?? [root]) {
        const pattern = rule.match ?? rule.begin;
        if (!pattern) continue;
        const match = new RegExp(pattern, 'u').exec(text);
        if (match?.index === 0) return { name: rule.name, text: match[0], captures: match.slice(1) };
    }
    return undefined;
}

suite('Tcl TextMate grammar', () => {
    test('all named includes resolve to repository rules', () => {
        function check(rule: Rule): void {
            if (rule.include?.startsWith('#')) assert.ok(grammar.repository[rule.include.slice(1)], rule.include);
            rule.patterns?.forEach(check);
        }
        check(grammar);
        Object.values(grammar.repository).forEach(check);
    });

    test('matches whole Tcl 9 numbers including radix prefixes and separators', () => {
        const numbers = {
            'integer.decimal': ['0123', '089', '0D001', '0d1__000', '1_000_000'],
            'integer.hexadecimal': ['0xDEAD_beef', '0X0__a'],
            'integer.octal': ['0o7_77', '0O00'],
            'integer.binary': ['0b10__10', '0B1'],
            float: ['.25', '3.', '1.2_3e+4', '6_6E-1_2', 'Inf', 'NaN']
        };
        for (const [kind, values] of Object.entries(numbers)) {
            for (const value of values) {
                const token = matchRule('numbers', value);
                assert.strictEqual(token?.text, value, value);
                assert.strictEqual(token?.name, `constant.numeric.${kind}.tcl`, value);
            }
        }
        for (const invalid of ['0x_1', '0b12', '0o8', '0d_1', '1_.0', '1._2', '12_', '1e_2']) {
            assert.strictEqual(matchRule('numbers', invalid), undefined, invalid);
        }
    });

    test('preserves shifts and recognizes Tcl 9 comparisons, expression comments and math functions', () => {
        for (const op of ['lt', 'le', 'gt', 'ge', 'eq', 'ne', 'in', 'ni', '<<', '>>', '<=', '>=', '!=', '**']) {
            assert.strictEqual(matchRule('operators', op)?.text, op);
        }
        for (const { name: fn } of TCL_MATH_FUNCTIONS) {
            assert.strictEqual(matchRule('math-functions', `${fn}(1)`)?.text, fn);
            assert.strictEqual(matchRule('math-functions', fn), undefined);
        }
        assert.strictEqual(matchRule('expression', '# explanation} else {')?.text, '# explanation');
        assert.strictEqual(matchRule('comments', 'puts #abc'), undefined);
    });

    test('recognizes qualified declarations and respects Tcl variable boundaries', () => {
        assert.deepStrictEqual(matchRule('proc-definition', '::proc ::test::café-run {} {}')?.captures, ['::proc', '::test::café-run']);
        assert.deepStrictEqual(matchRule('namespace-definition', 'namespace eval ::app::ui {')?.captures, ['namespace', 'eval', '::app::ui']);
        for (const type of ['class', 'abstract', 'singleton', 'configurable']) {
            const declaration = `::oo::${type} create ::app::Model {`;
            assert.strictEqual(matchRule('class-definition', declaration)?.captures[2], '::app::Model');
        }
        assert.strictEqual(matchRule('proc-definition', 'classmethod build {} {}')?.captures[1], 'build');
        assert.strictEqual(matchRule('variables', '$::ns::keys($i)')?.name, 'variable.other.array.tcl');
        assert.strictEqual(matchRule('variables', '$1:two')?.text, '$1');
        assert.strictEqual(matchRule('variables', '${::ns::with spaces}')?.text, '${::ns::with spaces}');
        assert.strictEqual(matchRule('argument-expansion', '{*}$args')?.text, '{*}');
        assert.strictEqual(matchRule('argument-expansion', '{*} $args'), undefined);
    });

    test('highlights Tcl 9.0 and 9.1 commands without matching longer names', () => {
        for (const command of ['const', 'coroinject', 'coroprobe', 'fpclassify', 'ledit', 'lpop', 'lremove', 'lseq', 'zipfs',
            'readFile', 'writeFile', 'lfilter', '::lfilter', 'unicode', 'timer', 'divmod', 'frexp', 'modf', 'remquo']) {
            assert.strictEqual(matchRule('builtin-commands', command)?.text, command);
            assert.strictEqual(matchRule('builtin-commands', command + '-helper'), undefined);
        }
        for (const command of ['timer in', 'unicode tonfkc', 'dict getdef', 'array for', 'interp set', 'clock monotonic']) {
            assert.strictEqual(matchRule('builtin-commands', command)?.text, command);
        }
        for (const command of ['tcl::process', '::tcl::registry', '::tcl::build-info']) {
            assert.strictEqual(matchRule('qualified-commands', command)?.text, command);
        }
        assert.strictEqual(matchRule('control-keywords', 'foreachLine')?.text, 'foreachLine');
    });

    test('snippets keep Tcl dollar signs literal and use script bodies for lfilter', () => {
        const bodies = new Map(Object.values(snippets).map(snippet => [snippet.prefix, snippet.body.join('\n')]));
        assert.strictEqual(bodies.size, Object.keys(snippets).length);
        for (const prefix of ['const', 'lseq', 'array_for', 'foreachLine', 'oo_configurable', 'oo_classmethod',
            'lfilter', 'timer_in', 'unicode', 'divmod', 'switch_integer', 'subst_variables']) {
            const body = bodies.get(prefix);
            assert.ok(body, prefix);
            assert.doesNotMatch(body, /(?<!\\)\$[a-zA-Z_]/, prefix);
        }
        assert.ok(bodies.get('lfilter')?.includes('expr {\\$${2:item}'));
    });
});
