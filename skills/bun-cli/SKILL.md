---
name: bun-cli
description: >
  Driving the Bun CLI correctly from an agent, including the canary/stable
  release channel. Covers the discovery-first workflow (bun --help,
  bun <command> --help, docs as markdown at bun.com/docs/…md), script running
  (run/--watch/--hot/--filter), package management (install/add/ci/frozen,
  offline cache, workspaces), building (build --bytecode, compile), test
  runner (parallel, isolate, coverage, agents-friendly output), formatting &
  linting (bun fmt / bun lint) and type checking (bun check / --check),
  environment variables (BUN_OPTIONS, BUN_JSC_*, proxy) and upgrading Bun
  (upgrade --canary / --stable, .bun-version, setup-bun, crash reports).
  Use whenever a Bun command must be composed, debugged, configured in CI,
  or when deciding whether a flag exists on the installed version.
---

# Bun CLI for agents: discovery first

A flag quoted from memory drifts as Bun ships patch to patch. Get the truth from the
binary itself, in this order:

1. `bun --help` — top-level command table (also identifies the installed version, first line).
2. `bun <command> --help` — every flag of that command, plus footer **“Full documentation is
   available at https://bun.com/docs/<slug>”** (exact doc URL per command).
3. Fetch that doc as markdown — every docs page is available at its URL + `.md`:
   `https://bun.com/docs/runtime/check.md`, `/docs/test.md`, `/docs/installation.md`,
   `/docs/pm/cli/install.md`, `/docs/runtime/bunfig.md`, `/docs/compiler/aot.md`,
   `/docs/bundler/index.md`, `/docs/format.md`, `/docs/lint.md`.
4. Still unsure a runtime API exists? Probe it (`bun -e "typeof X"`), don't guess.
5. If `bun nosuchsubcommand` errors ("Script not found"), the installed Bun predates that
   command — check the docs for the version's availability, or propose the upgrade path.

Copy-ready command recipes (tests, installs, bundles, upgrades, CI) live in
[references/recipes.md](references/recipes.md).

## Command map (what runs what)

| I need to…                | command                            | key flags                                                                                                                                             |
| ------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| run a TS/JS file          | `bun run ./f.ts` (or `bun ./f.ts`) | `--watch`, `--hot`, `--check`, `--smol`, `--inspect`, `--preload`, `--env-file=`, `--define k=v`, `--cwd`                                             |
| run a package.json script | `bun run dev` (= `bun dev`)        | `--filter <glob>` / `-F` for workspaces, `--shell=bun                                                                                                 | system`, `-b` force bun runtime |
| run on many cores/hosts   | `bun --filter '*' ...`             | or env `BUN_OPTIONS`                                                                                                                                  |
| install deps              | `bun install` / `bun ci`           | `--frozen-lockfile` `--production` `--offline` `--prefer-offline` `--dry-run` `omit`                                                                  |
| add/remove                | `bun add <pkg>` / `bun remove`     | `-d` dev, `--peer`, `--exact`, workspaces via `--filter`                                                                                              |
| update                    | `bun update <pkg>`                 | `--interactive`, `--lockfile-only`                                                                                                                    |
| bundle                    | `bun build ./a.ts`                 | `--outdir` `--target=bun                                                                                                                              | node                            | browser` `--format=esm | cjs | iife` `--splitting` `--minify` `--sourcemap` `--bytecode` `--external` `--define` |
| executable                | `bun compile ./cli.ts`             | `--bytecode` `--bytecode-order` `--compile-jit-policy` `--outfile` `--target` `--minify` `--bytecode-depth`                                           |
| test                      | `bun test`                         | `--check` `--parallel[=n]` `--isolate[=modules]` `--coverage` `--reporter=junit` `--preload f.ts` `--timeout` `-t name` `--rerun-each=count` `--seed` |
| type check                | `bun check`                        | `-p` `-b` `--incremental` `--no-follow-imports` `--timing` `--aot --explain` files…                                                                   |
| format                    | `bun fmt [paths/globs]`            | `--check` `--staged` `--changed` `--stdin-filepath` `--parser` `--doctor`                                                                             |
| lint                      | `bun lint [paths/globs]`           | `--fix` `--staged` `--changed` `--rule 'x: [error, opt]'`                                                                                             |
| package mgmt utils        | `bun pm`                           | `scan` `pack` `bin` `ls` `licenses` `hash` `cache` `whoami` `untrusted/trust`                                                                         |
| upgrade Bun               | `bun upgrade`                      | `--canary` (or `--stable` to go back) — see below                                                                                                     |

Never invoke `bun test` for changes to _Bun itself_ — in the Bun repo, use `bun bd test`.
(That is Bun's own agent doc; mention it just in case an agent is working in `oven-sh/bun`.)

## The release channel: stable vs canary

Bun releases an **untested canary build on every commit to main**. Chores:

```bash
bun upgrade              # latest stable
bun upgrade --canary     # jump to latest canary build
bun upgrade --stable     # back to stable
bun --version            # e.g. "1.5.0" (stable) or "1.5.0-canary.1+a82a8977d"
```

- `.bun-version` file in a repo root pins the version for the team/CI tooling
  (`canary` as its sole line = always track canary; version string = pin).
- GitHub CI (`oven-sh/setup-bun@v2`): `with: { bun-version: "latest" | "canary" | "1.3.3" | "1.3.x" }`.
- Canary builds upload crash reports automatically (Bun report) — that is a feature, not a bug.
- Docker images: `oven/bun:canary`; `bunx bun-pr <commit>` fetches the per-commit CI build when
  bisecting a regression (registry tool, not a `bun` builtin).
- Do not run canary in production services; use it to verify a fix/feature exists before the
  next stable, and bisect regressions.

**Agent workflow on canary:** (1) `bun upgrade --canary`; (2) re-run the failing thing;
(3) if fixed — report the canary version that fixed it (`bun --version`); (4) run
`bun upgrade --stable` to restore unless the fix requires waiting for release.

## Env vars an agent touches

| var                                                                                   | effect                                                           |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `BUN_OPTIONS`                                                                         | global flag injection: `BUN_OPTIONS="--hot" bun run dev`         |
| `BUN_CONFIG_MAX_HTTP_REQUESTS`                                                        | cap fetch/install concurrency (256 fetch / 64 install defaults)  |
| `BUN_CONFIG_VERBOSE_FETCH=curl`                                                       | log fetch calls (curl-style)                                     |
| `BUN_RUNTIME_TRANSPILER_CACHE_PATH`                                                   | transpile cache dir; `"0"`/`""` disables                         |
| `BUN_INSTALL_CACHE_DIR` / `BUN_INSTALL_GLOBAL_DIR` / `BUN_INSTALL_GLOBAL_BIN`         | cache/global install paths                                       |
| `BUN_JSC_useJIT=0`, `BUN_JSC_useFTLJIT=0`, `BUN_JSC_logGC=1`, `BUN_JSC_forceRAMSize`… | JavaScriptCore tuning/debug (JSC flags, all prefixed `BUN_JSC_`) |
| `CLAUDECODE=1` / `AGENT=1` / `REPL_ID=1`                                              | quieter test output for agents (failures only)                   |
| `BUN_CONFIG_NO_CLEAR_TERMINAL_ON_RELOAD`                                              | keep `--watch` from clearing the terminal                        |
| `NO_PROXY` / `HTTPS_PROXY` / `NPM_CONFIG_REGISTRY`                                    | proxy/registry routing                                           |

## CI cheat sheet

```yaml
- uses: oven-sh/setup-bun@v2
  with: { bun-version: "latest" } # or "canary"
- run: bun ci # == bun install --frozen-lockfile; fails on drift
- run: bun check # type check
- run: bun lint # exit 1 = errors; 0 = warnings only
- run: bun fmt --check
- run: bun test --check --coverage --reporter=junit --reporter-outfile junit.xml
```

Warm the install cache when possible (`--prefer-offline` on later jobs) and save
`tsconfig.bun-check.tsbuildinfo` (path from `--incremental`) as an artifact to reuse type
-check state.

## Output ergonomics for agents

- Prefer machine-readable: `--reporter=junit`, `--coverage` (text), `bun check --all` for
  every error (default groups >50), `bun test --fail-only` style behaviors, and `AGENT=1`.
- Pipe long outputs through a file (tmp) instead of truncating in the tool call.
- Non-zero exits are meaningful: `bun check`/`bun fmt --check` (1 = unformatted, 2 = error),
  `bun lint` (1 = errors, 0 = warnings-only) — treat as CI failure, never ignore silently.
