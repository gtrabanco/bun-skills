# Strings: parsing, building, encoding

## Building strings

Measured (Bun 1.5/JSC, 20k short pieces, mitata):

| method                              | relative (20k pieces) | when it wins                                                                                                                  |
| ----------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `let s = ""; s += piece`            | ~0.5x (fastest)       | default. JSC "ropes" make += a rope, not a copy                                                                               |
| `pieces.join("")`                   | ~1x                   | wins when pieces already live in an array (DB rows), or when you build megabyte strings repeatedly (`+=` degrades into trees) |
| template literal per item           | ~0.5–1x               | interpolation with few holes is another rope                                                                                  |
| `string[]` buffer flushed per chunk | —                     | combine with FileSink/ArrayBufferSink for streams (see binary)                                                                |

Long-running accumulation (gigantic log lines, codegen): keep `+=` **per chunk**, but write
chunks to a sink/array so no single JS string ever exceeds a few MB; beyond that, JSC string
flattening starts to dominate.

Escape valves in Bun:

- HTML text: `Bun.escapeHTML(s)` — native, faster than a JS escape.
- ANSI-stripped width/logic: `Bun.stringWidth`, `Bun.stripANSI`, `Bun.sliceAnsi`, `Bun.wrapAnsi`.
- A diff/checker style ops: `Bun.diff.chars/words/lines` (plus `createPatch/parsePatch/
applyPatch/hunks/arrays` since 1.5 — jsdiff-shaped results, faster than the npm `diff`
  package by one to three orders of magnitude).

## Parsing

- `JSON.parse` in Bun is SIMD-accelerated (simdutf); it is _fast_. Don't hand-parse JSON.
  But `JSON.parse` returns generic objects: if you later read the same fields hot, rebuild
  with your own constructor (stable hidden classes) — see AOT/types note.
  -psilon For `String.split`-heavy parsing, consider one-pass `indexOf` slicing on large
  documents; `split(/\s+/)` with a regex allocates a result array and regex state.
- Regex paths got targeted fast paths in 1.5: `text.match(/\n/g)` scans ~7x faster,
  `replace(/^\s+|\s+$/g, "")`-style trimming ~3x, `test()` on patterns longer than the input
  ~3x (skips futile starts). Prefer literal regexes (created once at parse time).
  Constructing `new RegExp` inside a hot function recompiles; cache it. Use the `y` (sticky)
  flag for tokenizers, `d` flag for match indices, `v` flag for unicode sets.
  `RegExp.escape()` (ES2026, in Bun ≥ 1.2.22 for types; runtime verified) to build a literal
  match from user input.
- For line-oriented scanning of a large file, prefer streaming line-by-line over
  `text().split("\n")` (one giant string + one giant array): use
  `Bun.file(path).stream()` + a chunk splitter, or `Bun.$`/`Bun.spawn` piped tools.
  (If you do split on 50 KB-sized texts, note 1.5 sped up `split(/\r?\n/)` ~1.3x — still
  allocation-bound, streaming wins at file scale.)

```ts
// Large-file line scanning, chunked (one pass, no giant arrays)
const file = Bun.file("access.log");
const decoder = new TextDecoder(); // reuse
let buf = "";
for await (const chunk of file.stream()) {
  buf += chunk; // chunk is Uint8Array here; decoder decodes if needed
  let nl;
  while ((nl = buf.indexOf("\n")) >= 0) {
    handle(buf.slice(0, nl));
    buf = buf.slice(nl + 1);
  }
}
if (buf) handle(buf);
```

## Encodings: UTF-8 ↔ bytes

| job                | use                                                                     | note                                                                       |
| ------------------ | ----------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| string ↔ bytes     | `TextEncoder` / `TextDecoder` (reuse instances globally)                | one module-scope instance; construction is not free                        |
| bytes → hex        | `Uint8Array.prototype.toHex()` (ES2026, Bun ≥ 1.2 era)                  | ~3x faster than `Buffer.toString("hex")` at 4KB, and allocates a JS string |
| bytes → base64     | `Uint8Array.prototype.toBase64()`                                       | same win class vs Buffer/btoa                                              |
| hex/base64 → bytes | `Uint8Array.fromBase64(s)`, `Uint8Array.fromHex(s)` (ES2026/now-native) | no manual loops                                                            |
| latin1 legacy      | `TextDecoder("latin1")`                                                 | not `btoa` (btoa is a legacy web API, throws on non-latin1)                |

Avoid `Buffer` for _new_ code on Bun unless you need Node parity: plain `Uint8Array` +
`toHex/toBase64` now covers the old Buffer one-liners with JSC-native speed.

## Small-string hygiene (server hot paths)

- Header/log building: one template literal per line is fine; don't chain `concat`.
- Keep keys as `Symbol`-stable when used as object keys in code (TS enum members, module
  constants). Dynamic keys in hot paths → Map.
- `String.raw` for regex/template construction (avoids double-escaping).
- `s.trim()` allocates; `s.startsWith(x)`/`endsWith` avoid substring allocations, prefer over
  `s.slice(0, n) === x`.
- In `Bun.serve` hot handlers, prefer `new Response(bytes)` (typed array) over string when the
  body is already bytes — skips a JS string allocation and UTF-8 encode.
