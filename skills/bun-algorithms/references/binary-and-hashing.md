# Binary data, hashing, compression: the Bun-native way

All APIs below verified against Bun 1.5 (repo docs: runtime/binary-data, runtime/hashing,
runtime/file-io, runtime/streams).

## Core rule

If a Web/Native API exists for the job, use it. A hand-rolled JS loop over 1M bytes loses to
the native one by 10–100x. Then: minimize _copies_ and _allocations_.

## Uint8Array over Buffer

- `Uint8Array` (and its siblings) are the JS-standard view. Use for new code.
- `Buffer.isBuffer` checks keep Node interop; `Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength)`
  creates a zero-copy _view_, `Buffer.from(u8)` _copies_.
- `.subarray()` is a view (no copy), `.slice()` copies (both exist on Uint8Array since ES2015+
  for typed arrays; `slice` on typed arrays copies into a _new_ buffer).

## Efficient assembly: sinks

```ts
// ArrayBufferSink: fast incremental builder for unknown-size binary buffers
const sink = new Bun.ArrayBufferSink();
sink.start({ asUint8Array: true, highWaterMark: 1024 * 1024 }); // unused space hint
sink.write("h"); // strings are UTF-8 encoded as they are written
sink.write(new Uint8Array([101, 108]));
sink.write(otherUint8.buffer);
sink.end(); // => Uint8Array with ALL data
// stream mode: sink.start({ stream: true }) + periodic sink.flush() → chunks
```

- For file output with many small writes use `Bun.file(path).writer({ highWaterMark: n })`
  (a `FileSink`): buffers in memory, auto-flushes at the high-water mark, `.end()` to close.
- `Bun.write(path, data)` is a one-shot syscall-picked write (`copy_file_range`/`sendfile`
  on Linux when copying file→file) — never `fs.appendFile` in a loop where one
  `Bun.write` would do.
- `Bun.concatArrayBuffers([b1, b2, b3], maxLength?)` for the occasional concat.
- `Bun.mmap(path)` returns a `Uint8Array` mapped to the file — zero-copy reads on Linux
  (`sync?: boolean` MAP_SYNC, `shared?: boolean`). Great for read-only large assets/indexes.

## Hashing

| need                                                   | API                                                                                                                                     |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| non-crypto hash (cache keys, dedup, shards, checksums) | `Bun.hash(data)` wyhash 64-bit; `Bun.hash.xxHash64`, `xxHash32`, `xxHash3`, `cityHash64/32`, `murmur*`, `crc32`, `adler32`, `rapidhash` |
| crypto digest                                          | `Bun.CryptoHasher("sha256"                                                                                                              | "blake2b256" | ...)` |
| file hash                                              | `Bun.CryptoHasher` + stream chunks; or `Bun.sha(data)` for a one-shot SHA-256                                                           |
| HMAC                                                   | `new Bun.CryptoHasher("sha256", key)`                                                                                                   |
| password                                               | `await Bun.password.hash(pw, { algorithm: "argon2id" })` / `.verify` — async versions off the main thread                               |

Zero-allocation digest (hot path):

```ts
const scratch = new Uint8Array(32); // module scope, reused
const h = new Bun.CryptoHasher("sha256"); // per input, cheap
h.update(bytes);
h.digest(scratch); // writes into scratch, no allocation
```

Notes:

- `Bun.hash` accepts string | TypedArray | ArrayBuffer | SharedArrayBuffer. It never
  allocates a digest object (returns a 64-bit `bigint` or 32-bit `number`) — cheapest possible.
- Don't use wyhash/xxhash where collisions matter for security; that's `CryptoHasher`.

## Compression

Bun 1.5 replaced the C codecs with Rust ones: gzip compresses ~5.7x faster, Brotli up to 30x
(quality 11: 0.49 → 14.7 MB/s upstream; measured here 128 KB q11 at ~0.24 ms), zstd ~2.3x.
Same output size class, different bytes — hashes of compressed output change.

- Sync one-shot: `Bun.gzipSync`, `Bun.gunzipSync`, `Bun.deflateSync`, `Bun.inflateSync`,
  `Bun.zstdCompressSync`, `Bun.zstdDecompressSync` (zstd on Bun ≥ 1.1.x era; verified).
- Async versions (`Bun.gzip`, `Bun.zstdCompress`, ...) exist and should be preferred for
  large payloads to not block the event loop — though after the 1.5 codec rewrite the sync
  forms are so cheap that small payloads (≤ a few hundred KB) often cost less than the
  thread hop; measure if you compress on a per-request path.
- `CompressionStream("gzip" | "deflate" | "deflate-raw" | "brotli" | "zstd")` for streaming;
  Bun ≥ 1.5 accepts a `level` option.
- Level tuning: `Bun.gzipSync(data, { level: 6 })` (default is fine; measure before cranking).
- `Bun.gunzipSync` decompresses all of a concatenated gzip file (multi-member inputs) since 1.5.
- Archives: `Bun.Archive` (tar and, since 1.5, zip — create/extract, auto-detected when
  reading) replaces shell `tar`/`zip` calls in scripts; see runtime/archive docs.

## Typed arrays and views

- Constructing: `new Uint8Array(n)` zero-fills (fast, calloc-backed); when you will overwrite
  every byte, it's still the right call (`Bun.allocUnsafe(n)` gives uninitialized memory and
  is marginally faster — only when you truly write all bytes first).
- `bytes()` on `BunFile`/`Response`/`Blob` returns a `Uint8Array` — prefer over
  `arrayBuffer()` when you only index (avoids `.buffer` ceremony).
- `ArrayBuffer.prototype.transfer()` (ES2024) moves ownership without copying; use it for
  handing a big buffer to another worker/`Response` while keeping the same memory.
- `SharedArrayBuffer` + `Atomics` for cross-worker shared state; `Atomics.waitAsync` (ES2024)
  and `Atomics.pause` (ES2027-era, available in recent Bun) for spin/light paths.
- `structuredClone` is native and much faster since 1.5 (18x on nested objects upstream;
  the C++ WebKit port went to Rust) — plain-data deep copies no longer need an `if` guard
  against cost; message-passing clones got ~5x too.

## Routes to avoid

- Loops that build `number[]` from bytes just to sum → use a typed array + indexed loop
  (see loops reference) — or `Bun.hash` if the job is actually hashing.
- Repeated `Buffer.concat` in a loop → sink.
- Base64 loops written by hand → `toBase64`/`fromBase64`.
- `arrayBuffer().then(...)` chains → `await file.bytes()` + direct indexing.
