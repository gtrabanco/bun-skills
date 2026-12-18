# Recipes: everyday agent jobs with the Bun CLI

Copy-paste-shaped solutions; every command's flags were verified against `bun <cmd> --help`
on Bun 1.5 or the linked docs page. Re-verify flags with `--help` if your binary is older.

## Run something

```bash
bun run script.ts                 # TS out of the box; type-strip, no compile step
bun --watch script.ts             # restart on change (kqueue/inotify; native watchers)
bun --hot server.ts               # HMR: soft reload, globalThis persists; servers keep running
bun --check script.ts             # type check, then run (nothing runs if errors)
bun --smol script.ts              # smaller JSC heap (~RSS win, some throughput cost)
bun --env-file=.env.local script.ts
bun -e 'console.log(typeof Temporal)'   # inline probe; also `bun -p "Bun.version"`
bun run -F ./packages/api dev     # run script in matching workspace package(s)
BUN_OPTIONS="--preload ./tracing.ts" bun test   # global flag injection
```

## Tests

```bash
bun test                          # happy path: fast, one process, shared registry
bun test --check                  # type check tests + imports first
bun test test/http/*.test.ts     # glob or file list; `-t "regex"` matches test names
bun test --parallel               # workers-per-core; each file isolated (fresh global)
bun test --parallel --no-isolate  # fastest for many tiny files sharing a big import graph
bun test --isolate=modules        # fresh modules, shared globals: middle ground; reuse JIT
bun test --rerun-each=50 --seed=123   # flaky hunts with reproducible randomness
bun test --coverage --coverage-reporter=text    # gate coverage (thresholds via bunfig.toml test.coverageThreshold)
bun test --reporter=junit --reporter-outfile=junit.xml
bun test --update-snapshots       # after an intentional UI/text change
CLAUDECODE=1 bun test             # quiet agent output: failures + summary only
bun test --only                   # run only test.only()/describe.only() markers; combine with -t
bun test --only-failures          # hide passing tests from output
```

Isolation ladder: plain (fastest, shared state) → `--parallel` (per-file global+process pool)
→ `--isolate=modules` (fresh modules, kept JIT) → `--parallel` (implies per-file isolation).
Pick the weakest isolation that keeps the suite deterministic.

## Package management

```bash
bun install                       # install from package.json; writes bun.lock
bun install --frozen-lockfile     # exact lockfile versions; no drift
bun ci                            # alias for frozen install; fails when package.json ≠ bun.lock
bun install --prefer-offline      # warm cache first; fetch missing only
bun install --offline             # never touch network; errors on missing cache
bun add -d @types/bun             # dev dep (exact pattern for the types package)
bun add pkg@next --exact          # exact-pinning installs
bun remove pkg && bun install     # cleaner than manual node_modules surgery
bun update --interactive          # sorted by outdate-ness
bun pm why left-pad               # explain why a package is installed
bun pm ls --all | head -50        # dependency tree (pipe: don't let it flood the context)
bun audit                         # vulnerabilities from the advisory DB
bun pm cache                      # show default cache dir
bun prune --production            # drop dev deps from node_modules
bun --filter '*' typecheck        # run a script across all workspaces
```

Lockfile notes: `bun.lock` is text (JSONC-ish); diffable and reviewable. Deleted
`node_modules`? Reinstall is warm from the cache. `bun.lockb` is the old binary form —
(regenerate by running `bun install`).

## Type checking

```bash
bun check                         # all files, all cores; tsc7.1-parity messages
bun check --incremental           # tsconfig.bun-check.tsbuildinfo cache (gitignore it)
bun check -p packages/server      # project
bun check -b                      # references too
bun check --no-follow-imports src/api.ts   # only errors in the named files
bun check --timing                # slowest files listed (type-check perf hunt)
bun check --aot --explain src/cli.ts       # AOT slow-path report without building
bun check src/a.ts --noUncheckedIndexedAccess   # trial strictness without editing tsconfig
```

## Format & lint

```bash
bun fmt                           # rewrite (JS/TS/CSS/HTML/JSON/YAML/MD/…, Prettier-compatible)
bun fmt --check                   # CI gate: 1 = unformatted, 2 = error
bun fmt --staged                  # pre-commit hook: formats and re-stages
bun fmt --changed=main            # only files differing from a branch
bun fmt --stdin-filepath src/a.ts < file   # pipe formatting for generated output
bun lint                          # ESLint-compatible config & rules output
bun lint --fix file.ts            # autofix; write
bun lint --rule 'eqeqeq: [error, smart]'   # per-invocation rule tuning
bun lint --rule 'unicorn/*: off'  # disable a plugin set
```

## Bundling & executables

```bash
bun build ./src/cli.ts --outdir dist --target=bun --minify --sourcemap
bun build ./app.ts --compile --bytecode --outfile app          # single-file executable
bun build --compile --bytecode --bytecode-order=app.order ./cli.ts --outfile app   # PGO
bun build ./islands/*.tsx --splitting --format=esm --outdir dist            # code splitting
bun build ./server.ts --external pg --target=node --outdir dist              # externals
```

After `bun upgrade`, regenerate bytecode (`.jsc` is engine-version-bound).

## Upgrade / channel switching

```bash
bun --version                     # what's here now
bun upgrade                       # stable
bun upgrade --canary              # canary; also enables crash reports
bun upgrade --stable              # back
```

Pin channel per-repo with `.bun-version` (`canary` on its own line = track canary).
`setup-bun` in CI takes `bun-version: latest|canary|1.3.3|1.3.x`.
When a canary fixed a bug you were chasing, record `bun --version` output in your report.

## Debugging tricks

```bash
bun --inspect script.ts           # inspector protocol (WebKit debugger tools)
bun --cpu-prof-md script.ts        # markdown CPU profile (LLM-greppable)
bun --heap-prof script.ts          # heap snapshot at exit (Chrome/WebKit loadable)
bun --print "Bun.version"          # quick value printing
bun -e 'import("bun:jsc").then(m => console.log(m.heapStats().heapSize))'
bun my.ts 2>&1 | head -40          # errors print stack; pipe instead of scrollback
```
