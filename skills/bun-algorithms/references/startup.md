# Startup time: bytecode, compile, preloads

Startup is a feature: agents run CLIs thousands of times.

## Ladder (from first principles to the full kitchen sink)

| technique                                                | gain (typical)                                                                      | when                                                                                                                           |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| run `.ts` directly, no build                             | baseline                                                                            | Bun strips types in-process; do NOT add a build step for the runtime. (Exception: you publish `.d.ts` — then `tsc` for that.)  |
| `bun build --bytecode ./x.ts --target=bun --outdir dist` | 1.5–2x startup on small CLI; 2–4x on large apps                                     | CLI entrypoints, test runners, hooks                                                                                           |
| `bun build --compile --bytecode` bundle                  | same bytecode win + no Bun install at target                                        | distributable executables (still JIT; pass `--trim` — see below — to shrink it)                                                |
| `bun compile` (`bun build --compile --aot`)              | 3.5–4.7x faster start + ~39% less memory on typed code (type errors fail the build) | servers/CLIs whose code JSC compiles AOT; warmed-up JIT still wins on untyped code/`eval` (compile `--no-aot` to A/B)          |
| `bun compile --trim`                                     | hello world 69.5 → 19.4 MB (8.3x vs plain `bun build --compile`)                    | distributable binaries; removed APIs throw `ERR_FEATURE_REMOVED` when called (size docs: `--explain=trim` lists what was kept) |
| `--bytecode-order` PGO layout                            | measured in Bun docs: 1.0s → 0.53s cold start, −40 MB memory on a large CLI         | production CLI builds (JIT variants)                                                                                           |
| `--aot-order` PGO layout                                 | 1.67s → 0.69s cold start on a large CLI (Bun's numbers)                             | AOT executables, recorded on Linux                                                                                             |

## Bytecode quick recipe

```bash
bun build ./cli.ts --target=bun --bytecode --outdir dist         # CommonJS default
bun build ./cli.ts --compile --bytecode --format=esm --outfile app
```

Rules:

- Bytecode is **not portable across Bun versions** — regenerate on `bun upgrade`; don't
  commit `.jsc`; treat it as CI output.
- Source is still required (`.js` + `.jsc` pair) unless bundled with `--compile`.
- ESM bytecode only works with `--compile` (module metadata lives in the binary).
- Depth control: `--bytecode-depth=1` compiles top-level + direct functions only (smaller
  cache; nested functions JIT on first call).

## PGO with `--bytecode-order`

```bash
bun build --compile --bytecode ./cli.ts --outfile app                 # build
BUN_BYTECODE_ORDER_OUT=app.order ./app --help                          # record real usage
bun build --compile --bytecode --bytecode-order=app.order ./cli.ts --outfile app
```

- Profiles match by syntax hash, survive refactors, and work across `--target`s. Several
  profiles: `--bytecode-order=a.order,b.order` (most common first).
- `bytecodeOrderStats()` from `bun:jsc` reports hot vs cold coverage.

## JIT policy for CLI-shaped programs

Startup-heavy CLIs spend JIT time on code that runs once. Build with
`compile: { jitPolicy: 8 }` (or `--compile-jit-policy 8`) so early code stays interpreted,
then once the program is interactive: `Bun.unsafe.setJITPolicy(1)`.

## `bun compile` (AOT) specifics

- Typed code compiles to direct loads/inline calls. What kills it:
  `JSON.parse` results used directly (`as` casts don't help — see io-and-json: rebuild
  objects), `eval`/`new Function` code, `Array.prototype` mutations (built-ins read-only),
  computed keys on hot objects.
- `bun check --aot --explain src/cli.ts` lists slow paths (worst first) without building;
  `bun compile ./x.ts --explain` does the same at build time and suggests fixes.
- `int32` type from `bun` = 4-byte ints + no float checks in the executable:
  `import type { int32 } from "bun"` for fields of millions-of-objects classes;
  wrap arithmetic with `| 0` where the build needs proof.
- AOT runs **production by default**: no `.env`/`bunfig.toml` unless `--development` or
  `--compile-autoload-bunfig`; `import()` only loads code inside the build unless
  `--aot-allow-code-from-disk`; embed non-source assets with `--asset`; build for your
  platform only. `--sourcemap=external` keeps sources out of the binary; `--obfuscate`
  also empties function/class names.
- `bun compile <pkg-name>` builds the installed npm package's CLI; `bun test --aot` compiles
  tests + imports and runs those; one runtime shared by many programs via
  `--no-compile-runtime` + `bun --aot-program-file` (build/run with the same Bun version).

## Preload and config cost

- `--preload ./profiling.ts` runs before user code — keep it tiny on hot paths
  (a `--preload` that imports a framework costs its own startup).
- `bunfig.toml` conventions are read once per process; don't put logic there.
- `bun --hot` (server reload without process restart) is a dev-time tool; measure with
  plain runs when comparing startup.

## What _not_ to do

- Don't transpile your runtime TS with `tsc`/esbuild "for speed" — Bun's logger reads the
  TS directly; the transpile step adds startup.
- Don't ship bytecode for one-shot scripts (its parse win is smaller than its write cost).
- Don't `--minify` before generating bytecode "for size" unless you also measured startup:
  smaller code → less bytecode, but the win is usually startup-bound, not size-bound.
