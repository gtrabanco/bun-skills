# Collections: what to use for each workload

Bun = JavaScriptCore. Ratios below were measured on Bun 1.5 with the repo's own benches
(`bench/collections.bench.ts` — run them); they hold for JSC, not V8, and shift with
key/element count. The Set-vs-includes gap collapses on tiny warm arrays (JSC optimizes both
below ~ns); the O(n) cost of `includes` returns as soon as the needle is missing or the
needle sits late in the array — which is exactly the case worth protecting against.

## Decision table

| Workload                 | Best default                                                                     | Why                                                                          | Avoid                                                    |
| ------------------------ | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------- |
| Membership test, dedup   | `Set` (build once)                                                               | O(1) `has`; array `.includes` is O(n) per call                               | repeated `arr.includes`                                  |
| Key→value, dynamic keys  | `Map`                                                                            | faster than object literals with dynamic keys on JSC; no prototype/meta cost | `{}` with `obj[key]` churn                               |
| Structure keys, Booleans | `Object.freeze`d const object                                                    | cheaper reads, good for tiny static tables                                   | Map for fixed tiny tables                                |
| FIFO queue               | index-based head pointer over an array                                           | `shift()` is O(n)                                                            | array as queue with `shift()`                            |
| Ordered set of integers  | `Uint8Array`/`Uint32Array` flags or sorted array + binary search                 | density beats hashing                                                        | Set of numbers when exact membership on a range suffices |
| Priority queue           | binary heap on a plain array                                                     | JSC has no builtin                                                           | sorted array with `sort` per push                        |
| Sparse data              | `Map<number, T>` or an actual object, _depending on size_                        | negatives/huge indices blow up dense arrays                                  | plain array for sparse indices                           |
| 2-arg lookup             | `Map<K, Map<K2,V>>` or composite string key `${x}\u0000${y}`                     | nested Maps keep O(1)                                                        | nested object mutates hidden classes                     |
| LRU cache                | `Map` + reinsert-on-read (`delete` → `set` keeps recency order; evict first key) | `Map` iteration is insertion-ordered                                         | object — key order quirks                                |
| Large sum/scan           | indexed `for`                                                                    | see loops reference                                                          | `reduce`, `forEach`                                      |
| Grouping                 | `Object.groupBy`/`Map.groupBy` (Bun ≥ 1.0.33-era JSC; verified in 1.5)           | native, less code                                                            | manual reduce for clarity-only reasons                   |

## Verified idioms (bun 1.5, mitata)

Re-measured on Bun 1.5.0 final: Map set+get with dynamic keys ~100 µs vs object ~255 µs
(2.5x); the Map-iteration fast path (no per-entry array) landed in 1.5 — see loops-and-iterators.

```ts
// WRONG default: O(n) membership in a loop
for (const u of users) {
  if (bannedIds.includes(u.id)) continue; // O(banned) per user
}

// RIGHT: build the Set once, O(1) per probe
const banned = new Set(bannedIds);
for (const u of users) {
  if (banned.has(u.id)) continue;
}
```

```ts
// Object with dynamic keys churns hidden classes and is slower than Map on JSC:
const bySlug = new Map<string, Post>();
bySlug.set(slug, post); // measured faster than bySlugSlug[slug] = post
```

```ts
// Queue with head pointer instead of shift()
class Queue<T> {
  #a: T[] = [];
  #head = 0;
  push(v: T) {
    this.#a.push(v);
  }
  shift(): T | undefined {
    if (this.#head >= this.#a.length) return undefined;
    const v = this.#a[this.#head]!;
    this.#a[this.#head] = undefined as T; // release reference
    if (++this.#head > 1024 && this.#head * 2 > this.#a.length) {
      this.#a = this.#a.slice(this.#head); // compact when half is garbage
      this.#head = 0;
    }
    return v;
  }
  get size() {
    return this.#a.length - this.#head;
  }
}
```

## Typed arrays: the only array when it is numeric

For numeric work, `Float64Array`/`Int32Array` are unboxed: no boxing, no holes, PRNG-friendly
cache locality. Regular `number[]` elements must be tagged values.

```ts
const pixels = new Uint8Array(width * height * 4); // not new Array(len).fill(0)
const positions = new Float64Array(n * 3);
```

Notes:

- `new Array(n)` creates a HOLEY array; filling it later makes it HOLEY_ELEMENTS — slower
  loads than a PACKED array built with push/from. Prefer `Array.from({length: n}, (_, i) => ...)`.
- Pass `.subarray(start, end)` (no copy) instead of `.slice(start, end)` (copies) when the
  callee only reads.
- `buf.at(i)`, `.findLast`, `.copyWithin`, `.fill`, `.sort` all work on typed arrays.

## When to hand-roll: pointers, obeys, early exits

- Early-exit loops beat `filter().find()` chains that walk the array twice.
- Flavor `Array.prototype.sort((a,b) => a.x - b.x)` is stable; for a repeated sort with an
  expensive comparator, precompute the sort key (`map` → `sort` → `map` back, Schwartian).
- For unique heavy items, `set.add` + `set.size` is your counter — don't re-count arrays.

## Bun-native replacements that beam past JS

| Job                                          | Replace with                                                            |
| -------------------------------------------- | ----------------------------------------------------------------------- |
| fast non-crypto hash (hash tables, sharding) | `Bun.hash` (wyhash), `Bun.hash.xxHash64`, `Bun.hash.crc32`              |
| crypto digest, incremental                   | `Bun.CryptoHasher` (+ `.digest(into)`)                                  |
| deep equality (tests, change detection)      | `Bun.deepEquals`                                                        |
| binary concat                                | `Bun.concatArrayBuffers`                                                |
| incremental output buffer                    | `Bun.ArrayBufferSink` (`start({ asUint8Array: true })`)                 |
| keyword/route match on many patterns         | `Bun.FileSystemRouter` (compiled) or `URLPattern`                       |
| glob matching over many files                | `new Bun.Glob(pattern)` then `scan({ onlyFiles: true })`                |
| semver compare sort                          | `Bun.semver.order` / `satisfies` (no `semver` npm dep)                  |
| config parsing                               | `Bun.YAML`, `Bun.TOML`, `Bun.JSON5`, `import ... with { type }` loaders |

## Cache-fit and hit-rate notes

- A cache must evict: bound size (Map order trick) or TTL. Unbounded arrays/maps are the
  most common slow leak (see memory-and-gc).
- Use a stable, cheap key: for numbers-augmented strings, `id + "\u0000" + rev` beats
  `JSON.stringify(obj)` on hot paths. If you must stringify objects, cache the stringified key.
- `Map<WeakKey, Data>` for per-object metadata: when the object dies, so does the entry
  (`WeakMap` keys: objects, symbols).
