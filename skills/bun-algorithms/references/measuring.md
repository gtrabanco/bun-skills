# Measuring: how to bench before you optimize

Doctrine: **no ratio without a bench case**. Any "optimization" without a measured number is
a diff, not an improvement. Re-measure your data, your platform, your Bun version.

## Toolchain (all local, no deps beyond Bun)

1. **mitata** — microbenchmarks (`bun add -d mitata`): statistically sound, pretty output.
2. **`Bun.nanoseconds()`** — monotonic ns clock for quick fences.
3. **`performance.now()`** — Web standard; same clock, ms with sub-ms precision.
4. **`hyperfine`** — CLI/whole-process timing (`hyperfine 'bun run x.ts' --warmup 3`).
5. **bombardier / oha** — HTTP load testing (must be as fast as `Bun.serve`, or results skew).
6. Profiles: `bun --cpu-prof-md script.ts` (markdown CPU profile, LLM-friendly),
   `bun --heap-prof script.ts`, `bun --cpu-prof`.

## The repo's benches

`bench/*.bench.ts` back the ratios quoted across these references:

```bash
bun bench/loops.bench.ts        # for vs of vs forEach vs reduce (200k ints)
bun bench/collections.bench.ts  # Set.has vs includes, Map vs dynamic-key object
bun bench/strings.bench.ts      # += vs push+join
```

Add a bench here whenever you re-verify or extend a claim; re-run on your Bun version and
note the numbers in the reference you are editing.

## mitata pattern

```ts
import { bench, run, summary, line } from "mitata";

const N = 100_000;
const data = Array.from({ length: N }, (_, i) => i % 97);

summary(() => {
  bench("indexed for", () => {
    let s = 0;
    for (let i = 0; i < data.length; i++) s += data[i]!;
    return s;
  });
  bench("reduce", () => data.reduce((a, x) => a + x, 0));
  bench("forEach", () => {
    let s = 0;
    data.forEach((x) => {
      s += x;
    });
    return s;
  });
});

await run();
```

## Fairness rules

- **Warm up**: mitata does; for hand-rolled fences, run the body a few thousand times before
  timing, then average ≥ 5 runs.
- **Clamp GC noise**: measure with and without a `Bun.gc(true)` between cases; if the delta
  is large, your case allocates — that is part of the result, report both.
- **Avoid dead-code elimination**: return/accumulate a value and `console.log` it once
  outside the timed region, or Bun may delete the whole "optimized" code.
- **One variable at a time**: same data shape, same version. Re-run the loser after the
  winner; if the order flipped, your environment is noisy.
- **Absolute + relative**: report `ms/op` and the multiple. A "2x faster" on 30 ns/op is noise.
- **Throughput vs latency**: p50/p99 (mitata shows distributions). Optimizing p50 while
  p99 explodes is a regression in user terms.

## The band

- < ±5% = **within noise**; not an optimization. Change for clarity, not speed.
- 5–20% = real but situational; name the context.
- > 20% = structural change; worth the diff.

## Quick fences (no deps)

```ts
const t0 = Bun.nanoseconds();
work();
const t1 = Bun.nanoseconds();
console.log(`work: ${(t1 - t0) / 1e6} ms`); // ns → ms
```

## Memory measurement recipe

```ts
const rss0 = process.memoryUsage.rss();
const h0 = (await import("bun:jsc")).heapStats();
/* ...workload... */
Bun.gc(true); // only when measuring retain, not hot-path cost
const h1 = (await import("bun:jsc")).heapStats();
console.log({
  jsDeltaMB: (h1.heapSize - h0.heapSize) / 1e6,
  rssDeltaMB: (process.memoryUsage.rss() - rss0) / 1e6,
});
```

- Stable RSS + growing heap → JS-side retention (leak checklist in memory-and-gc).
- Growing RSS + stable heap → native memory (buffers, sqlite cache, no `break` on streams).

## Recording results in the repo

For every rule these references make, the bench that produced the number lives in a script
and the claim cites it: `bun run bench/foo.ts`. When you re-verify on your project, keep the
script and the number together — future agents then inherit a measurement, not a rumor.
