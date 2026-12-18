# Availability matrix

Numbers below are **minimum runtime versions**. "verified" means the feature probed as
available on Bun 1.5.0 / (Node column) in this repo's environment. Re-verify against the
installed binary before shipping; Node versions from nodejs release notes / MDN
browser-compat-data, cross-checked against Bun docs/blog.

## Language features (ECMAScript)

| Feature                                                         | ES               | Bun min                                    | Node min              | note                         |
| --------------------------------------------------------------- | ---------------- | ------------------------------------------ | --------------------- | ---------------------------- |
| `Object.groupBy`, `Map.groupBy`                                 | 2024             | 1.0.x                                      | 21.0                  | verified Bun 1.5             |
| `Promise.withResolvers`                                         | 2024             | 1.0.x–1.1 (docs: 1.2 blog lists it)        | 22.0                  | verified                     |
| `Array.prototype.findLast/findLastIndex`                        | 2023             | 1.0                                        | 18.0                  | verified                     |
| `structuredClone`                                               | 2022 (HTML)      | 1.0                                        | 17.0                  | verified; Bun has fast path  |
| Change array by copy (`toSorted,toSpliced,toReversed,with`)     | 2023             | 1.0                                        | 20.0                  | verified                     |
| `Array.prototype.at`                                            | 2022             | 1.0                                        | 16.6                  | verified                     |
| `Object.hasOwn`                                                 | 2022             | 1.0                                        | 16.9                  | verified                     |
| Top-level `await`                                               | 2022             | 1.0                                        | 14.8                  | verified                     |
| Class `static` blocks                                           | 2022             | 1.0                                        | 16.4                  | verified                     |
| `Array.fromAsync`                                               | 2026             | 1.2-era                                    | 22.0                  | verified                     |
| Set methods (`union/intersection/difference/...`)               | 2025             | 1.2-era                                    | 22.0                  | verified                     |
| Iterator helpers (`.map/.filter/.take/.drop/...`)               | 2025             | 1.2 (blog: "Iterator helpers")             | 22.0                  | verified                     |
| `Promise.try`                                                   | 2025             | 1.2 (blog)                                 | 24.0                  | verified                     |
| `RegExp.escape`                                                 | 2025             | 1.2.22 (types; runtime verified)           | 24.0                  | verified                     |
| `Float16Array`, `Math.f16round`                                 | 2025             | 1.2 (blog)                                 | 24.0 (v8 12.4+/24)    | verified                     |
| Duplicate named capture groups                                  | 2025             | 1.2-era                                    | 24.0                  | verified                     |
| RegExp modifiers `(?i:...)`                                     | 2025             | 1.2-era                                    | 24.0                  | check engine on old versions |
| JSON modules (`with { type: "json" }`)                          | 2025             | 1.2-era                                    | 22.0                  | verified                     |
| Import attributes (`with { type }`)                             | 2025             | 1.1.14 (docs loaders)                      | 20.10/22              | verified                     |
| `JSON.rawJSON` + `JSON.parse` source text                       | 2026             | 1.2-era (rawJSON verified)                 | 21.0                  | verified                     |
| `Uint8Array.fromBase64/toBase64/fromHex/toHex/setFromBase64...` | 2026             | 1.2 (blog)                                 | 24.4+ rollouts        | verified                     |
| `Math.sumPrecise`                                               | 2026             | 1.5 (verified)                             | 24.4+                 | verified                     |
| `Error.isError`                                                 | 2026             | 1.2 (blog)                                 | 24.4+                 | verified                     |
| `Map.prototype.getOrInsert/getOrInsertComputed` (+WeakMap)      | 2026             | 1.5 (verified)                             | 24.x                  | verified                     |
| `Iterator.concat`                                               | 2026             | 1.5 (verified)                             | 26.x                  | verified                     |
| `using` / `await using` (explicit resource mgmt)                | stage-4 → ES2026 | 1.1.x (verified 1.2)                       | 22.0 (flag→enabled)   | verified                     |
| `DisposableStack`/`AsyncDisposableStack`                        | ES2026-era       | 1.3 (blog: implements)                     | 24.x                  | verified                     |
| `Temporal` (full namespace)                                     | 2027 (stage 4)   | 1.3+ (verified 1.5; blog: temporal global) | 26.x                  | verified                     |
| `Iterator.zip/zipKeyed` (Joint Iteration)                       | 2027 shipped era | fn present in 1.5, **broken/probe**        | 26.x                  | **probe first**              |
| `Atomics.pause`                                                 | 2026 era         | 1.5 (verified)                             | 26.x                  | verified                     |
| Well-formed... (`Symbol.dispose/asyncDispose`)                  | pre-ES           | 1.1.x                                      | 20.x LTS via polyfill | verified native              |

*"1.0.x–1.2-era": feature predates precise tagging in this catalog; the probe decides.

## Runtime / Web APIs on Bun (native, prefer over npm)

| API                                                  | Bun min                           | note                                                     |
| ---------------------------------------------------- | --------------------------------- | -------------------------------------------------------- |
| `Bun.file/Bun.write` (syscall-picked IO)             | 0.x                               | core — always                                            |
| `Bun.hash` (wyhash/xxhash/crc)                       | 1.0                               | non-crypto hashing                                       |
| `Bun.CryptoHasher` (+`digest(into)`)                 | 0.x                               | crypto incremental                                       |
| `Bun.password` (argon2id/bcrypt)                     | 1.0.x                             | async off-thread                                         |
| `bun:sqlite` (cached statements, WAL)                | 0.x                               | fastest JS sqlite driver                                 |
| `Bun.serve` (+reusePort, http2/http3 experimental)   | 0.x/1.1+                          | reusePort 1.0.x                                          |
| `Bun.listen/Bun.connect` (TCP)                       | 0.x                               | one-handler-per-server design                            |
| `Bun Manny` mmap (`Bun.mmap`)                        | 0.x                               | Linuxzero-copy                                           |
| `Bun.Glob`                                           | 0.2                               | glob; `scan/asIterator`                                  |
| `Bun.S3Client`                                       | 1.1.x                             | native S3                                                |
| `Bun.RedisClient`/`Bun.redis`                        | 1.2.x (docs redis 1.2.23 pub/sub) | valkey/redis                                             |
| `Bun.sql` (postgres)                                 | 1.1.x                             | tagged templates                                         |
| `Bun.YAML`                                           | 1.3 (blog)                        | parse/stringify                                          |
| `Bun.secrets`                                        | 1.3                               | OS keychain                                              |
| `Bun.stripANSI/stringWidth/sliceAnsi/wrapAnsi`       | 1.3                               | terminal strings                                         |
| `Bun.randomUUIDv7`                                   | 1.1.x                             | monotonic UUID                                           |
| `Bun.deepEquals`                                     | 1.1.x                             | fast deep equal                                          |
| `Bun.FetchSession` (+ `{ session }` per-request)     | 1.5 (verified)                    | pooled fetch with own TLS/proxy/keep-alive               |
| `Bun.semver.order`, `Bun.diff.*` (patch/apply/hunks) | 1.5 (verified)                    | jsdiff-shaped; `diff` npm replacement                    |
| `Bun.Archive` zip (create/extract, auto-detect)      | 1.5 (verified)                    | tar since earlier; write()/read() format flag            |
| `Promise.allKeyed` / `allSettledKeyed` \*            | 1.5 (verified)                    | object-shaped `Promise.all` (TC39 stage 3)               |
| `import.meta.glob` (+ `?inline/?worker/?url` suffix) | 1.5 (verified)                    | Vite-shaped; run/test/build + dev server                 |
| `bun:jsc` heapStats/bytecodeOrderStats               | 1.2+                              | GC/startup introspection                                 |
| `bun build --bytecode`                               | 1.0.x                             | startup                                                  |
| `bun build --compile`                                | 1.1.x                             | executables                                              |
| `bun compile`(AOT)                                   | 1.5.x (experimental)              | type-driven machine code; `--trim`, `--aot-order`        |
| `bun build --dts` / `--library`                      | 1.5.x                             | .d.ts + publishable package.json from the bundler        |
| `bun check`                                          | 1.5.x                             | parallel type checker (tsc 7.1 parity, `-i` incremental) |
| `bun fmt` / `bun lint`                               | 1.5.x                             | formatter/linter (Prettier/ESLint compatible configs)    |
| import loaders: yaml/toml/json5/xml/md/sqlite        | 1.1.x–1.4 (yaml 1.3, xml 1.4)     | `with { type: "yaml" }` etc                              |
| `import defer * as ns` / `import.source()`           | 1.4-era (verified)                | lazy/wasm source (runtime-usable since 1.5)              |
| `HTMLRewriter`                                       | 0.x                               | streaming html rewrite                                   |
| `Bun.Transpiler`                                     | 0.x                               | in-process TS/JSX                                        |
| `--hot`, `--watch`                                   | 0.x/1.0                           | server hot reload / process restart                      |
| `Bun.spawn` IPC, `timeout`/`maxBuffer` opts          | 1.0.x                             | child processes                                          |

Node-column meaning: first LTS/Current version where it's default-enabled. When in doubt,
`node -p "typeof X"` — faster than trusting any table (including this one).

## Probe policy (when the matrix is not enough)

```bash
bun probe.mjs   # see SKILL.md one-liner; extends: Temporal, DisposableStack, Atomics.pause, Iterator.zip
node probe.mjs  # same probe for node parity
```

Write the probe into the repo when the feature is load-bearing (e.g. a `features.ts` with
`export const hasTemporal = typeof Temporal !== "undefined"`) so CI guards it.
