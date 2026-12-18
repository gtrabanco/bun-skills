# Concurrency: async boundaries, workers, parallelism

## Event loop hygiene

- Don't block the loop: > ~10 ms of sync CPU in a `Bun.serve` handler is felt by every
  concurrent request. Move to a worker, chunk the work, or precompute.
- `Bun.sleep(ms)` / `Bun.sleepSync(ms)`; `setTimeout(0)` is fully scheduled (measured ~1 ms
  minimum on Bun 1.5); `queueMicrotask` for a "next tick now" (sub-µs). Prefer
  `await Bun.sleep(0)` over `setTimeout(0)` for a yield.
- I/O (files, sockets, fetch, sqlite IO) is async native — while a JS-level sync loop runs,
  nothing else does. Chunk heavy loops (time-slice with `await Bun.sleep(0)` between batches)
  if you must stay on the main thread.

## Workers (`new Worker(path)`, or `node:worker_threads` for API compat)

- Choose for **CPU-bound parallelism** (hashing, compression, image/video transcoding,
  model inference decode). Not for I/O: Bun's loop already multiplexes those.
- Share nothing, message your data: `postMessage` _clones_ by default. Use
  `ArrayBuffer.prototype.transfer()`/`postMessage(buf, [buf])` to hand over memory without
  copying, or `SharedArrayBuffer` + `Atomics` for shared scratch space.
- `new Worker(path, { smol: true })` reduces worker heap for fan-out fleets.
- Pool them: N = `navigator.hardwareConcurrency` (Bun implements it) for CPU-bound; reuse
  workers — a fresh worker pays JIT warm-up every time.

```ts
// pool sketch
const size = navigator.hardwareConcurrency;
const idle: Worker[] = Array.from(
  { length: size },
  () => new Worker(new URL("./worker.ts", import.meta.url).href),
);
const queue: ((w: Worker) => void)[] = [];
const take = () => idle.pop() ?? new Promise<Worker>((r) => queue.push(r));
const give = (w: Worker) => queue.shift()?.(w) ?? idle.push(w);
```

- `structuredClone` has a fast-path in Bun for common shapes (measured; docs:
  web-apis/structured-clone). Prefer plain data for messages: no class instances with
  methods, no functions (non-cloneable).

## Parallel execution on one thread

- `Promise.all` — the default; all inputs run concurrently; rejects fast. Fine when the
  input list is bounded (headers, 5 URLs).
- `Promise.allSettled` — when partial success is the goal (health checks, fan-out to mirrors).
- `Promise.race` — timeout via `AbortSignal.timeout(ms)` (not a race: it kills the underlying
  op properly), `Promise.any` for first-success in retries.
- Bound concurrency with a worker-pool over promises:

```ts
async function pool<T, R>(
  items: T[],
  limit: number,
  fn: (t: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let i = 0;
  async function lane() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]!);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, lane),
  );
  return out;
}
```

- `await` in a loop serializes; fine when order/limits matter (e.g. WAL sqlite writes),
  wrong for independent I/O.
- `Bun.peek(promise)`: retrieve a promise's value if it already resolved without awaiting a
  full tick — micro-optimization for caches that store promises stored by another await.

## `Bun.serve` multi-core

- One process per core + `reusePort: true` (kernel load-balances TCP). No IPC serialization
  cost; each process has its own JIT. This beats `node:cluster` (single shared listener +
  IPC) for raw throughput.
- Keep per-process state meaningless or cheap; sticky needs come from a load balancer.
- For long connections with affinity (WebSockets), pin via an LB, not via reusePort.

## Timers, cancellation, backpressure

- Prefer `AbortController`/`AbortSignal.timeout()` over manual `Promise.race` timeouts:
  it cancels the _underlying_ I/O (fetch, streams), not just the wait.
- Streams enforce backpressure for you: `await controller.write(chunk)` (direct streams) or
  default `ReadableStream` pauses producers; `Response(generator)` Bun calls `return()` on
  disconnect. File/network sinks (`FileSink`, sockets) return/write promise when full — await it.
- `crypto.randomUUID()` vs `Bun.randomUUIDv7()`: v7 is monotonic and index-friendly in
  databases (Bun ≥ 1.0.x; verified) — use it for high-rate IDs, sort keys, partition keys.

## Sync traps in Bun

- `Bun.spawnSync`/`Bun.writeSync`-style sync APIs block the loop: CLI scripts only.
- `bun:sqlite` is sync by API but the driver is native and fast; for long transactions split
  them or move the DB to a worker (sqlite file locking also blocks other processes).
