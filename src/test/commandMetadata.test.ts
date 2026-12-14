import * as assert from 'assert';
import { spawnSync } from 'child_process';
import { TCL_BUILTIN_COMMANDS, TCL_MATH_FUNCTIONS, STRING_SUBCOMMANDS } from '../data/tclCommands';

const commands = new Map(TCL_BUILTIN_COMMANDS.map(command => [command.name, command]));
const functions = new Map(TCL_MATH_FUNCTIONS.map(fn => [fn.name, fn]));

suite('Tcl 9 command metadata', () => {
    test('covers new Tcl 9.0 and 9.1 forms even when testing on Tcl 8', () => {
        for (const name of [
            'const', 'info constant', 'info consts', 'info cmdtype', 'array for', 'array default set',
            'dict getdef', 'dict getwithdefault', 'file home', 'file tempdir', 'file tildeexpand', 'chan isbinary',
            'string insert', 'string is dict', 'package files', 'encoding profiles', 'encoding user',
            'coroinject', 'coroprobe', 'ledit', 'lpop', 'lremove', 'lseq', 'foreachLine', 'readFile', 'writeFile',
            'tcl::process status', 'tcl::idna puny encode', 'tcl::build-info', 'tcl::registry get', 'zipfs mountdata',
            'oo::abstract', 'oo::singleton', 'oo::configurable', 'oo::define classmethod', 'oo::define private',
            'oo::objdefine property', 'info class properties', 'info object creationid', 'classvariable', 'myclass',
            'timer sleep for', 'timer sleep until', 'timer at', 'timer in', 'timer idle', 'timer cancel', 'timer info',
            'unicode tonfc', 'unicode tonfd', 'unicode tonfkc', 'unicode tonfkd', 'clock monotonic', 'interp set',
            'fpclassify', 'divmod', 'frexp', 'modf', 'remquo'
        ]) {
            const command = commands.get(name);
            assert.ok(command?.description && command.signature, name);
        }
        assert.ok(STRING_SUBCOMMANDS.includes('insert'));
        assert.strictEqual(commands.get('lfilter')?.signature, 'lfilter varList list ?varList list ...? body');
        assert.strictEqual(commands.get('foreachLine')?.signature, 'foreachLine varName filename body');
        assert.strictEqual(commands.get('timer in')?.signature, 'timer in delay unit script');
        assert.strictEqual(commands.get('interp set')?.signature, 'interp set path varName ?value?');
        assert.strictEqual(commands.get('unicode tonfc')?.signature, 'unicode tonfc ?-profile profile? string');
    });

    test('includes option names for new and existing commands', () => {
        const required: Record<string, string[]> = {
            subst: ['-variables', '-commands', '-backslashes', '-novariables', '-nocommands', '-nobackslashes'],
            switch: ['-integer'], regsub: ['-command'], lsearch: ['-stride'], vwait: ['-timeout', '-readable', '-all'],
            'clock scan': ['-validate'], 'encoding convertto': ['-profile', '-failindex'],
            'encoding convertfrom': ['-profile', '-failindex'], 'chan configure': ['-inputmode', '-nodelay', '-keepalive'],
            'oo::define method': ['-export', '-unexport', '-private'], 'tcltest::configure': ['-iterations']
        };
        for (const [name, options] of Object.entries(required)) {
            for (const option of options) assert.ok(commands.get(name)?.options?.includes(option), `${name} ${option}`);
        }
    });

    test('expression functions and their namespace commands use distinct calling conventions', () => {
        assert.strictEqual(functions.size, TCL_MATH_FUNCTIONS.length);
        assert.strictEqual(functions.get('cbrt')?.signature, 'cbrt(x)');
        assert.strictEqual(functions.get('fma')?.signature, 'fma(x, y, z)');
        assert.strictEqual(commands.get('tcl::mathfunc::fma')?.signature, 'tcl::mathfunc::fma x y z');
        assert.strictEqual(commands.get('tcl::mathfunc::rand')?.signature, 'tcl::mathfunc::rand');
        for (const fn of functions.values()) {
            assert.ok(!commands.has(fn.name), fn.name);
            assert.ok(commands.has(`tcl::mathfunc::${fn.name}`), fn.name);
        }
    });

    test('includes the installed Tcl 9 core commands, ensembles, TclOO definitions and math functions', function () {
        // Ask the interpreter for its own vocabulary without loading project scripts or packages.
        const result = spawnSync('tclsh', [], {
            input: `
if {![package vsatisfies [info tclversion] 9.0]} {exit 77}
set core [info commands]
proc describe {command label} {
    puts $label
    if {![namespace ensemble exists $command]} {return}
    dict for {name impl} [namespace ensemble configure $command -map] {
        describe [lindex $impl 0] "$label $name"
    }
}
foreach name $core {describe $name $name}
foreach name {tcl::process tcl::prefix} {describe $name $name}
describe tcl::history history
foreach ns {oo::define oo::objdefine} {
    foreach name [info commands [format {::%s::*} $ns]] {puts "$ns [namespace tail $name]"}
}
foreach op [info commands ::tcl::mathop::*] {puts [string range $op 2 end]}
foreach fn [info functions] {puts "expr:$fn"}
puts DONE
`,
            encoding: 'utf8', timeout: 5000
        });
        if ((result.error as NodeJS.ErrnoException)?.code === 'ENOENT' || result.status === 77) this.skip();
        assert.ifError(result.error);
        assert.strictEqual(result.status, 0, result.stderr);
        assert.strictEqual(result.stderr, '');
        const names = result.stdout.trim().split(/\r?\n/);
        assert.strictEqual(names.pop(), 'DONE');
        const missing = names.filter(name => name.startsWith('expr:') ? !functions.has(name.slice(5)) : !commands.has(name));
        assert.deepStrictEqual(missing, []);
    });
});
