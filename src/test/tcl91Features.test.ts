import * as assert from 'assert';
import * as vscode from 'vscode';
import { TclCompletionItemProvider } from '../providers/completionProvider';
import { TclHoverProvider } from '../providers/hoverProvider';
import { TclSignatureHelpProvider } from '../providers/signatureHelpProvider';

suite('Tcl 9.1 editing', () => {
    const source = new vscode.CancellationTokenSource();
    const provider = new TclCompletionItemProvider(() => ['examplePackage']);
    suiteTeardown(() => { source.dispose(); provider.dispose(); });

    async function cursor(text: string) {
        const offset = text.indexOf('|');
        assert.ok(offset >= 0);
        const document = await vscode.workspace.openTextDocument({ language: 'tcl', content: text.replace('|', '') });
        return { document, position: document.positionAt(offset) };
    }

    async function complete(text: string) {
        const { document, position } = await cursor(text);
        const result = await provider.provideCompletionItems(document, position, source.token, {
            triggerKind: vscode.CompletionTriggerKind.Invoke, triggerCharacter: undefined
        });
        const items = Array.isArray(result) ? result : result.items;
        return new Map(items.map(item => [item.label, item]));
    }

    async function signature(text: string) {
        const { document, position } = await cursor(text);
        return new TclSignatureHelpProvider().provideSignatureHelp(document, position, source.token, {
            triggerKind: vscode.SignatureHelpTriggerKind.Invoke, isRetrigger: false, triggerCharacter: undefined, activeSignatureHelp: undefined
        });
    }

    async function hover(text: string) {
        const { document, position } = await cursor(text);
        const result = await new TclHoverProvider().provideHover(document, position, source.token);
        return result?.contents.map(content => typeof content === 'string' ? content : content.value).join(' ') ?? '';
    }

    test('completes qualified commands and nested subcommands without repeating the namespace', async () => {
        const item = (await complete('::tcl::pr|')).get('::tcl::process');
        assert.ok(item?.range instanceof vscode.Range);
        assert.strictEqual(item.range.start.character, 0);
        assert.strictEqual(item.range.end.character, 9);
        for (const [input, expected] of [
            ['::tcl::process st|', 'status'], ['::unicode to|', 'tonfkc'], ['timer sleep |', 'until'],
            ['array default |', 'set'], ['string is |', 'dict'], ['::package files ex|', 'examplePackage']
        ]) assert.ok((await complete(input)).has(expected), input);
        assert.match(await hover('::timer sleep un|til 1'), /timer sleep until timepoint/);
        const help = await signature('timer sleep for 2 |');
        assert.strictEqual(help?.signatures[0].label, 'timer sleep for delay ?unit?');
        assert.strictEqual(help.activeParameter, 1);
        assert.ok((await complete('timer in $delay |')).has('milliseconds'));
        assert.ok((await complete('timer sleep until 123 |')).has('us'));
        const loop = await signature('array for {k v} data |');
        assert.deepStrictEqual(loop?.signatures[0].parameters.map(arg => arg.label), ['{keyVar valueVar}', 'arrayName', 'body']);
        assert.ok((await complete('foreachLine row $path {puts $ro|}')).has('row'));
    });

    test('replaces the leading dash, respects option terminators and keeps subst modes separate', async () => {
        const option = (await complete('switch -int|')).get('-integer');
        assert.ok(option?.range instanceof vscode.Range);
        assert.strictEqual(option.range.start.character, 7);
        assert.ok(!(await complete('switch -- -i|')).has('-integer'));
        const positives = await complete('subst -commands -|');
        assert.ok(positives.has('-variables'));
        assert.ok(!positives.has('-novariables'));
        assert.ok((await complete('unicode tonfc -|')).has('-profile'));
        const normalization = await complete('unicode tonfc -profile |');
        assert.ok(normalization.has('replace') && !normalization.has('tcl8'));
        assert.ok((await complete('encoding convertfrom -profile |')).has('tcl8'));
        assert.ok((await complete('chan configure $ch -|')).has('-nodelay'));
        assert.ok((await complete('tcltest::configure -|')).has('-iterations'));
    });

    test('completes and documents TclOO definition words only in definition scripts', async () => {
        assert.ok((await complete('oo::define Example cla|')).has('classmethod'));
        assert.ok((await complete('oo::configurable create Example { pro| }')).has('property'));
        assert.ok(!(await complete('oo::class create Example { method demo {} { cla| } }')).has('classmethod'));
        assert.ok((await complete('oo::define Example method test -|')).has('-private'));
        assert.match(await hover('oo::define Example { classm|ethod test {} {} }'), /classmethod name/);
        assert.match((await signature('oo::define Example method test |'))?.signatures[0].label ?? '', /method name .*argList body/);
    });

    test('separates expression functions from Tcl commands and ordinary data', async () => {
        const item = (await complete('expr {fm|}')).get('fma');
        assert.strictEqual(item?.detail, 'fma(x, y, z)');
        assert.ok(item.insertText instanceof vscode.SnippetString);
        assert.strictEqual(item.insertText.value, 'fma($0)');
        assert.ok((await complete('while {log|} {}')).has('log2'));
        assert.ok((await complete('if {cb|rt(1)} {}')).get('cbrt')?.insertText === undefined);
        for (const text of ['fm|', 'set data {fm|}', 'expr {"fm|"}', 'expr {1 # fm|\n}']) {
            assert.ok(!(await complete(text)).has('fma'), text);
        }
        assert.match(await hover('expr {cb|rt(8)}'), /cbrt\(x\)/);
        assert.match(await hover('::tcl::mathfunc::fm|a 2 3 4'), /tcl::mathfunc::fma x y z/);
    });

    test('tracks commas and parentheses across nested calls, substitutions and array indices', async () => {
        const inner = await signature('expr {fma(1, cbrt(|8), 4)}');
        assert.strictEqual(inner?.signatures[0].label, 'cbrt(x)');
        const outer = await signature('expr {fma($arr(a,b), cbrt([string length {a,b}]), |4)}');
        assert.strictEqual(outer?.signatures[0].label, 'fma(x, y, z)');
        assert.strictEqual(outer.activeParameter, 2);
        assert.strictEqual(outer.signatures[0].parameters[2].label, 'z');
        assert.strictEqual((await signature('expr fma(1, |'))?.activeParameter, 1);
    });

    test('identifies constants in completions and hovers', async () => {
        const text = 'proc demo {} {const limit 42; puts $li|mit}';
        assert.strictEqual((await complete(text)).get('limit')?.kind, vscode.CompletionItemKind.Constant);
        assert.match(await hover(text), /constant/);
    });
});
