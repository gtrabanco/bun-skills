# Async, promises, cancellation, resources

## Deferred creation

```ts
const { promise, resolve, reject } = Promise.withResolvers<void>();
// ES2024; replaces the manual new Promise assignment dance.
```

Try `Promise.try(...)` first (ES2025) when wrapping a function that may throw synchronously:

```ts
const p = Promise.try(() => riskySync()); // sync throws become rejections
```

## Cancellation (prefer signals over races)

```ts
// fetch / streams / sleep know AbortSignal natively:
const res = await fetch(url, { signal: req.signal }); // per-request abort
await fetch(url, { signal: AbortSignal.timeout(5_000) }); // timeout + underlying abort
await Bun.sleep(1_000, { signal }); // Bun sleep honors signal (verify signature per version)

// manual bridging
const { promise, reject } = Promise.withResolvers<void>();
signal.addEventListener("abort", () => reject(signal.reason), { once: true });
```

`Promise.race([work, timeout])` leaves `work` running — it's only a timeout for the _waiter_,
not the work. `AbortSignal.timeout` cancels the underlying op. Neutral:

| need                             | use                                                                                            |
| -------------------------------- | ---------------------------------------------------------------------------------------------- |
| all succeed concurrently         | `Promise.all` (bounded input)                                                                  |
| named results, no index-juggling | `Promise.allKeyed({ user, posts })` — object in, object out (Bun ≥ 1.5; `allSettledKeyed` too) |
| best-effort partial results      | `Promise.allSettled`                                                                           |
| first success                    | `Promise.any`                                                                                  |
| first settle (e.g. leaderboard)  | `Promise.race`                                                                                 |

## Explicit resource management (ES2026)

```ts
async function copyFile(a: string, b: string) {
  await using src = Bun.file(a).stream(); // Symbol.asyncDispose
  await using dst = Bun.file(b).writer(); // closed on scope exit, even on throw
  for await (const chunk of src) dst.write(chunk);
}
```

- `using` = sync (`Symbol.dispose`), `await using` = async (`Symbol.asyncDispose`).
- `DisposableStack` (Bun ≥ 1.3) groups many disposals; `.defer(fn)`, `.adopt(value, disposer)`,
  `.use(disposable)`, `.move()` — the last one transfers the stack to another scope (use in
  factories that return "close everything" handles).
- classes: `class X implements Disposable { [Symbol.dispose]() { ... } }`.

**When to `using` over `try/finally`:** two or more resources in one scope, or the resource's
`dispose` is the entire cleanup (no other error path). One-resource `try/finally` is still fine.

## Microtask vs macrotask

| tool                             | when it runs                 | use                                                 |
| -------------------------------- | ---------------------------- | --------------------------------------------------- |
| `queueMicrotask`                 | right after current task     | resolve-chain continuation; cache-hit paths         |
| `Promise.resolve().then`         | same as microtask            | idem                                                |
| `Bun.sleep(0)` / `setTimeout(0)` | next macrotask (~1ms on Bun) | yield to event loop between chunks                  |
| `setImmediate` (node compat)     | check phase                  | interleave after I/O — prefer `Bun.sleep(0)` in Bun |

## Error models

- `error.cause` (ES2022): wrap with context without losing the original:
  `throw new Error("load config failed", { cause: err })`.
- `error.isError`, `SuppressedError` (from `using` — dispose errors are chained, check
  `.error` and `.suppressed` for the first/second failure).
- `unhandledrejection`/`uncaughtException` handlers: process-level last resort, never business
  logic.

## Promise anti-patterns

- **Floating promises**: any `promise` not awaited inside a function loses errors. Lint rule
  (Bun lint): enforce `no-floating-promises`-style discipline.
- `Promise.all` on unbounded user input — batch with a pool (see bun-algorithms/concurrency.md).
- Returning `async` from `forEach` — the promise is discarded (serial-ish accident).
- `new Promise(executor)` wrapping an existing promise factory (`util.promisify` legacy) —
  native APIs are already promise-based.

## structuredClone pitfalls

- Functions/DOM nodes/error `stack` are not cloneable (`DataCloneError`).
- Errors clone with `message`/`name`, not `stack` (verify per version before relying).
- For workers, prefer transferring `ArrayBuffer`s (`postMessage(buf, [buf])`) — a _clone_ of
  100 MB buffer copies; a _transfer_ is O(1).
