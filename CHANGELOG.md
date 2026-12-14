# Change Log

All notable changes to the "TCL Syntax" extension will be documented in this file.

## [Unreleased]

## [0.10.0] - 2026-12-14

### Added
- Discover Tcl 9.1 interpreters and show full patch levels. The debugger marks Tcl 9 constants as read-only.
- Add Tcl 9.0 and 9.1 highlighting, snippets, completions, hover text and signature help for commands, options, TclOO definitions and expression functions.
- Follow constants, class methods, list and array iteration, timer callbacks and expression comments during analysis and formatting.

### Changed
- Refresh the lockfile, including Node typings 26.6.12, VS Code typings 1.150.0, glob 15.0.3, minimatch 11.0.13 and Oxlint 1.97.0. Keep VS Code 1.146.0 as the minimum supported version.

### Fixed
- Preserve Tcl expression operands, nested substitutions and fallthrough handlers during formatting. Display procedure documentation as plain text in completions and signature help.
- Restore the top-level caller in debugger stacks, preserve UTF-8 output across stream chunks and send one termination event per session.
- Launch the active file from the debug configuration snippet and keep generated task scripts available for reruns.
- Keep user output separate from coverage reports, including when the last line has no newline.
- Generate ustar package archives without duplicate metadata files so the installer can read them.

### Security
- Require workspace trust and restrict automatic debugger evaluation to scalar variable lookups. Limit debugger authentication time and incoming command size.
- Isolate temporary scripts by extension host. Cleanup now removes only that host's private directory.
- Bound archive reads before extraction and reject duplicate files and nonempty extraction targets.
- Bind the generated web server to loopback, restrict static files to the project's public directory and limit request body size.

## [0.9.1] - 2026-12-04

### Changed
- Update Node typings to 26.6.11, VSCE to 4.1.1, and Oxlint to 1.96.0. Refresh transitive dependencies.

### Fixed
- Prevent unsaved test editors from opening a Save dialog during automated debugger tests.

### Security
- Upgrade glob to 15.0.0 for the test runners and Mocha to fix [CVE-2026-137196](https://github.com/advisories/GHSA-qxr8-q827-836c). Update the minimatch overrides for Mocha and VSCE to 11.0.10.

## [0.9.0] - 2026-11-12

### Changed
- Update Node typings to 26.6.6, VS Code typings to 1.146.0, VSCE to 4.1.0, glob to 14.0.5, and Oxlint to 1.93.0; refresh transitive dependencies.
- Require VS Code 1.146.0 or newer and use that version for extension-host tests.

### Security
- Resolve all eight dependency audit entries, including the MSAL Node high-severity advisory. Override Mocha's glob and Mocha/VSCE's minimatch dependencies to patched major versions until upstream ranges include them.
- Add a CI dependency audit that fails on reported vulnerabilities of any severity.
- Reject unsafe package archive metadata and treat option-like filenames as literal archive members. Create diagnostic temporary source files exclusively with owner-only permissions on POSIX systems.

## [0.8.1] - 2026-10-13

### Changed
- Require VS Code 1.141.0 or newer and pin extension-host tests to stable 1.141.1.
- Upgrade stable development tools: VSCE 4.0.0, VS Code typings 1.140.0, Node typings 26.6.5, Mocha 12.0.3, and Oxlint 1.88.0. Refresh transitive dependencies and remove redundant `diff` and `serialize-javascript` overrides now supplied by Mocha.
- Use Node 24 LTS for CI and recommended local development, retaining the Node 22.12 minimum. Update GitHub Actions to current stable major versions.

## [0.8.0] - 2026-09-05

### Added
- GitHub Actions release workflow: version tags reachable from `main` run the three-platform checks, package the tagged VSIX, and attach it to a GitHub Release with changelog notes.
- Shared parsed language analysis, variable definitions, procedure signatures with defaults, static imports/namespace paths, TclOO/lambda scopes, and class/method rename.
- Procedure-reference and selected-test Run/Debug CodeLens, with settings and index exclusions.
- Native Test Explorer Coverage using the same selection as Run/Debug, detailed source coverage, and cancellation of owned processes/sessions.
- Authenticated debugger attach over loopback or SSH forwarding, remote/local source maps, and ownership-aware detach.
- Opt-in launch debugging for new Tcl Thread workers, independent inspection/stepping, and worker source mapping.
- Native Tcl task schema/activation/problem matching; folder-aware interpreter and run args/cwd/env configuration.
- Package catalogs and completion, native Tcl dependency compatibility/conflict/update checks, and verified local directory/tar/tgz installation.
- Parameterized project/package scaffolds, rule severity controls, and targeted lint suppressions.
- Standalone test runner, focused suite filtering, and Linux/macOS/Windows extension-host CI.

### Improved
- Development uses TypeScript 7 and Oxlint; VS Code 1.136.0 or newer is required.
- User, configuration, architecture, and contributor documentation reflects the 0.8.0 feature set and tested limits.
- Range formatting retains executable context, literal bytes, indentation, and newline style; list-form switch bodies receive structured formatting.
- Variable and namespace source edits reject ambiguous transformations and preserve evaluation count, scope, literal values, and adjacent commands.
- Debugger stacks, scopes, watches, scalar/array edits, and stale-handle errors follow the selected frame/thread.
- Diagnostics cancel/debounce obsolete interpreter checks while publishing structural checks immediately; lint uses parsed command spans.
- Concurrent coverage requests keep independent results. REPL startup coalesces requests and recovers after terminal closure or context changes.

### Fixed
- Variable rename resolves braced array references, including Unicode names, while preserving literal indices.
- Tcl 9 debugger startup and coverage of unvisited branches work with the newer interpreter and safe-interpreter command visibility.
- Windows worker breakpoints resolve short and mixed-case source paths; cross-platform regression tests handle native paths, line endings, and process cleanup.
- Tcl editors support native gutter/F9 breakpoints. Debugger stops report their actual reason and avoid duplicate stops for a whole-value command substitution followed by its scalar assignment.
- Test and coverage output hides internal runner records; selected test debugging avoids misleading temporary-runner workspace warnings. Coverage status replaces stale clear messages.
- Diagnostics check source without executing document code.
- Formatting preserves literal values, comments, numeric exponents, and quoted expression operands; malformed source is left unchanged.
- Renames use exact symbol ranges and scope, preserving unrelated variables and literal data.
- Procedure extraction and inlining preserve argument bindings, caller variables, and return behavior.
- Debugging starts reliably and traces original commands, preserving source paths and program scope; evaluation replies and breakpoint removal are synchronized.
- Test discovery recognizes imported tcltest declarations; only selected tcltest cases execute, and generated test runners retain failure status.
- Coverage traces commands without modifying user source.
- Project creation refuses occupied targets; generated package indexes load correctly, package tasks execute their intended actions, and explicit interpreter paths are honored.

## [0.7.1] - 2026-05-20

### Fixed
- **Correctness**: `computeMultilineStringLines` now honors `#` comments at command position, matching the behavior of `validateBasicSyntax`. Previously, a comment containing an odd number of unescaped `"` characters caused `checkCommonIssues` and the `expr`/`switch`/`catch`/deprecated-command lint checks to silently skip every subsequent line.

### Changed
- **Dependencies**: Updated development tooling, including TypeScript 6.0.3, ESLint 10.4.1, `@typescript-eslint` 8.60.1, `@types/vscode` 1.120.0, and `@vscode/vsce` 3.9.2.
- **Engine**: Minimum VS Code version updated to 1.120.0 to match the extension API typings.
- **Testing**: Updated the Mocha suite runner import for compatibility with current TypeScript and Mocha typings.
- **Documentation**: Replaced Claude Code-specific workspace guidance with compact OpenCode instructions and removed `CLAUDE.md`.

### Security
- **Dependencies**: Refreshed the lockfile and resolved reported npm audit vulnerabilities, including the transitive `tmp <0.2.6` path traversal advisory by resolving `tmp` to 0.2.7.

## [0.7.0] - 2026-03-31

### Added
- **Debugging**: Conditional breakpoint support — attach boolean expressions to breakpoints; execution pauses only when the condition evaluates to true
- **Debugging**: Logpoint support — breakpoints that log interpolated messages (with `{expression}` placeholders) to the debug console without pausing
- **Debugging**: Array variable expansion in the debug variables panel
- **Analysis**: Workspace-wide symbol index (`src/analysis/workspaceIndex.ts`) — scans all `.tcl/.tk/.tm/.test` files at startup, watches for file changes, and debounces live re-indexing (500ms)
- **Analysis**: Scope-aware symbol table (`src/analysis/symbolTable.ts`) — parses documents to build a scope tree with proper variable scoping (local, global, namespace, parameter, upvar)
- **Refactoring**: Extract to Namespace — move selected code into a new `namespace eval` block (`src/refactoring/namespaceProvider.ts`)
- **Refactoring**: Inline Procedure — replace a procedure call with the body of its definition, safely handling brace quoting and parameter substitution
- **Commands**: Run with Interpreter — execute the current file with a selected TCL interpreter (`tcl.runWithInterpreter`)
- **Commands**: Run with Args — execute the current file with custom arguments (`tcl.runWithArgs`)
- **Snippets**: Added `proc` and `namespace_eval` snippets (24 → 26 total)

### Improved
- **Formatter**: Continuation line handling — lines ending with `\` (odd backslash count) indent subsequent continuation lines by one extra level
- **Formatter**: Multi-line `expr` block tracking — detects `expr {` spanning multiple lines, preserves expression body without reformatting, and maintains consistent indentation
- **Formatter**: Improved switch body alignment for both brace-style and dash-style (`switch -- $x`), with patterns at +1 indent and bodies at +2
- **IntelliSense**: Completion provider now includes workspace procedure completions from the index and merges namespace completions from both the index and the current document
- **IntelliSense**: Definition and workspace symbol providers query the workspace index instead of scanning files on every request
- **Hover**: Shows scope information (parameter, upvar alias, etc.) when the symbol table has a match
- **Rename**: Uses scoped references from the symbol table for variable renames, with graceful fallback to text-based matching
- **Linting**: Refined lint checks for expression bracing, missing switch defaults, catch statements without variables, line length, deprecated commands, and global variable shorthand usage; improved diagnostic messages

### Fixed
- **Security**: Fixed command injection in `interpreterManager` by replacing `execAsync` with `execFileAsync`
- **Security**: Fixed command injection in `runWithArgs` — all arguments are now shell-quoted
- **Security**: REPL now warns on `exec`/`open|` in `evaluateSelection` and escapes file paths
- **Robustness**: Fixed socket leak when `sendPendingBreakpoints` fails in the debug adapter
- **Robustness**: Added 10-second timeout for debug port detection to prevent hanging
- **Robustness**: Added workspace scoping warning for debug targets outside the workspace
- **Robustness**: Orphaned temp TCL files are now cleaned up on activation and deactivation
- **Robustness**: Implemented `deactivate()` to dispose providers holding child processes
- **Robustness**: Validated `tclPath` exists before passing to REPL terminal
- **Robustness**: SIGKILL fallback for orphaned test processes on timeout
- **Robustness**: Fixed race condition in test provider timeout/close promise settlement
- **Robustness**: Debug adapter cleanup now uses SIGTERM with SIGKILL fallback; nested force-kill timers cleared on all exit paths
- **Cleanup**: Extracted shared `escapeTclString` utility to `tclUtils.ts`
- **Cleanup**: Removed duplicate `tcl.runBuildTask` from `taskProvider`
- **Cleanup**: Wired `tcl.runTests` to `testing.runAll` instead of a stub message
- **Correctness**: Fixed multiline strings being incorrectly flagged as "Unclosed string literal" — string state now persists across lines in both diagnostic and lint providers

### Changed
- **Commands**: Expanded TCL command database from 251 to 827 unique commands covering core subcommands, math functions, Tk operations, TclOO, Tcllib, thread, TDBC, and Expect extended commands
- **Engine**: Minimum VS Code version updated to 1.110.0

## [0.6.1] - 2026-03-12

### Fixed
- **Security**: Replaced all `exec` shell-string calls with `execFile` array-based invocation to prevent command injection (diagnosticProvider, packageManager, debug adapter)
- **Security**: Switched to TCL brace-quoting (`source {path}`) for file paths in generated scripts to prevent substitution attacks
- **Correctness**: Fixed debug server response ordering — OK acknowledgments now sent before resuming `vwait` to prevent race conditions
- **Correctness**: Fixed naive single-backslash escape detection in lintProvider, diagnosticProvider, and formatter with proper `countBackslashes` utility
- **Correctness**: Fixed `findMatchingBrace` incorrectly treating single-quotes as string delimiters (TCL only uses double-quotes)
- **Correctness**: Guarded all `indexOf` results in symbolProvider with `Math.max(0, ...)` to prevent negative column values
- **Robustness**: Replaced `Date.now()` with `crypto.randomUUID()` for temp file names to avoid collisions
- **Robustness**: Added 60-second timeout to test process execution
- **Robustness**: Added try-catch to formatting providers to prevent unhandled exceptions
- **Robustness**: Added proper disposal of lintProvider via `context.subscriptions`
- **Cleanup**: Extracted shared `createTempTclPath`, `toForwardSlashes`, `countBackslashes`, `escapeRegex`, and `findMatchingBrace` into `src/utils/tclUtils.ts` to deduplicate code across 8 files
- **Cleanup**: Removed duplicate `proc` and `close` entries from `tclCommands.ts`
- **Cleanup**: Removed dead `tasks` field from `TclTaskProvider`
- **Cleanup**: Ensured all `CancellationTokenSource` instances are disposed in tests

### Dependencies
- Updated `@eslint/eslintrc` to 3.3.5
- Updated `@types/node` to 25.5.0
- Updated `@types/vscode` to 1.110.0
- Updated `@typescript-eslint/eslint-plugin` to 8.57.0
- Updated `@typescript-eslint/parser` to 8.57.0
- Updated `eslint` to 10.0.3
- Added overrides for `diff` (8.0.3) and `serialize-javascript` (7.0.4) to resolve transitive vulnerabilities

## [0.6.0] - 2026-03-05

### Added
- **Debugging**: Full debug adapter with breakpoints, stepping (step in/out/over), call stack inspection, variable viewing, expression evaluation, and set-variable support via TCP socket protocol and source-level instrumentation
- **Linting**: New `TclLintProvider` with 6 lint rules: unbraced `expr` arguments, missing `switch` default clause, `catch` without result variable, line length limits, deprecated commands, and repeated `$::varName` shorthand in procs
- **Quick Fixes**: Code actions for lint warnings — brace expr arguments and add result variable to catch
- **Snippets**: 25 snippets for Tk widgets, Expect automation, TclOO classes, and common patterns (dict iteration, file I/O, package provide, test case)
- **Package Installation**: `installPackage()` now works via teacup auto-detection with manual fallback (copy to auto_path + `pkg_mkIndex`)
- **Dependency Management**: `installDependencies` and `updateDependencies` commands now perform real package installation with success/failure tracking
- **Settings**: `tcl.lint.enable`, `tcl.lint.maxLineLength`, `tcl.lint.exprBracing`, `tcl.packages.installDirectory`

### Dependencies
- Updated `@eslint/eslintrc` to 3.3.4
- Updated `@types/node` to 25.3.5
- Updated `@typescript-eslint/eslint-plugin` to 8.56.1
- Updated `@typescript-eslint/parser` to 8.56.1
- Updated `eslint` to 10.0.2
- Updated `glob` to 13.0.6

## [0.5.2] - 2026-02-20

### Fixed
- **Testing**: Fixed non-functional test execution and coverage analysis — `tclsh` does not accept a `-c` flag; scripts are now written to a temp file and passed as a filename argument
- **Testing**: Fixed coverage data never being read — `coverage.dat` is now resolved relative to the workspace root instead of the process working directory
- **Testing**: Fixed event listener leak in coverage provider — `onDidChangeActiveTextEditor` subscription is now stored and disposed with the provider
- **Debugger**: Fixed `.tcl_debug_wrapper.tcl` being left behind in the user's source directory after a debug session ends — it is now deleted on disconnect/terminate
- **Debugger**: Fixed local variable `path` shadowing the `path` module import in `setBreakPointsRequest`
- **Diagnostics**: Removed incorrect single-quote string tracking — TCL does not treat `'` as a string delimiter, causing false "unclosed string" errors
- **Diagnostics**: Fixed `parseTclshErrors` using a hardcoded end-column of `100`; it now uses the actual line length
- **Formatter**: Fixed inline block expansion (`if`, `while`, `for`, `foreach`, `proc`) incorrectly rewriting content inside comment lines
- **Symbols**: Fixed namespace stack being incorrectly popped by proc-body closing braces — provider now tracks brace depth to determine when each namespace block actually closes
- **Tools**: Fixed `TclTaskProviderManager.register` throwing when `workspaceFolders` is an empty array
- **Tools**: Replaced `process.env.HOME` (undefined on Windows) with `os.homedir()` in interpreter discovery paths
- **REPL**: Added missing `await` to async REPL command handlers
- **Refactoring**: Removed dead `beforeWord.endsWith('\n')` branch in rename provider (`.trim()` already strips newlines)
- **Formatter**: Comment lines (starting with `#`) no longer affect indentation — braces inside comments were previously counted, causing subsequent lines to be incorrectly indented
- **Formatter**: Inline comments (`; # ...`) no longer affect indentation
- **Formatter**: Comment content is now preserved unchanged (spacing rules no longer applied inside comments)
- **Syntax**: Replaced unreliable `(?<=^|\\s|;)` lookbehind in comment pattern with two explicit patterns — line-start (`^\s*#`) and semicolon-separated (`(?<=;)\s*#`) — for correct Oniguruma matching
- **Syntax**: Fixed string end-quote pattern so that `\\"` (escaped backslash followed by closing quote) correctly terminates a string

### Improved
- **Formatter**: Inline block forms for `while`, `foreach`, and `for` are now expanded to multi-line, consistent with existing `proc` and `if` handling
- **Syntax**: Removed `[+\-*/%]` arithmetic operator pattern that was incorrectly highlighting option flags (`-text`, `-width`), glob patterns (`*`), and format strings (`%d`)
- **Syntax**: Added boolean/boolean-like constants: `true`, `false`, `yes`, `no`, `on`, `off`
- **Syntax**: Added missing TCL 8.6 built-in commands: `apply`, `chan`, `lassign`, `socket`, `tailcall`, `coroutine`, `yield`, `yieldto`
- **Syntax**: Added TclOO keywords: `method` (highlighted as a named function), `constructor`, `destructor`
- **Syntax**: Added `**` exponentiation operator

### Dependencies
- Updated `@types/node` to 25.3.0
- Updated `@typescript-eslint/eslint-plugin` to 8.56.0
- Updated `@typescript-eslint/parser` to 8.56.0
- Updated `eslint` to 10.0.1
- Updated `glob` to 13.0.6

## [0.4.2] - 2026-01-06

### Dependencies
- Updated @eslint-community/eslint-utils to v4.9.1
- Updated @typescript-eslint/eslint-plugin to v8.52.0
- Updated @typescript-eslint/parser to v8.52.0
- Updated ts-api-utils to v2.4.0

## [0.4.1] - 2025-12-18

### Fixed
- **Critical**: Fixed incorrect `tclsh -c` flag usage in diagnostics and interpreter detection - tclsh doesn't support the `-c` flag, now uses echo pipe approach
- **Security**: Fixed regex injection vulnerabilities in rename provider, reference provider, and definition provider by properly escaping user input
- **Bug**: Fixed backslash escape detection in string parsing - now correctly handles consecutive backslashes (e.g., `\\"`)
- **Bug**: Fixed indentation inconsistency in definition provider

### Improved
- **Formatter**: Enhanced brace spacing logic to preserve regex patterns (e.g., `{\d{3}}`) and list values
- **Formatter**: Brace spacing now only applies to control-flow keywords (`if`, `while`, `for`, `foreach`, `switch`, `elseif`, `expr`, `catch`, `try`)

### Changed
- Removed redundant `onLanguage:tcl` activation event (VS Code auto-generates this)

### Dependencies
- Updated all dependencies to latest versions
- Fixed 1 high severity vulnerability (jws HMAC signature verification)
- Updated @types/node to v25

## [0.4.0] - 2025-11-18

### Added
- **Signature Help**: Built-in signature help provider for TCL commands
  - Provides parameter hints and documentation for built-in commands as you type
  - Ships entirely within the extension for consistent behavior across all environments

### Removed
- External TCL Language Server integration - the extension now uses built-in providers exclusively

## [0.3.8] - 2025-01-10

### Added
- Formatter now reports as `TCL Formatter (Built-in)` in the VS Code picker

### Fixed
- Double-quoted string patterns now ignore escaped quotes at both the start and end

## [0.3.7] - 2025-01-09

### Fixed
- Resolved runaway string scopes by ensuring double-quoted strings only terminate on unescaped quotes
- Corrected brace/bracket/embedded command regions to ignore escaped delimiters
- Tightened line-comment detection so literal `#` characters inside brace-quoted blocks no longer cause issues

## [0.3.6] - 2025-01-08

### Added
- Language Server Integration with automatic detection and graceful fallback to built-in providers

## [0.3.5] - 2024-11-05

### Fixed
- Fixed invalid tclsh validation flag
- Fixed broken multi-line procedure parsing in completion provider
- Fixed shell injection vulnerability in test execution
- Fixed memory leaks from missing disposal registration
- Fixed string literal corruption in formatter
- Fixed duplicate edits in variable renaming

### Improved
- Enhanced diagnostic provider with proper backslash escape handling
- Improved debug adapter with better error reporting

## [0.3.0] - 2025-08-23

### Added
- Interpreter discovery for Tcl versions 8.4 through 9.0

## [0.2.1] - 2025-08-09

### Fixed
- Procedure rename now correctly updates calls inside brace groups and unsaved documents

## [0.2.0] - Initial Feature-Complete Release

### Added
- Comprehensive syntax highlighting (Tcl, Tk, Expect, namespaces, packages)
- Code formatter with configurable options
- IntelliSense: 250+ command completions, hovers, symbols, go to definition, references
- Diagnostics: Syntax validation with optional tclsh integration and quick fixes
- Debugging: Basic launch support with script execution and output capture
- REPL integration (evaluate selection / run file)
- Testing: Test discovery, execution, coverage scaffolding
- Refactoring: Rename, extract procedure/variable, inline variable
- Interpreter & package management utilities
- Project templates & VS Code task integration

---

Current supported scope and limitations are documented in [README.md](README.md), the [user guide](docs/USER_GUIDE.md), and the [debugging guide](docs/DEBUGGING.md).
