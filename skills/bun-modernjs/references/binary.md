# Binary: Uint8Array base64/hex, float16, transferable buffers

## Base64 / hex on typed arrays (ES2026; Bun ≥ 1.2 for most — probe)

| job                 | modern                                                          | legacy it replaces                                            |
| ------------------- | --------------------------------------------------------------- | ------------------------------------------------------------- |
| bytes → base64      | `u8.toBase64({ alphabet?: "base64"                              | "base64url", omitPadding?: boolean })`                        | `Buffer.toString("base64")`, `btoa(String.fromCharCode(...))` |
| base64 → bytes      | `Uint8Array.fromBase64(s, { alphabet?, lastChunkHandling? })`   | `atob` + manual loop                                          |
| bytes → hex         | `u8.toHex()`                                                    | `Buffer.toString("hex")` (measured ~3x faster at 4 KB on Bun) |
| hex → bytes         | `Uint8Array.fromHex(s)`                                         | manual parse / `Buffer.from(s, "hex")`                        |
| write into existing | `u8.setFromBase64(s)`, `u8.setFromHex(s)` → `{ read, written }` | zero-alloc into existing buffer                               |

## Float16 (ES2025)

```ts
const hp = new Float16Array(n); // GPU-friendly half precision
Math.f16round(x);
DataView.prototype.getFloat16 / setFloat16;
```

## Ownership transfer

```ts
const owned = ab.transfer(); // ArrayBuffer: transfers, originals detach
const fixed = ab.transfer(newByteLen); // resize while transferring
// after transfer, the source throws on access (detached) — do not alias
```

Use in worker handoffs and `Response` building: transfer instead of copy.

## Resizable/growable ArrayBuffers (ES2024)

```ts
const ab = new ArrayBuffer(1024, { maxByteLength: 65536 }); // resizable
ab.resize(4096); // in place; views see updates
const mem = new WebAssembly.Memory({ initial: 1, maximum: 8 }); // grows; `mem.buffer` detaches on grow
```

Views on resizable ABs must be created with `arrayLike.resizable` awareness; index reads after
resize are the standard latent bug — re-create views after resize.

## Copy vs view (the #1 binary bug)

```ts
const view = new Uint8Array(wholeBuf, offset, len); // O(1), shares memory
const copy = wholeBuf.slice(offset, offset + len); // O(n), independent
```

Pass views through `Bun.serve`/`postMessage` (transfer) and reuse `.subarray(...)`; `slice`
only at boundaries (parse caches, ctx snapshots).

## sync compress helpers (Bun)

```ts
Bun.gzipSync(bytes);
Bun.gunzipSync(bytes);
Bun.zstdCompressSync(bytes);
Bun.zstdDecompressSync(bytes); // zstd since ≥ 1.1.x
Bun.deflateSync / Bun.inflateSync; // raw/zlib variants
// async variants exist (Bun.gzip, Bun.zstdCompress, ...) — use for > few MB
```

## Checksums / keys (Bun)

```ts
Bun.hash(bytes); // wyhash 64-bit bigint — cache-key material
Bun.hash.crc32(bytes); // transports, file formats
new Bun.CryptoHasher("blake2b256").update(bytes).digest(); // crypto-grade
```

Notes:

- Buffer still works everywhere in Bun (Node parity). For **new** code prefer `Uint8Array` +
  the ES2026 helpers; keep `Buffer` at Node interop edges (React server components, libs).
- `Blob`/`Response`/`BunFile` all expose `.bytes()` → use it before `arrayBuffer()` when you
  index or hash.
