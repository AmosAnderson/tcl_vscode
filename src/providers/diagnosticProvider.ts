import * as vscode from 'vscode';
import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import { createTempTclPath } from '../utils/tclUtils';
import { getExpressionWords, getScriptWords, isStaticWord, parseTclExpressionSubstitutions, parseTclScript, TclParseResult, walkTclCommands } from '../utils/tclParser';

import { resolveTclInterpreter } from '../tools/executionContext';

const execFileAsync = promisify(execFile);

export class TclDiagnosticProvider {
    private diagnosticCollection: vscode.DiagnosticCollection;
    private outputChannel: vscode.OutputChannel | undefined;

    private readonly pending = new Map<string, { abort: AbortController; timer: ReturnType<typeof setTimeout>; resolve: () => void }>();
    private readonly unavailable = new Map<string, number>();

    public getDiagnostics(uri: vscode.Uri): readonly vscode.Diagnostic[] {
        return this.diagnosticCollection.get(uri) ?? [];
    }

    public clear(uri: vscode.Uri): void {
        const request = this.pending.get(uri.toString());
        if (request) { clearTimeout(request.timer); request.abort.abort(); request.resolve(); this.pending.delete(uri.toString()); }
        this.diagnosticCollection.delete(uri);
    }

    constructor() {
        this.diagnosticCollection = vscode.languages.createDiagnosticCollection('tcl');
    }

    public async provideDiagnostics(document: vscode.TextDocument): Promise<void> {
        if (document.languageId !== 'tcl') {
            return;
        }

        this.clear(document.uri);
        const config = vscode.workspace.getConfiguration('tcl', document.uri);
        if (!config.get<boolean>('diagnostics.enable', true)) return;
        const version = document.version;
        const diagnostics: vscode.Diagnostic[] = [];
        this.validateBasicSyntax(document, diagnostics);
        this.diagnosticCollection.set(document.uri, diagnostics);
        if (!config.get<boolean>('diagnostics.useTclsh', true)) return;
        const interpreter = resolveTclInterpreter(document.uri);
        if ((this.unavailable.get(interpreter) ?? 0) > Date.now()) return;
        await new Promise<void>(resolve => {
            const abort = new AbortController();
            const timer = setTimeout(async () => {
                try {
                    await this.validateWithTclsh(document, diagnostics, abort.signal, interpreter);
                    if (!abort.signal.aborted && document.version === version && !document.isClosed) this.diagnosticCollection.set(document.uri, diagnostics);
                } finally {
                    if (this.pending.get(document.uri.toString())?.abort === abort) this.pending.delete(document.uri.toString());
                    resolve();
                }
            }, Math.max(0, config.get<number>('diagnostics.debounceMs', 200)));
            this.pending.set(document.uri.toString(), { abort, timer, resolve });
        });
    }

    private validateBasicSyntax(document: vscode.TextDocument, diagnostics: vscode.Diagnostic[]): void {
        const text = document.getText();
        const scan = (parsed: TclParseResult): void => {
            for (const error of parsed.errors) {
                const position = document.positionAt(error.offset);
                this.addDiagnostic(diagnostics, position.line, position.character, position.character + 1,
                    error.message, vscode.DiagnosticSeverity.Error);
            }
            for (const command of parsed.commands) {
                for (const word of command.words) {
                    if (word.substitutions.length) scan({ commands: word.substitutions, errors: [] });
                }
                for (const body of getScriptWords(command)) scan(parseTclScript(text, body.contentStart, body.contentEnd));
                // Multi-argument expr joins its words, so a single argument can be incomplete.
                if (command.words[0].value.replace(/^::/, '') === 'expr' && command.words.length > 2) continue;
                for (const expression of getExpressionWords(command)) {
                    if (expression.kind === 'braced') scan(parseTclExpressionSubstitutions(text, expression.contentStart, expression.contentEnd));
                }
            }
        };
        scan(parseTclScript(text));
        this.checkCommonIssues(document, diagnostics);
    }

    private checkCommonIssues(document: vscode.TextDocument, diagnostics: vscode.Diagnostic[]): void {
        for (const command of walkTclCommands(document.getText())) {
            const word = command.words[0];
            const target = command.words[1];
            if (word.value.replace(/^::/, '') === 'const' && command.words.length === 3 && !command.words.some(item => item.expanded) &&
                isStaticWord(target) && (target.value.includes('::') || /\(.*\)$/.test(target.value))) {
                const range = new vscode.Range(document.positionAt(target.contentStart), document.positionAt(target.contentEnd));
                const diagnostic = new vscode.Diagnostic(range, 'Tcl const requires an unqualified scalar variable name', vscode.DiagnosticSeverity.Warning);
                diagnostic.source = 'tcl';
                diagnostics.push(diagnostic);
            }
            const match = /^(if|while|for|foreach|lmap|lfilter|switch)\{/.exec(word.value);
            if (!match) continue;
            const position = document.positionAt(word.contentStart + match[1].length);
            this.addDiagnostic(diagnostics, position.line, position.character, position.character + 1,
                `Missing space after '${match[1]}' before '{'`, vscode.DiagnosticSeverity.Warning);
        }
    }

    private async validateWithTclsh(document: vscode.TextDocument, diagnostics: vscode.Diagnostic[], signal: AbortSignal, configured: string): Promise<void> {
        // The interpreter receives source as data. info complete performs parsing only;
        // source/eval/substitution of document text must never be used for diagnostics.
        const files: string[] = [];
        try {
            const dataFile = createTempTclPath('validate');
            const checkFile = createTempTclPath('check');
            fs.writeFileSync(dataFile, document.getText(), { encoding: 'utf8', flag: 'wx', mode: 0o600 });
            files.push(dataFile);
            fs.writeFileSync(checkFile, 'set channel [open [lindex $argv 0] r]\nset script [read $channel]\nclose $channel\nputs [info complete $script]\n', { encoding: 'utf8', flag: 'wx', mode: 0o600 });
            files.push(checkFile);
            const { stdout } = await execFileAsync(configured, [checkFile, dataFile], { timeout: 2000, maxBuffer: 1024, signal });
            if (stdout.trim() === '0' && !diagnostics.some(d => d.severity === vscode.DiagnosticSeverity.Error)) {
                const position = document.positionAt(document.getText().length);
                this.addDiagnostic(diagnostics, position.line, position.character, position.character,
                    'Incomplete Tcl command', vscode.DiagnosticSeverity.Error);
            }
        } catch (error) {
            if (!signal.aborted) {
                this.unavailable.set(configured, Date.now() + 30000);
                (this.outputChannel ??= vscode.window.createOutputChannel('TCL Diagnostics')).appendLine(`TCL completeness check unavailable: ${error}`);
            }
        } finally {
            for (const file of files) {
                try { fs.unlinkSync(file); } catch { /* best-effort cleanup */ }
            }
        }
    }

    private addDiagnostic(
        diagnostics: vscode.Diagnostic[],
        line: number,
        startChar: number,
        endChar: number,
        message: string,
        severity: vscode.DiagnosticSeverity
    ): void {
        const range = new vscode.Range(
            new vscode.Position(line, startChar),
            new vscode.Position(line, endChar)
        );
        
        const diagnostic = new vscode.Diagnostic(range, message, severity);
        diagnostic.source = 'tcl';
        diagnostics.push(diagnostic);
    }

    public dispose(): void {
        for (const key of [...this.pending.keys()]) this.clear(vscode.Uri.parse(key));
        this.diagnosticCollection.dispose();
        this.outputChannel?.dispose();
    }
}
