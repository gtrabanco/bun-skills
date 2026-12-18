---
name: bun-modernjs
description: >
  Modern JavaScript/TypeScript usage guide for Bun and Node: which ES2023-2027
  language features and runtime APIs are safe to use today, and exactly which
  Bun/Node version introduced them. Use when writing new code and choosing APIs
  (Object.groupBy, iterator helpers, using/DisposableStack, Temporal, Uint8Array
  toBase64/hex, Promise.try, structuredClone, import attributes, Map.upsert,
  Array.fromAsync, RegExp.escape...), when porting old idioms to modern ones,
  or when deciding polyfill-vs-native for a target runtime. Includes an
  anti-assumption probe script to verify features against the installed Bun
  before relying on them.
license: MIT
compatibility: Targets Bun >= 1.2 and Node >= 22; per-feature minimums live in references/availability.md. Verified against Bun 1.5.x.
metadata:
  author: gtrabanco
  version: "1.1.0"
  repository: https://github.com/gtrabanco/bun-skills
  category: modern-javascript
---

# Modern JS/TS on Bun and Node

Pick the modern API. Then verify the runtime actually has it — this catalog
targets Bun ≥ 1.2 (2024) and Node ≥ 22 wherever possible, with per-feature
minimums in the table. **Load only the topic you need:**

| Topic                                                          | Read                                                                   |
| -------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Availability matrix + probe policy                             | [references/availability.md](references/availability.md)               |
| ES2023→ES2027 language features per feature, with rewrites     | [references/es2024-es2027.md](references/es2024-es2027.md)             |
| Async: promises, resources (`using`), cancellation             | [references/async-and-resources.md](references/async-and-resources.md) |
| Iterators & generators (lazy pipelines, helpers, concat)       | [references/iterators.md](references/iterators.md)                     |
| Collections built-ins (Set methods, groupBy, upsert, weak)     | [references/collections.md](references/collections.md)                 |
| Binary: Uint8Array base64/hex, float16, transfer, resizable AB | [references/binary.md](references/binary.md)                           |
| Temporal & dates (replacing Date + date-fns/luxon)             | [references/temporal.md](references/temporal.md)                       |
| Modules: import attributes, defer, source phase, JSON          | TOML                                                                   | YAML imports | [references/modules.md](references/modules.md) |
| TypeScript 6/7 setup for Bun (`@types/bun`, `bun check`)       | [references/typescript.md](references/typescript.md)                   |

## The 5 modernization habits

1. **`for (const x of xs)` over `.forEach`**, iterator helpers over `.map/.filter` chains
   when consumption is bounded — the pipeline is lazy (ES2025).
2. **`using`/`await using` for every resource** (files, sockets, DB clients, timers):
   explicit disposal instead of `try/finally` sprawl (ES2026; in Bun ≥ 1.2, Node ≥ 22).
3. **Replace hand-rolled utils**: `Array.prototype.group`→`Object.groupBy`,
   lodash `_.groupBy`→`Map.groupBy`, `left-pad`→`padStart`, `lz-string base64`→`Uint8Array
.fromBase64`, `date-fns/luxon/moment/dayjs`→`Temporal` (where available), `util.promisify`
   → async APIs, manual `hasOwnProperty`→`Object.hasOwn`, `RegExp` escaping→`RegExp.escape`.
4. **`structuredClone` over `JSON.parse(JSON.stringify(x))`** for deep copy (native, faster,
   and handles Map/Set/Date/TypedArray correctly).
5. **Check availability before shipping polyfills**: `@babel/preset-env` guessing is not
   needed if you target Bun/Node; the table in [references/availability.md](references/availability.md)
   (verified with the probe script) says which runtimes need what.

## Anti-assumption: the probe script

Agents assume; runtimes differ. Before relying on any feature below, run:

```bash
bun -e 'for (const [n,o] of Object.entries({ groupBy: Object.groupBy, fromAsync: Array.fromAsync, try: Promise.try, temporal: typeof Temporal !== "undefined" ? Temporal : undefined, upsert: Map.prototype.getOrInsert, escape: RegExp.escape, rawJSON: JSON.rawJSON, b64: Uint8Array.fromBase64 })) console.log(n.padEnd(10), typeof o);'
```

If `typeof` is `"undefined"`, the feature is not in the installed Bun — check the _current_
docs (`https://bun.com/docs/<slug>.md`, e.g. file-types/utils/globals) and the release blog
posts (`https://bun.com/blog/bun-v<X>` introduce what shipped per version). Node parity per
feature listed in the per-feature files. A feature-version table quoted from memory is
out-of-date the moment Bun ships — the probe output is the only current line.
