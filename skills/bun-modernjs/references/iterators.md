# Iterators & generators in modern JS

## The helper set (ES2025; verified in Bun ≥ 1.2)

On every iterator (including `map.values()`, `set.keys()`, `xs[Symbol.iterator]()`,
generator returns):

```
.map(fn) .filter(fn) .take(n) .drop(n) .flatMap(fn)
.reduce(fn, init) .forEach(fn) .some(fn) .every(fn) .find(fn) .findLast? (verify)
.toArray() .[Symbol.iterator]()
```

Static: `Iterator.from(x)` — wraps any iterable/iterator-like.
ES2026 adds `Iterator.concat(...iters)`.

## Laziness: the whole point

```ts
// eager: 100k items filtered + mapped + sliced → ~2_Array + full scans
const page = xs
  .filter((p) => p.ok)
  .map((p) => p.name)
  .slice(0, 10);

// lazy: consumes exactly until 10 matches
const page2 = xs
  .values()
  .filter((p) => p.ok)
  .map((p) => p.name)
  .take(10)
  .toArray();
```

Chain "costs" one wrapper object per step (allocation at pipeline build, not per item) —
for 2–4 steps with a bounded consumer (small `take`) it beats arrays; for a full `toArray`
over everything, arrays are fine. Measure when N is large and steps are many.

## Compose pipelines over generators

```ts
function* naturalNumbers() {
  for (let i = 1; ; i++) yield i;
}

const odds = naturalNumbers()
  .map((n) => n * 2 + 1)
  .take(5)
  .toArray(); // [3, 5, 7, 9, 11]
```

## Async iteration

- `for await (const chunk of stream)` — `ReadableStream`, async generators, Node streams
  (Bun synchronizes both).
- `Array.fromAsync(asyncIter)` — the collector; `mapFn` support: `Array.fromAsync(gen, x => x * 2)`.
- Iterator helpers are **sync-only** for now (`AsyncIterator` helpers = separate proposal —
  probe `AsyncIterator.from`/`.map` before using).

```ts
// Batching async consumption (no helper exists): write the generator once, reuse everywhere.
async function* batches<T>(
  src: AsyncIterable<T>,
  n: number,
): AsyncGenerator<T[]> {
  let buf: T[] = [];
  for await (const x of src) {
    buf.push(x);
    if (buf.length === n) {
      yield buf;
      buf = [];
    }
  }
  if (buf.length) yield buf;
}
```

## Generators as producers with resources

```ts
function* range(start: number, end: number) {
  for (let i = start; i < end; i++) yield i;
}
// on early consumption (break in for..of), generator's return() runs — closing over cleanup:
function* rows(db: Database) {
  const stmt = db.query("SELECT * FROM t");
  try {
    const it = stmt.raw().iterate?.() ?? [];
    yield* it;
  } finally {
    stmt.finalize?.();
  }
}
```

`finally` in a generator runs when the consumer leaves (break, throw, `.return()`).
In `Bun.serve` generator responses, Bun calls `return()` when the client disconnects.

## Zip & friends (ES2027 — probe first)

```ts
// when available:
for (const [a, b] of Iterator.zip(xs, ys)) { ... }
const both = Iterator.zipKeyed(temps, times);            // { temps, times }
```

Status on Bun 1.5.0: the functions exist (`typeof Iterator.zip === "function"`) but calling
them throws `TypeError: GetIteratorFlattenable expects its first argument to be an object`
for valid inputs — **probe behavior, not just presence**, before relying. Until it works,
the index-join loop is the honest fallback:

```ts
const n = Math.min(xs.length, ys.length);
for (let i = 0; i < n; i++) use(xs[i]!, ys[i]!);
```

## Pitfalls

- **One-shot**: iterators are consumed; a `map.values()` iterator used twice silently yields
  the second time from `done`. Materialize (`toArray()` / spread) only if you'll reuse.
- No `flatMap`-deep on iterators — it's one level.
- Lazy pipelines only "run" on consumption: a `pipeline.map(...).filter(...)` with no
  terminal op does nothing (and leaks nothing — GC recovers).
- Mutation between steps: iterator chains hold references; mutating the underlying map mid-
  iteration throws (`Map` modified during iteration) — snapshot keys first.
- `set.keys()` and `set.values()` are identical; use `set.entries()` when key === value pairs.
