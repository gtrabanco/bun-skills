# Loops, arrays and lazy pipelines

Measured on Bun 1.5 / JSC, 200k integers, mitata (see `measuring.md`). Ratios are directional
for JSC: expect different numbers on V8/Node.

## The measured ladder (sum 200k numbers; `bun bench/loops.bench.ts`)

| Form                                          | relative              | note                                                                                       |
| --------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------ |
| `for (let i = 0; i < a.length; i++)`          | **1x** (~140 µs)      | hoisting `.length` into a var measured no reliable win on JSC — do it only for readability |
| `for (const x of a)`                          | ~3x                   | iterator allocation; still fine for readability outside hot paths                          |
| `a.forEach(fn)`                               | ~4.5x                 | closure call per element                                                                   |
| `a.reduce((acc,x) => acc+x, 0)`               | ~15–27x (~2.4–3.7 ms) | worst: every step is a closure + GC pressure                                               |
| `for await (...)` on buffered async iterables | only when async       | never to iterate sync data                                                                 |

Re-measured on Bun 1.5.0 (this repo's bench, 3 runs; reduce has high variance run to run —
the floor moved from ~14x to ~15x+).

Rules:

- Hot loop over a big array → indexed `for`.
- Small arrays (dozens), `map/filter` chains are clearer and the cost is noise.
- Never `reduce`-fold a hot array. `reduce` is for _reducing to a value that isn't a sum-like
  fold_ (building a group map) or when lengths are tiny.
- Looping a `Map` is a different story since Bun 1.5: `for (const [k, v] of map)` no longer
  allocates a `[k, v]` array per entry (6.9x on the Bun bench; measured here at ~4.5 µs for
  1k entries vs ~22 µs for `map.forEach`) — prefer `for..of` over `forEach` on Maps now.

## Iterator helpers: lazy, bounded pipelines

ES2025 (Bun ≥ 1.2 era; verified with `typeof ([] as any)[Symbol.iterator]().map === "function"`)
adds `.map/.filter/.take/.drop/.flatMap/.reduce/.toArray/.forEach/.some/.every/.find` to
iterators, plus `Iterator.from` and (ES2026, in Bun ≥ 1.5) `Iterator.concat`.

```ts
// materializes two full arrays before slicing:
const first10 = users
  .filter(isActive)
  .map((u) => u.email)
  .slice(0, 10);

// touches only 10 elements:
const first10b = users
  .values()
  .filter(isActive)
  .map((u) => u.email)
  .take(10)
  .toArray();
```

When the pipeline ends in `some/every/find` instead of `toArray`, iterators also save the
allocation of every intermediate array — search/scan code should iterate, not gather.

Caveats:

- Each helper wraps the previous iterator: a _very_ long chain has per-step overhead; past ~10
  steps, fold manually or use `for`.
- Helpers need `toArray()` (or consumption) to do anything; leaving one running is a leak of
  generator state.
- `Object.groupBy(xs, f)` returns a `null`-prototype object; `Map.groupBy(xs, f)` a Map. Use
  the Map form when keys aren't string-safe (numbers 1 and "1" collide on objects).

## Async iteration: know who buffers

```ts
// Bun.file stream taps into the native reader; fast default:
for await (const chunk of Bun.file(path).stream()) { ... }

// async work inside a loop serializes; hoist independent awaits:
for (const u of users) await save(u);          // serial
await Promise.all(users.map(u => save(u)));    // parallel, but watch unbounded fan-out
```

- With concurrency needs, chunk it: `Array.fromAsync` (ES2026, in Bun ≥ 1.0.x; verified) pairs
  well with a generator that batches:

```ts
async function* batches<T>(xs: AsyncIterable<T> | Iterable<T>, size: number) {
  let buf: T[] = [];
  for await (const x of xs) {
    buf.push(x);
    if (buf.length === size) {
      yield buf;
      buf = [];
    }
  }
  if (buf.length) yield buf;
}
for await (const group of batches(users, 100)) {
  await Promise.all(group.map(save));
}
```

- `Promise.all` on unbounded user input is a footgun (thousands of concurrent sockets/files);
  batch or use a pool (see concurrency.md).

## Array allocations and hidden classes

- Build with `Array.from`/literal push; avoid `new Array(n)` + holes when possible.
- Destructuring the same shape keeps ICs monomorphic; don't mix `{}` and `null` in one container.
- `[...a, ...b]` and `a.concat(b)` copy; `{a:slice}` spread in call args can deopt megamorphic
  call sites — cargo-cult `.apply` is gone, spread is fine for small arity.
- `arr.length = 0` clears in place and keeps capacity (cheaper than re-allocating a hot buffer).
- Reuse scratch arrays/objects across calls when the shape never leaks (module-scope scratch).

## Sorting and searching

- Default `sort` is O(n log n) and stable; supply a comparator that never returns NaN.
- Repeated queries on a sorted array: `binarySearch` via `Math.floor((lo+hi)/2)`; JSC sort is
  fast but binary beats sort-per-query.
- For rank/temporal sort keys, cache the key on the object once (one property add during
  construction — never add properties to a hot object after creation: it transitions the
  hidden class on _every_ object of that shape in Bundles created by the same literal).
- Bucket sort when the key space is a small fixed range (histogram, age buckets).

## Edit-like loops (avoid livelock)

- Building output while filtering → iterate once and push into separate arrays if you need both;
  don't `splice` inside `forEach`.
- `push` amortized O(1); capacity grows geometrically; there is no shrink — `arr.length = n`
  for a bounded ring buffer.

## Anti-folklore (measured false on JSC at Bun 1.5)

- "cache `array.length` in the loop condition" — no measurable effect on JSC; readability call.
- "cache `obj.prop` in a local always helps" — only for complex getters / megamorphic reads;
  property access on a stable class is already cheap.
- "spread is always slow" — small spreads compile to the same thing; huge
  `[...bigIterable]` does allocate; prefer `Array.from(iter)` (same thing, clearer intent).
- "`forEach` is 16x slower" — true on V8 at large N, false on JSC (~4.5x) and irrelevant
  below ~200 elements. A multiple without a size is a rumor.
- "Map iteration is slow in JS engines" — was true on JSC ≤ 1.4 (per-entry array alloc);
  Bun 1.5 reads key/value directly in hot loops (measured ~6x faster than 1.4 rates).
