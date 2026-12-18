# JSON, SQL, files, network: I/O throughput

Everything here measured/verified on Bun 1.5 (docs: runtime/sqlite, runtime/file-io,
runtime/networking/fetch, runtime/http/server).

## JSON

- `JSON.parse` is SIMD-accelerated in Bun (simdutf). Large payloads parse fast — don't cache
  "parsed JSON" forever, but do cache when parse is pure and input is stable.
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

## Bun's `Bun.SQL` / postgres

- Use `Bun.sql` template tag (Bun ≥ 1.1.x) for parameterized SQL; `Bun.sql.unsafe` only with
  trusted input. Connection pooling, prepared statements, `LISTEN/NOTIFY` built in; enable
  the runtime preconnection for servers (see runtime/sql docs).

## Files

| job                            | use                                                                                  | why                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| read whole file (≤ tens of MB) | `await Bun.file(p).text() / .json() / .bytes() / .arrayBuffer()`                     | buffered syscall read, zero extra machinery            |
| streamed read                  | `for await (const chunk of Bun.file(p).stream())`                                    | native ReadableStream, backpressure handled            |
| write one payload              | `await Bun.write(dest, data)`                                                        | picks syscall: copy_file_range/sendfile/splice/write   |
| incremental write              | `const w = Bun.file(p).writer({ highWaterMark }); w.write(x); await w.end()`         | FileSink buffers in userspace                          |
| copy                           | `await Bun.write(out, Bun.file(src))`                                                | clonefile/fcopyfile on macOS, copy_file_range on Linux |
| read-only big asset            | `Bun.mmap(p)`                                                                        | zero-copy on Linux                                     |
| directory scanning             | `readdir` from `node:fs/promises` (recursive: true) or `new Bun.Glob(...).scan(".")` | both native                                            |

BunFile also supports `.exists()`, `.size`, `.type` lazily (no syscall until touched).

## HTTP / networking

- `fetch` pools keep-alive connections (per-origin; ~5 min idle, ≤ 64 per kind). Reuse one
  process-level fetch; for per-tenant TLS/proxy settings use `Bun.FetchSession`.
- To dial a pre-checked address: `fetch(url, { tls: { serverName }, proxy: false, redirect: "manual" })`
  plus explicit `Host` header (see fetch docs — proxy+NO_PROXY evaluated against the URL).
- Server: `Bun.serve({ fetch, reusePort?, idleTimeout, development })`; ~2.5x Node's http on
  Linux in Bun's bench. For multi-core: several processes + `reusePort: true`
  (SO_REUSEPORT distributes in-kernel), NOT a JS cluster module (Node's cluster works but
  adds IPC overhead).
- WebSockets: `Bun.serve({ websocket: { message, open, ... }, fetch: upgrade() })` —
  permissive permessage-deflate on client, pub/sub topics via `ws.subscribe(topic)`.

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
