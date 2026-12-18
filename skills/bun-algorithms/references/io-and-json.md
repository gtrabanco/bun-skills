# JSON, SQL, files, network: I/O throughput

Everything here measured/verified on Bun 1.5 (docs: runtime/sqlite, runtime/file-io,
runtime/networking/fetch, runtime/http/server).

## JSON

- `JSON.parse` is SIMD-accelerated in Bun (simdutf). Since 1.5, `JSON.stringify`/`parse` on
  arrays of same-shape objects share schema work across the list (~2.3x stringify, 1.4x parse
  on 2,000 objects) — API-shaped payloads are the fast path; don't wrap them in per-item
  classes. Large payloads parse fast — don't cache "parsed JSON" forever, but do cache when
  parse is pure and input is stable.
- For hot paths reading a few fields of a parsed object: reconstruct
  (`{ id: raw.id, name: raw.name }`) to get stable hidden classes (also required for good
  `bun compile` AOT code, see startup.md).
- `JSON.stringify` for big nested trees is fine; for a _streaming_ serializer, write chunks
  to a sink. `JSON.stringify(value, replacerArray)` with an explicit field list skips
  closure replacers.
- There is no benefit to `zod`/`valibot` in a 1M req/s path — parse-as-`unknown` + assert
  cheaply, or use a schema-compiler-only at build time.

## bun:sqlite

- Fastest JS SQLite driver. Default reuse pattern: `db.query(sql)` **caches** prepared
  statements (LRU, default 20) — call it in a hot loop freely; `db.prepare(sql)` when you
  want a fresh statement (one-off SQL, dynamic SQL).
- Always enable WAL: `db.run("PRAGMA journal_mode = WAL;")` + optionally
  `PRAGMA synchronous = NORMAL`.
- `.get()`/`.all()`/`.run()` with bound params; `stmt.values()` for raw rows.
- Transactions: wrap batches in `db.transaction(fn)` — N inserts inside one transaction are
  orders of magnitude faster than N transactions.

```ts
import { Database } from "bun:sqlite";
const db = new Database("app.db");
db.run("PRAGMA journal_mode = WAL;");
const insert = db.query("INSERT INTO kv (k, v) VALUES (?1, ?2)"); // cached
const put = db.transaction((rows: [string, string][]) => {
  for (const [k, v] of rows) insert.run(k, v);
});
put(batch); // one commit
```

- Class-style results (`as SomeClass`) skip constructor/field initialization for speed:
  it's `Object.create` + prototype, not `new`.
- `db.function(name, fn)` / `db.aggregate(name, opts)` (Bun ≥ 1.4.4) call JS from SQL:
  `db.function("add2", (a, b) => a + b)` then `SELECT add2(12, 4)`. Same signatures as
  better-sqlite3. `db.onInsert/onUpdate/onDelete` hooks fire per changed row — keep them
  cheap or move the work to a trigger-free batch loop.

## Bun's `Bun.SQL` / postgres

- Use `Bun.sql` template tag (Bun ≥ 1.1.x) for parameterized SQL; `Bun.sql.unsafe` only with
  trusted input. Connection pooling, prepared statements, `LISTEN/NOTIFY` built in; enable
  the runtime preconnection for servers (see runtime/sql docs).

## Files

| job                            | use                                                                                  | why                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| read whole file (≤ tens of MB) | `await Bun.file(p).text() / .json() / .bytes() / .arrayBuffer()`                     | buffered syscall read, zero extra machinery                               |
| streamed read                  | `for await (const chunk of Bun.file(p).stream())`                                    | native ReadableStream, backpressure handled                               |
| write one payload              | `await Bun.write(dest, data)`                                                        | picks syscall: copy_file_range/sendfile/splice/write                      |
| write a Response/stream        | `await Bun.write(dest, await fetch(url))`                                            | streams to disk since 1.5: 128 MiB download adds ~4 MB peak (was ~137 MB) |
| incremental write              | `const w = Bun.file(p).writer({ highWaterMark }); w.write(x); await w.end()`         | FileSink buffers in userspace                                             |
| copy                           | `await Bun.write(out, Bun.file(src))`                                                | clonefile/fcopyfile on macOS, copy_file_range on Linux                    |
| read-only big asset            | `Bun.mmap(p)`                                                                        | zero-copy on Linux                                                        |
| archive create/extract         | `new Bun.Archive(files, { format: "zip" })` / `.extract(dir)`                        | native, multithreaded; format auto-detected on read                       |
| directory scanning             | `readdir` from `node:fs/promises` (recursive: true) or `new Bun.Glob(...).scan(".")` | both native                                                               |

BunFile also supports `.exists()`, `.size`, `.type` lazily (no syscall until touched).

## HTTP / networking

- `fetch` pools keep-alive connections (per-origin; ~5 min idle, ≤ 64 per kind). Reuse one
  process-level fetch; for per-tenant TLS/proxy settings use `Bun.FetchSession` (its own
  TLS/proxy/keep-alive config and connection pool; also passable per-request as
  `fetch(url, { session })`).
- To dial a pre-checked address: `fetch(url, { tls: { serverName }, proxy: false, redirect: "manual" })`
  plus explicit `Host` header (see fetch docs — proxy+NO_PROXY evaluated against the URL).
- Server: `Bun.serve({ fetch, reusePort?, idleTimeout, development })`; ~2.5x Node's http on
  Linux in Bun's bench. For multi-core: several processes + `reusePort: true`
  (SO_REUSEPORT distributes in-kernel), NOT a JS cluster module (Node's cluster works but
  adds IPC overhead). Since 1.5, `Bun.serve()` runs in **production mode by default**
  (dev mode needs `--hot`/`--watch` or `development: true`), supports **HTTP/2**
  (`http2: true` + `tls`, same handler/port; no WebSocket/server-push/trailers over h2 yet),
  sends pipelined HTTP/1.1 batches in one `send()`, answers a missing `Bun.file()` with 404
  (was 500), and a hung top-level `await` exits the process with code 13.
- WebSockets: `Bun.serve({ websocket: { message, open, ... }, fetch: upgrade() })` —
  permissive permessage-deflate on client, pub/sub topics via `ws.subscribe(topic)`.
  Slow consumer? `ws.pause()` stops reading until `ws.resume()` — TCP backpressure reaches
  the peer (Bun ≥ 1.5 for server/client/ws); large-message receive throughput +~50%.

## Streaming responses (`Bun.serve`)

- Return a `Response` with a `direct` `ReadableStream` (`type: "direct"`) to write chunks
  without queue management: `pull(controller)`; `await controller.write(chunk)` handles
  backpressure (returns bytes-written or a promise when the client buffer is full; `0` means
  the peer is gone).
- Async generator bodies work (`new Response(asyncGen())`); on client disconnect Bun calls
  `return()` on the generator — use `req.signal` in inner waits for prompt cleanup.
- `SSE`/long-lived: `server.timeout(req, 0)` to exempt from `idleTimeout`.

## Anti-pattern table

| smell                                         | replace with                                                                               |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `fs.createReadStream` + concat for whole-file | `Bun.file().bytes()` (≈4.5x on 4 MB)                                                       |
| `fs.appendFile` in a loop                     | `FileSink`/`Bun.write`                                                                     |
| one transaction per row                       | batch inside `db.transaction`                                                              |
| `fetch` inside a loop with no keepalive       | default pooled `fetch` (don't set `Connection: close`)                                     |
| polling for file changes                      | `Bun.serve({ development: true })`/`bun --watch` uses kqueue/inotify; app-side: `fs.watch` |
| per-request `new TextEncoder/Decoder`         | module constants                                                                           |
