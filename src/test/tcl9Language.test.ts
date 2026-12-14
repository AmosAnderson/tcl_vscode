import * as assert from 'assert';
import * as vscode from 'vscode';
import { analyzeDocument } from '../analysis/documentAnalysis';
import { WorkspaceIndex } from '../analysis/workspaceIndex';
import { TclDiagnosticProvider } from '../providers/diagnosticProvider';
import { featureSymbolAt } from '../providers/languageFeatures';
import { TclRenameProvider } from '../refactoring/renameProvider';

async function open(content: string): Promise<vscode.TextDocument> {
    return vscode.workspace.openTextDocument({ language: 'tcl', content });
}

suite('Tcl 9 language analysis', () => {
    test('constant rename follows lfilter, info constant and expression references without touching comments', async () => {
        const text = [
            'proc tcl9_filter {values} {',
            '    const limit 1_000',
            '    if {[info constant limit]} {',
            '        return [lfilter item $values {expr {$item>$limit # $limit [ignored]',
            '        }}]',
            '    }',
            '}'
        ].join('\n');
        const document = await open(text);
        const analysis = analyzeDocument(document);
        const position = document.positionAt(text.indexOf('limit') + 1);
        assert.ok(analysis.table.getSymbolAt(position)?.isConstant);
        assert.strictEqual(analysis.table.getSymbolAt(document.positionAt(text.indexOf('$item') + 1))?.name, 'item');
        assert.strictEqual(analysis.contextAt(text.indexOf('ignored')), undefined);
        assert.strictEqual(analysis.table.getSymbolAt(document.positionAt(text.lastIndexOf('$limit') + 1)), undefined);
        const token = new vscode.CancellationTokenSource();
        try {
            const edit = await new TclRenameProvider().provideRenameEdits(document, position, 'maximum', token.token);
            assert.ok(edit);
            assert.strictEqual(edit.get(document.uri).length, 3);
            assert.ok(await vscode.workspace.applyEdit(edit));
            assert.strictEqual(document.getText(), text.replace('const limit', 'const maximum')
                .replace('constant limit', 'constant maximum').replace('$item>$limit', '$item>$maximum'));
        } finally { token.dispose(); }
    });

    test('tracks array iteration, defaults, list mutation and deferred timer scope', async () => {
        const text = [
            'const tcl9_global 7',
            'proc tcl9_schedule {tcl9_global} {',
            '    array default set data fallback',
            '    array for {key value} data {puts "$key $value"}',
            '    set items {1 2 3}; ledit items 0 0 first; lpop items',
            '    timer in 1 milliseconds {puts $tcl9_global}',
            '    puts $tcl9_global',
            '}'
        ].join('\n');
        const doc = await open(text);
        const indexed = await WorkspaceIndex.getInstance().parseFile(doc.uri);
        const table = indexed.analysis!.table;
        assert.ok(indexed.variables.find(symbol => symbol.name === 'tcl9_global')?.isConstant);
        const at = (word: string) => table.getSymbolAt(doc.positionAt(text.indexOf(word) + 1));
        assert.strictEqual(at('$tcl9_global')?.scope, 'global');
        assert.strictEqual(table.getSymbolAt(doc.positionAt(text.lastIndexOf('$tcl9_global') + 1))?.kind, 'parameter');
        assert.strictEqual(at('$key')?.references.length, 1);
        assert.strictEqual(at('$value')?.references.length, 1);
        assert.strictEqual(at('data')?.references.length, 1);
        assert.strictEqual(at('items')?.references.length, 2);
        assert.strictEqual(at('set data'), undefined);
    });

    test('resolves TclOO class methods, private declarations, visibility options and class variables', async () => {
        const text = [
            'oo::singleton create Tcl9Example {',
            '    initialise {variable count 0}',
            '    classmethod createValue {n} {return $n}',
            '    private method internal {arg} {return $arg}',
            '    method Report -export {value} {classvariable count; my internal $value; return $count}',
            '}',
            'const tcl9_instance [Tcl9Example new]',
            '$tcl9_instance Report 1',
            'Tcl9Example createValue 2'
        ].join('\n');
        const doc = await open(text);
        const index = WorkspaceIndex.getInstance();
        await index.ready();
        const analysis = analyzeDocument(doc);
        const at = (word: string) => doc.positionAt(text.lastIndexOf(word) + 1);
        assert.strictEqual(featureSymbolAt(doc, at('createValue'), index)?.target, '::Tcl9Example#createValue');
        assert.strictEqual(featureSymbolAt(doc, at('Tcl9Example'), index)?.target, '::Tcl9Example');
        assert.strictEqual(featureSymbolAt(doc, at('Report'), index)?.target, '::Tcl9Example#Report');
        assert.strictEqual(featureSymbolAt(doc, at('internal'), index)?.target, '::Tcl9Example#internal');
        assert.strictEqual(analysis.table.getSymbolAt(at('$arg'))?.kind, 'parameter');
        assert.strictEqual(analysis.table.getSymbolAt(at('$value'))?.kind, 'parameter');
        assert.strictEqual(analysis.table.getSymbolAt(at('$count'))?.range.start.line, 1);
        assert.deepStrictEqual(index.getMethodsForReceiver(analysis.contexts[analysis.contexts.length - 1], doc).map(method => method.name), ['createValue']);
    });

    test('diagnoses invalid constants and incomplete live expression substitutions only', async () => {
        const doc = await open('const ::invalid 1\nconst invalid(k) 2\nexpr {1 # [comment}\nlfilter x {1} {expr {[broken}}\n');
        const provider = new TclDiagnosticProvider();
        try {
            await provider.provideDiagnostics(doc);
            const diagnostics = provider.getDiagnostics(doc.uri);
            assert.deepStrictEqual(diagnostics.filter(item => item.message.includes('scalar')).map(item => item.range.start.line), [0, 1]);
            assert.deepStrictEqual(diagnostics.filter(item => item.message === 'Unclosed bracket').map(item => item.range.start.line), [3]);
        } finally { provider.dispose(); }
    });

    test('anonymous metaclass methods resolve within their own class only', async () => {
        const text = 'set first [oo::abstract new {method pick {} {}; method call {} {my pick}}]\n' +
            'set second [oo::singleton new {method pick {arg} {return $arg}; method call {} {my pick 1}}]';
        const doc = await open(text);
        const index = WorkspaceIndex.getInstance();
        await index.ready();
        const first = featureSymbolAt(doc, doc.positionAt(text.indexOf('my pick') + 4), index);
        const second = featureSymbolAt(doc, doc.positionAt(text.lastIndexOf('my pick') + 4), index);
        assert.strictEqual(first?.declarations.length, 1);
        assert.strictEqual(second?.declarations.length, 1);
        assert.notStrictEqual(first?.target, second?.target);
        assert.strictEqual(second?.declarations[0].declaration.parameters[0].name, 'arg');
    });
});
