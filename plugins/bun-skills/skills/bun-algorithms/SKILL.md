---
name: bun-algorithms
description: >
  Performance-focused TypeScript/JavaScript algorithm patterns for the Bun runtime
  (JavaScriptCore). Use when writing or reviewing hot paths, data structures, or
  algorithms that run under Bun and need them to be fast and memory-lean: choosing
  collections, loops, string building, hashing, binary data, JSON, streaming,
  caching, worker/parallel strategies, or arguing about why a pattern is slow.
  Covers measured idioms, when each algorithm wins, memory/GC pressure (JSC
  generational GC), Bun-native primitives (Bun.hash, ArrayBufferSink, FileSink,
  sqlite, typed arrays) and benchmarking with mitata/Bun.nanoseconds.
license: MIT
compatibility: Requires the Bun runtime (JavaScriptCore); benchmarks need mitata (bun add -d mitata). Verified against Bun 1.5.x.
metadata:
  author: gtrabanco
  version: "1.1.0"
  repository: https://github.com/gtrabanco/bun-skills
  category: runtime-performance
---

# Bun performance algorithms (JavaScriptCore edition)

Load only the reference you need; every file is self-contained.

| Task in front of you                                     | Read                                                                   |
| -------------------------------------------------------- | ---------------------------------------------------------------------- |
| Pick a collection / data structure for a workload        | [references/collections.md](references/collections.md)                 |
| Loop idioms, arrays, iterators, lazy pipelines           | [references/loops-and-iterators.md](references/loops-and-iterators.md) |
| String building, parsing, encoding, text processing      | [references/strings.md](references/strings.md)                         |
| Binary data, typed arrays, sinks, compression, hashing   | [references/binary-and-hashing.md](references/binary-and-hashing.md)   |
| JSON, SQL (bun:sqlite), file I/O, network I/O throughput | [references/io-and-json.md](references/io-and-json.md)                 |
| Memory, GC pressure, leaks under JSC                     | [references/memory-and-gc.md](references/memory-and-gc.md)             |
| Concurrency: async boundaries, workers, parallelism      | [references/concurrency.md](references/concurrency.md)                 |
| Startup time: bytecode, compile flags, preloading        | [references/startup.md](references/startup.md)                         |
| How to measure before optimizing (rules + scripts)       | [references/measuring.md](references/measuring.md)                     |

## The 10 rules (measured, not folklore)

1. **Measure first.** No ratio without a bench case. See [measuring](references/measuring.md).
2. **`Set`/`Map` beat `Array` for membership** once the collection outgrows ~10 entries and is
   checked repeatedly — O(1) vs O(n); build the Set once outside the hot loop.
3. **Sum/scan a large array with an indexed `for`** (`for (let i = 0; ...)`) — it is the fastest
   and least-allocating form on JSC. `reduce` is the _slowest_ way to fold an array (no escape
   from per-call closure overhead; 3–20x the `for` time on 200k elements).
4. **`forEach` costs an allocation per call** (closure); fine for clarity on small arrays,
   avoid in per-request code.
5. **String building: keep `+=` until measured otherwise.** JSC ropes make `+=` cheap;
   `push`+`join` wins for _thousands_ of pieces; `Bun.ArrayBufferSink`/`FileSink` wins for
   binary/incremental buffered output. An array of thousands of strings + one `join` also
   beats concatenating huge megabyte strings repeatedly.
6. **Lazy pipelines with iterator helpers** (`.map().filter().take()`) carry work only as far
   as it is consumed; a bounded prefix (`take(n)`) never computes the tail. Prefer them over
   `slice(0, n)` chains that materialize whole arrays first.
7. **Reuse buffers** (`hashInto`, `digest(into)`, `Bun.allocUnsafe`, pooled `Uint8Array`) on
   per-call paths; `JSON.parse` → build your own objects to stabilize hidden classes used later.
8. **Every allocation can trigger GC** — eden collections are short, but a hot path that
   allocates megabytes per request hands the GC its job. Batch, pool, and avoid throwaway
   objects/closures (see [memory-and-gc](references/memory-and-gc.md)).
9. **Go native before going clever.** On Bun, `Bun.file/Write`, `bun:sqlite` (statements are
   cached, enable WAL), `Bun.hash` (wyhash/xxhash, non-crypto), `Bun.CryptoHasher`,
   `Bun.gzipSync/zstd`, `structuredClone` fast path, `Response.json()` run in native code and
   beat a hand-rolled JS implementation of the same job.
10. **Node-isms are not Bun-isms.** `Buffer.toString` vs `Uint8Array` helpers,
    `fs.createReadStream` vs `Bun.file().stream()`, `setTimeout(0)` vs `Bun.sleep(0)` and
    `queueMicrotask` all behave differently on JSC — verify, don't copy folklore.

## Anti-assumption contract (agent discipline)

Bun + TypeScript move fast and agents over-trust memory. When a rule in these references is
load-bearing for a change:

- **Probe the runtime** before relying on an API: `typeof X` / a 5-line `bun -e "..."` script.
  Bun installations differ; docs describe the _latest_ release.
- **Check the live CLI surface** (`bun <cmd> --help`) and the current docs page
  (`https://bun.com/docs/<slug>.md` returns markdown for all mdx pages) when a flag's
  behavior matters — don't quote from memory.
- **Re-measure** anything the catalog claims on _your_ data shape; ratios shift with data,
  version and platform.
- If an assumption failed, record what you checked next to the pattern you skipped or applied.
