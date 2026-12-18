# Memory & GC under JavaScriptCore (Bun)

Background that makes the rules click (Bun's own skill doc on JSC's GC, condensed):
Riptide is **non-moving, generational, parallel, mostly concurrent, conservative on the
stack**. Two collection modes:

- **Eden GC** — scans only recently allocated objects; fast, frequent (the one that_hits hot code).
- **Full GC** — scans everything; slower, rarer.

Objects that survive several eden collections get promoted; ever-larger survivors make eden
and full collections more expensive. Allocation happens in `MarkedBlock`s (16 KB) for small
cells and individually for big ones (> ~8 KB). **Any allocation may trigger a collection.**

## Symptoms → causes

| symptom                                                           | likely cause                                                                                 |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| rising RSS over hours                                             | unbounded cache/array; listeners not removed; timers not cleared; sockets/file watchers held |
| latency spikes every N requests                                   | large eden triggers from hot-path allocations; batch/pool to shrink trigger rate             |
| `Bun.gc(true)` (sync full) occasionally saves then it grows again | retention from closures/long-lived maps holding derived objects                              |
| slow full GC after a while                                        | millions of tiny long-lived objects; store aggregates instead, or in typed arrays            |

Idle-cost sharp edges since 1.4.1–1.5: JSC now **deletes JIT-compiled code** from idle
processes (an app idle 3 min after load can shed to a third of its RSS), idle-server GC
timers back off while occasional health checks tick, and blocked threads (Atomics.wait,
Bun.sleepSync) return their memory after ~100 ms. Consequence: after long idle, expect the
first burst of requests to re-JIT; don't diagnose it as a leak.

## Measuring

```ts
Bun.gc(true); // sync full GC (debug only — do not ship in hot paths); since 1.5 returns
// freed memory to the OS before returning
const h = (await import("bun:jsc")).heapStats(); // heapSize, objectCount, objectTypeCounts
Bun.nanoseconds(); // monotonic ns clock for bench fences
Bun.generateHeapSnapshot(); // JSC heap snapshot → Safari DevTools timeline
Bun.generateHeapSnapshot("v8"); // V8-format for Chrome DevTools
Bun.unsafe.mimallocDump(); // native (non-JS) heap summary (name kept; the allocator is a
// Rust one since 1.5 — heapStats().mimalloc has fewer fields)
// CLI: bun --heap-prof script.ts, bun --cpu-prof-md script.ts (markdown profiles, LLM-friendly)
// (also works under bun test on 1.5; --cpu-prof gives one profile per file with --parallel)
```

Process RSS vs JS heap: `process.memoryUsage.rss()` vs `heapStats().heapSize + extraMemorySize`.
A rising RSS with stable JS heap points at native memory (buffers, sqlite page cache, sockets).

## Rules

1. **Hot paths allocate as little as possible.** Reuse module-scoped scratch `Uint8Array`,
   `hasher`, `TextEncoder/Decoder`.
2. **Closures/lambdas in request paths allocate too.** In per-request code, hoist handlers to
   module scope (also lets Bun's `serve` share callbacks across every connection).
3. **Bound every cache.** Map + max size + evict-first-key; TTL for hot-but-skewy data.
   `WeakMap` when entries should die with the key object.
4. **Every listener/timer/socket must have an owner** and a teardown path:
   `AbortSignal`, `finally`, `using` (ES2026 explicit resource management; verified in Bun).
5. **Typed arrays over boxed arrays for numeric bulk data** (½–¼ the memory, no per-item GC).
6. **Long-lived big objects**: prefer `Bun.mmap` for static data; `postMessage` transfers
   (not clones) for workers; `ArrayBuffer.prototype.transfer()` to hand over ownership.
7. **Don't fight the GC**: `Bun.gc()`-spamming production paths is a code smell — if you
   can't make a leak go away, measure a snapshot and find the retain path.
8. **`smol: true`** on Workers (and `--smol`/bunfig `[run] smol`) shrinks JSC's heap target
   (~10–20% RSS win typical) at some throughput cost — right for many-worker fan-outs, not
   for a single-server hot loop.

## Leak checklist for reviews

- [ ] Module map/array/caches: has an eviction bound?
- [ ] `setInterval`/`setTimeout` recorded & cleared on shutdown/abort?
- [ ] `emitter.on`/`addEventListener` with a matching `off`/`removeEventListener`?
- [ ] Sockets (`Bun.listen`, `Bun.connect`) closed on end, error, abort?
- [ ] SQLite `Database`/`Statement` finalized/closed (or process-level with a plan)?
- [ ] Awaiting long ops hold `req.signal`/`AbortController`, not the whole request object?
- [ ] `globalThis` never used as your cache (it is protected from GC for the process lifetime).

## When retention is intentional

- Process-level singletons (config, router table): fine — one copy per lifetime.
- `WeakMap` for parser results keyed by request/pathname: memory is recovered by GC pressure,
  no eviction logic needed.
- `FinalizationRegistry` for OS resource mirrors (fd-like): cleanup hook, not a lifecycle
  mechanism (finalizers run "eventually").
