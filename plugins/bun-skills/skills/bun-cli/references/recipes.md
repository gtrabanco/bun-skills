# Recipes: everyday agent jobs with the Bun CLI

Copy-paste-shaped solutions; every command's flags were verified against `bun <cmd> --help`
on Bun 1.5.0 (2026-12-18) or the linked docs page. Re-verify flags with `--help` if your
binary is older.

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
bun test --reporter-junit-suites=flat     # flatten nested describe blocks in the JUnit XML
bun test --update-snapshots       # after an intentional UI/text change
CLAUDECODE=1 bun test             # quiet agent output: failures + summary only
bun test --only                   # run only test.only()/describe.only() markers; combine with -t
bun test --only-failures          # hide passing tests from output
bun test --environment=jsdom      # DOM in tests (package needed); or a `@vitest-environment jsdom` comment per file
bun test --files-from=failed.txt  # run exactly the listed test files (CI retries)
bun test --aot                    # compile tests + imports AOT, run the compiled code
```

Vitest files run as-is on Bun 1.5+: `bun test` executes
`import { test, expect, vi } from "vitest"` natively (no `vitest` install) — top-level
`vi.mock()` is hoisted, `test.extend` fixtures, `expect.poll`, fake-timer async variants and
Jest/Vitest `.snap` files all work. Not read: `vitest.config.ts` — port those options to
`bunfig.toml` (`[test] environment = "happy-dom"`, `globals = "vitest"`, `preload`, ...).
Not supported yet: browser mode, `bench`, Chai chains, `vitest/config` subpaths.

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
bun pm fetch                      # download deps to cache without installing (Docker layer split)
bun install --offline             # then install with zero network requests
bun pm cache pack cachefile       # bundle cache entries this lockfile needs → restore with `bun pm cache unpack cachefile` on another machine
bun prune --production            # drop dev deps from node_modules
bun --filter '*' typecheck        # run a script across all workspaces
```

Lockfile notes: `bun.lock` is text (JSONC-ish); diffable and reviewable. Deleted
`node_modules`? Reinstall is warm from the cache. `bun.lockb` is the old binary form —
(regenerate by running `bun install`).

## Type checking

```bash
bun check                         # all files, all cores; tsc 7.1-parity messages
bun check --incremental           # tsconfig.bun-check.tsbuildinfo cache (gitignore it)
bun check -p packages/server      # project
bun check -b                      # references too
bun check --no-follow-imports src/api.ts   # only errors in the named files
bun check --timing                # slowest files listed (type-check perf hunt)
bun check -i                      # incremental: only recheck what your change affected
bun check --no-follow-imports src/api.ts   # whole project loaded; errors only in named files (pre-commit, per-file migrations)
bun check --aot --explain src/cli.ts       # AOT slow-path report without building
bun check src/a.ts --noUncheckedIndexedAccess   # trial strictness without editing tsconfig
```

Emitting `.d.ts` from the bundler instead of `tsc --declaration` (Bun ≥ 1.5):

```bash
bun build ./src/index.ts --outdir dist --dts          # bundle + per-file declarations (type errors fail the build)
bun build --library                                    # + publish-ready package.json (exports/types/files), `cd dist && bun publish`
```

## Format & lint

```bash
bun fmt                           # rewrite (JS/TS/CSS/HTML/JSON/YAML/MD/…, Prettier-compatible)
bun fmt --check                   # CI gate: 1 = unformatted, 2 = error
bun fmt --staged                  # pre-commit hook: formats and re-stages
bun fmt --changed=main            # only files differing from a branch
bun fmt --stdin-filepath src/a.ts < file   # pipe formatting for generated output
bun lint                          # ESLint/oxlint config picked up automatically; 1,048 built-in rules
bun lint --fix file.ts            # autofix; write (skips behavior-changing fixes; --fix-suggestions/--fix-dangerously for the rest)
bun lint --type-aware             # enable the 62 type-dependent rules (no `typescript` package needed)
bun lint --type-aware --type-check file.ts  # same run also reports type errors
bun lint --rule 'eqeqeq: [error, smart]'   # per-invocation rule tuning
bun lint --rule 'unicorn/*: off'  # disable a plugin set
bun lint --explain no-floating-promises    # rule docs in the terminal
bun lint --doctor                 # which rules run natively; which eslint plugins you can delete
bun lint -f json -o out.json      # machine-readable output (also github, junit, sarif, unix, ...)
```

## Bundling & executables

```bash
bun build ./src/cli.ts --outdir dist --target=bun --minify --sourcemap
bun build ./app.ts --compile --bytecode --outfile app          # single-file executable (JIT)
bun build --compile --bytecode --bytecode-order=app.order ./cli.ts --outfile app   # bytecode PGO
bun compile ./server.ts --outfile server                        # AOT machine code (types become real compilation; type errors fail)
bun compile ./server.ts --trim --outfile server                 # AOT + drop unused runtime APIs (~8x smaller hello-world)
bun compile --aot-order=server.order ./server.ts --outfile server  # AOT PGO (record with a Linux run)
bun build ./islands/*.tsx --splitting --format=esm --outdir dist            # code splitting
bun build ./server.ts --external pg --target=node --outdir dist              # externals
bun build "./pages/**/*.ts" --outdir dist                       # glob entry points
```

Notes: `bun compile` builds production by default (no `.env`/bunfig; `--development` to flip),
can't run macros or module-loader hooks, and embeds `--asset` files explicitly. `--explain`
lists the lines that compiled to slow paths. `bun build` defaults to production too — pass
`--development` for dev builds of React etc.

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
