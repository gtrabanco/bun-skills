# Collections: Set methods, groupBy, upsert, weak refs

## Set algebra (ES2025)

```ts
const a = new Set(users.map((u) => u.id));
const b = new Set(admins.map((u) => u.id));

a.union(b); // new Set — both
a.intersection(b); // in both
a.difference(b); // a - b
a.symmetricDifference(b); // xor
b.isSubsetOf(a); // every b in a?
b.isSupersetOf(a);
a.isDisjointFrom(b); // no overlap?
```

- All return _new_ `Set`s (except the boolean predicates). They take **any iterable** —
  `a.union(array)` works, no pre-conversion needed.
- Replace `lodash.union/intersection` and `[...a].filter(x => b.has(x))` patterns.

## Grouping

```ts
// immutable object by string-able key (null-prototype!)
Object.groupBy(xs, (x) => x.kind);

// Map by any key shape (numbers, objects, mixed) — prefer this unless you need JSON
Map.groupBy(xs, (x) => x.kind);
```

- `Object.groupBy` returns a null-prototype object: `Object.keys(...)` is required for
  iteration; it is safe against prototype pollution; but `hasOwnProperty` checks are wrong
  (nothing inherits them) — use `Object.hasOwn` explicitly.
- Keys are `ToPropertyKey`'d: `1` and `"1"` collide in `Object.groupBy`; they don't in `Map.groupBy`.

## Upsert (ES2026)

```ts
const counts = new Map<string, number>();
counts.getOrInsert(word, 0) + 1; // wrong if used as lookup only
const n = counts.getOrInsert(word, 0) + 1; // get + maybe set, in one call
counts.set(word, n);
// or computed:
counts.getOrInsertComputed(word, () => 0);
```

WeakMap mirrors: `weakmap.getOrInsert(obj, [])` (keys must be objects/symbols).
Replaces the `let v = m.get(k); if (!v) {...}` ceremony. On a big hot map, this also drops one
hash lookup per miss (get+set → single probe).

## Weak collections

| class                  | behavior                                                   | use                                                                         |
| ---------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------- |
| `WeakMap`              | keys are objects (or symbols, ES2023); entry dies with key | per-object metadata: caches, caches keyed by request/records, private state |
| `WeakSet`              | membership dies with object                                | "seen" markers without retention                                            |
| `WeakRef`              | dereffable weak reference                                  | caches with GC pressure, DOM-ish graphs                                     |
| `FinalizationRegistry` | callback after GC                                          | resource mirror cleanup (fd, native handle); **not** for app logic          |

```ts
const meta = new WeakMap<Request, Trace>();
// no eviction code needed: when the request object is unreachable, entry is collectible
```

## Ordered maps as caches

`Map` iterates in insertion order — O(1) LRU:

```ts
class Lru<K, V> {
  readonly #m = new Map<K, V>();
  constructor(private max: number) {}
  get(k: K): V | undefined {
    if (!this.#m.has(k)) return undefined;
    const v = this.#m.get(k)!;
    this.#m.delete(k);
    this.#m.set(k, v); // refresh recency
    return v;
  }
  set(k: K, v: V): this {
    if (this.#m.has(k)) this.#m.delete(k);
    else if (this.#m.size >= this.max)
      this.#m.delete(this.#m.keys().next().value as K);
    this.#m.set(k, v);
    return this;
  }
}
```

(ES2026-era: `Map.prototype.getOrInsert`-style + iterator helpers `take/drop` make some
purges tiny: `for (const k of m.keys().take(evict)) m.delete(k);` — probe).

## Typed-array-backed collections when keys are dense integers

For a known small range (e.g. state bytes 0-255, tile ids < 2^20), `Uint8Array`/`Uint32Array`
beat `Set<number>`; see bun-algorithms/collections.md for when density wins.

## What's still not built-in

- Sorted map / tree — use index-based structures or npm (`functional-red-black-tree` etc.)
- Immutable collections — freeze literals, or npm (`immer`, `Record`-style copy-on-write)
- Multi-map — `Map<K, Set<V>>` + `getOrInsert`
