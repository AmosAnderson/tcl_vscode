# Dependency and Security Review — 2026-11-12

## Dependency updates

Checked all direct dependencies against the npm registry's stable `latest` tags and refreshed transitive dependencies within their supported ranges. The runtime debug adapter/protocol, TypeScript, Mocha, Mocha typings, and VS Code test runner were already current.

| Direct dependency | Before | After |
| --- | --- | --- |
| `@types/node` | 26.6.5 | 26.6.6 |
| `@types/vscode` | 1.140.0 | 1.146.0 |
| `@vscode/vsce` | 4.0.0 | 4.1.0 |
| `glob` | 13.0.6 | 14.0.5 |
| `oxlint` | 1.88.0 | 1.93.0 |

The extension now requires VS Code 1.146.0 to match its API typings. Extension-host tests use the same version. Node 22.12 remains the documented minimum; CI uses Node 24.

## Dependency security results

The initial npm audit reported eight affected package entries: two high, five moderate, and one low. These counts include packages affected through their dependencies, rather than eight distinct advisories. After updating, both `npm audit --json` and `npm audit --omit=dev --json` report **zero vulnerabilities**. `npm outdated --json` returns an empty object.

Resolved advisories:

- MSAL Node authorization flow disclosure: [GHSA-xcx6-jx8p-x3h5](https://github.com/advisories/GHSA-xcx6-jx8p-x3h5); Azure Identity now resolves MSAL Node 7.2.1.
- glob cancellation bypass: [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4); resolved to 14.0.5.
- minimatch denial of service: [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249); resolved to 11.0.8.
- qs serialization denial of service: [GHSA-6pq8-jhm2-2vcw](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw); resolved to 6.17.1.
- serialize-javascript escaping: [GHSA-m5mm-p8h7-m29v](https://github.com/advisories/GHSA-m5mm-p8h7-m29v); resolved to 7.1.4.

Scoped overrides move Mocha's glob to the project's direct glob range and Mocha/VSCE's minimatch to `^11.0.8`. Their upstream ranges still select affected major versions. Remove the overrides only when upstream supports patched versions and the audit, tests, and packaging pass without them.

`npm audit signatures` verified registry signatures for all 184 installed dependency packages and attestations for 20. Every resolved lockfile package has an HTTPS npm registry URL and an integrity hash. Signature verification covers installed packages, not optional binaries for other operating systems. A clean `npm ci` succeeds with zero vulnerabilities; the local npm version reports its install-script approval notice for the reviewed VSCE signing helper.

## Review scope

Manual review covers command construction, archive handling, temporary source files, debugger authentication/loopback restrictions, CI permissions, release validation, and package contents. The workflows use read-only repository permissions except the release publishing job; checkout credentials are not persisted.

Two source-level fixes accompany the updates:

- Package creation previously used unrestricted metadata for the archive output path and passed bare globbed filenames through Tcl `exec` to tar. Metadata could select a path outside the package directory; filenames could be interpreted as tar options or, on POSIX, Tcl redirections. The task now validates name/version metadata, prefixes relative paths with `./`, and terminates tar options with `--`. Regression tests check rejected traversal, unchanged existing files, and literal archive members.
- Diagnostics wrote document contents to temporary files with default filesystem permissions. They now create both source and helper files exclusively with mode `0600`, preventing other-user reads on POSIX systems under permissive umasks. Tests check cleanup on all platforms and permission bits on POSIX; Windows access remains governed by directory ACLs.

Secretlint 10.2.2's recommended preset found zero secrets in the 110 tracked working-tree files (107 text files and three binary images). No suppression directives were present. The scan excludes Git history, untracked files, and credential formats not recognized by the rules.

## Remaining hardening items

- The loopback debugger has no unauthenticated connection timeout or request-size cap. A local process can occupy its single connection. Authentication prevents unauthorized debugging, but connection resource limits remain follow-up work.
- Other generated temporary scripts in `tclProcess.ts`, `taskProvider.ts`, `interpreterManager.ts`, `testProcess.ts`, and `coverageProvider.ts` still use default filesystem permissions. They generally hold helpers, paths, or metadata rather than complete document copies. Consistent private-file creation across those paths remains follow-up work, especially on shared POSIX systems.

## Validation environment

Local checks use Windows, Node 26.13.1, npm 11.20.0, Tcl 8.6.18 with TclOO and Thread 2.8.13, and VS Code 1.146.0. Tcl misinterprets this machine's default temporary path; checks use `TEMP` and `TMP` pointing to the ignored `.vscode-test/tmp` directory instead.

| Check | Result |
| --- | --- |
| Clean `npm ci` | Passed; lockfile reproducible |
| Full and production npm audits | Zero vulnerabilities |
| Registry verification | 184 signatures and 20 attestations verified |
| `npm outdated --json` | No outdated direct dependencies |
| `npm run lint` / `npm run compile` | Passed |
| `npm run test:unit` | 104 passed |
| `npm test` after security fixes | 192 passed, including three new regressions |
| Release-validation tests | 37 passed |
| Secretlint recommended preset | Zero findings in 110 tracked files |
| `npm exec -- vsce ls` / `npm run package` | Passed with normal VSCE checks enabled |
| Diff whitespace check | Passed with existing CRLF conventions respected |

The extension-host run emits nonfatal output-channel disposal warnings and exits successfully. POSIX filename and permission branches of the new tests require Linux/macOS CI. The locally built VSIX is `.vscode-test/tcl-syntax-security-update.vsix`; no release was published.

This is a dependency audit, automated secret scan, focused manual source review, and regression validation. It is not a penetration test or a guarantee against unknown vulnerabilities. Linux/macOS execution remains covered by the configured CI matrix and was not run locally.
