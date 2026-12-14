import { ENCODING_PROFILES, TCL_BUILTIN_COMMANDS, TCL_MATH_FUNCTIONS, TIMER_UNITS, TclCommand, UNICODE_PROFILES } from '../data/tclCommands';
import { getExpressionWords, getScriptWords, isStaticWord, isTclOOClassCommand, parseTclExpressionSubstitutions, TclCommand as ParsedCommand, TclWord } from '../utils/tclParser';
import type { DocumentAnalysis } from '../analysis/documentAnalysis';

const commands = new Map(TCL_BUILTIN_COMMANDS.map(command => [command.name, command]));
const functions = new Map(TCL_MATH_FUNCTIONS.map(fn => [fn.name, fn]));
const children = new Map<string, Set<string>>();
for (const command of commands.keys()) {
    const parts = command.split(' ');
    for (let i = 1; i < parts.length; i++) {
        const parent = parts.slice(0, i).join(' ');
        if (!children.has(parent)) children.set(parent, new Set());
        children.get(parent)!.add(parts[i]);
    }
}

export function subcommands(parent: string): readonly string[] {
    return [...(children.get(parent) ?? [])];
}

export function builtin(name: string): TclCommand | undefined {
    return commands.get(name);
}

/** Definition commands take the class or object name before their subcommand. */
export function builtinPrefix(words: TclWord[]): string {
    if (!isStaticWord(words[0])) return '';
    const name = words[0].value.replace(/^::/, '');
    const definition = name === 'oo::define' || name === 'oo::objdefine';
    if (definition && words.length === 1) return '';
    const tail = words.slice(definition ? 2 : 1);
    return tail.every(isStaticWord) ? [name, ...tail.map(word => word.value)].join(' ') : '';
}

/** Match the longest literal ensemble path, including e.g. timer sleep until. */
export function matchBuiltin(words: TclWord[], definition?: string): { command: TclCommand; argumentStart: number } | undefined {
    if (!isStaticWord(words[0])) return undefined;
    let name = words[0].value.replace(/^::/, '');
    if (definition && commands.has(`${definition} ${name}`)) {
        const command = commands.get(`${definition} ${name}`)!;
        const signature = command.signature.replace(/^\S+\s+\S+\s+/, '');
        return { command: { ...command, name, signature }, argumentStart: 1 };
    }
    let match = commands.get(name);
    let argumentStart = 1;
    const start = name === 'oo::define' || name === 'oo::objdefine' ? 2 : 1;
    for (let i = start; i < words.length && isStaticWord(words[i]); i++) {
        if (!children.get(name)?.has(words[i].value)) break;
        name += ' ' + words[i].value;
        const command = commands.get(name);
        if (command) { match = command; argumentStart = i + 1; }
    }
    return match && { command: match, argumentStart };
}

/** Only the definition script itself has TclOO definition commands in scope. */
export function definitionScope(analysis: DocumentAnalysis, offset: number): string | undefined {
    for (let i = analysis.contexts.length - 1; i >= 0; i--) {
        const words = analysis.contexts[i].command.words;
        const body = words[words.length - 1];
        if (body.kind !== 'braced' || offset < body.contentStart || offset > body.contentEnd) continue;
        if (!isStaticWord(words[0])) return undefined;
        const name = words[0].value.replace(/^::/, '');
        if (name === 'oo::define' || name === 'oo::objdefine') return words.length === 3 ? name : undefined;
        if (isTclOOClassCommand(name) && getScriptWords(analysis.contexts[i].command).includes(body)) return 'oo::define';
        if (name !== 'private') return undefined;
    }
    return undefined;
}

/** Timer units and encoding profiles have small, fixed vocabularies. */
export function argumentValues(prior: TclWord[]): readonly string[] {
    const match = matchBuiltin(prior);
    if (!match) return [];
    const { command, argumentStart } = match;
    if (prior.length === argumentStart + 1 && ['timer in', 'timer at', 'timer sleep for', 'timer sleep until'].includes(command.name)) {
        return TIMER_UNITS;
    }
    if (prior[prior.length - 1].value === '-profile' && command.options?.includes('-profile')) {
        return command.name.startsWith('unicode ') ? UNICODE_PROFILES : ENCODING_PROFILES;
    }
    return [];
}

/** The first optional argument is where Tcl accepts switches in these signatures. */
export function optionNames(prior: TclWord[], definition?: string): readonly string[] {
    const match = matchBuiltin(prior, definition);
    if (!match) return [];
    const { command, argumentStart } = match;
    const options = command.options;
    if (!options) return [];
    const first = command.signature.split(/\s+/).findIndex(part => part.startsWith('?'));
    if (prior.length < first || first < argumentStart) return [];
    const args = prior.slice(first).map(word => word.value);
    if (args.includes('--')) return [];
    if (command.name === 'subst') {
        // Positive and negative modes cannot be mixed.
        if (args.some(arg => !options.includes(arg))) return [];
        return options.filter(option => !args.includes(option) &&
            (!args.length || args[0].startsWith('-no') === option.startsWith('-no')));
    }
    if (args.length && !args[0].startsWith('-') && command.name !== 'clock add') return [];
    return options;
}

interface MathCall { fn: TclCommand; argument: number; }
interface MathContext {
    start: number;
    end: number;
    fn?: TclCommand;
    call?: MathCall;
}

/** Find an expression identifier and its innermost open function call.
 * Parentheses and commas in Tcl operands are data, including array indices.
 */
export function mathContext(text: string, command: ParsedCommand, offset: number): MathContext | undefined {
    const words = getExpressionWords(command);
    if (!words.length || offset < words[0].contentStart) return undefined;
    // expr can join several unbraced arguments into one expression.
    const joined = command.words[0].value.replace(/^::/, '') === 'expr' && words.every(item => item.kind === 'bare');
    const word = joined ? words[0] : words.find(item => item.contentStart <= offset && offset <= item.contentEnd);
    if (!word) return undefined;
    const start = word.contentStart;
    const end = joined ? Math.max(offset, words[words.length - 1].contentEnd) : word.contentEnd;
    const parsed = parseTclExpressionSubstitutions(text, start, end);
    const skip = new Map<number, number>();
    for (const span of [...parsed.operands, ...parsed.spans, ...parsed.comments]) {
        if (span.start < offset && offset < span.end) return undefined;
        skip.set(span.start, span.end);
    }
    const stack: (MathCall | undefined)[] = [];
    let pending: TclCommand | undefined;
    for (let i = start; i < offset;) {
        const next = skip.get(i);
        if (next !== undefined) { i = next; pending = undefined; continue; }
        const ch = text[i++];
        if (/\s/.test(ch)) continue;
        if (/[a-zA-Z_]/.test(ch)) {
            const from = i - 1;
            while (i < offset && /[a-zA-Z_0-9]/.test(text[i])) i++;
            pending = functions.get(text.slice(from, i));
            continue;
        }
        if (ch === '(') stack.push(pending && { fn: pending, argument: 0 });
        else if (ch === ')') stack.pop();
        else if (ch === ',') {
            const call = stack[stack.length - 1];
            if (call) call.argument++;
        }
        pending = undefined;
    }
    let left = offset, right = offset;
    while (left > start && /[a-zA-Z_0-9]/.test(text[left - 1])) left--;
    while (right < end && /[a-zA-Z_0-9]/.test(text[right])) right++;
    const fn = /^\s*\(/.test(text.slice(right, end)) ? functions.get(text.slice(left, right)) : undefined;
    return { start: left, end: right, fn, call: stack.reverse().find(item => item !== undefined) };
}
