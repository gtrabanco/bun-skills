# Modules: import attributes, defer, source phase, data imports

- `import source` needs tsconfig `module` ≥ `esnext`/`preserve` to type-check under tsc 7.1.

## Import attributes (ES2025; Bun loaders)

Type each loader with an attribute-keyed ambient declaration (`declare module "*" with
`{ type: "text" }`) instead of one wildcard per extension — see
[typescript.md](typescript.md). Bun still requires the matching attribute at runtime:

```ts
import cfg from "./config.json" with { type: "json" };
import data from "./box.toml" with { type: "toml" };
import conf from "./a.yaml" with { type: "yaml" }; // Bun ≥ 1.3
import cfg5 from "./b.json5" with { type: "json5" };
import feed from "./rss.xml" with { type: "xml" }; // Bun ≥ 1.4
import readme from "./README.md" with { type: "md" };
import textNote from "./notes.txt" with { type: "text" };
import htmlDoc from "./tpl.html" with { type: "html" }; // string or bundled HTML
import db from "./seed.db" with { type: "sqlite" }; // bun:sqlite Database
import logo from "./logo.png"; // type: "file" → path or Blob per loader table
```

Node parity: `with { type: "json" }` only (Bun's extra types are loader extensions — keep
them behind `bun` runtime if you dual-target).

## Deferred modules (`import defer`) — Bun ≥ 1.4-era, stage 3

```ts
import defer * as heavy from "./heavy.ts"; // module + imports LOAD but don't RUN
// ... first access runs them:
heavy.HelperClass;
// dynamic:
const ns = await import.defer("./heavy.ts");
```

Use: multi-CLI single entrypoints, side-effectful modules you might never touch on a code
path (reporters, analytics, telemetry). Note: `bun build` refuses to bundle `import.defer()`
targets (must be external/copy) — for static `import defer *` it bundles and warns.

## `import.meta.glob` (Vite-shaped; Bun ≥ 1.5)

```ts
const pages = import.meta.glob("./pages/*.ts"); // { path: () => import(...) }
const eager = import.meta.glob("./pages/*.ts", {
  eager: true,
  import: "title",
});
```

Available in `bun run`, `bun test`, `bun build` and the dev server; Vite's query suffixes
(`?inline`, `?url`, `?worker`, CSS-module class names) work at runtime too.

## Source phase imports (`import source`) — wasm

```ts
import source wasmModule from "./add.wasm"; // compiled WebAssembly.Module, not instance
const { exports } = await WebAssembly.instantiate(wasmModule);
```

- Since Bun 1.5 this works in `bun run`, `bun build`, `bun compile` and the dev server
  (and `import.source()` dynamically); browser bundles fetch+compile for you.
- Node parity partial. TS 7.1 parses `import source` (TS 6 did not) — it needs
  `--module esnext|nodenext|preserve` plus the `esnext` lib; `bun check` (TS 7.1 parity)
  accepts it.

## CommonJS/ESM interop on Bun

- Bun runs both; ESM is the default for new code.
- Use `module.require` in ESM only for dynamic CJS; prefer `import` and let Bun resolve.
- import attributes also gate JSON in Node; without `with`, Node throws — always attach it.

## Entry vs library files

| file kind       | Bun loader       | when                                       |
| --------------- | ---------------- | ------------------------------------------ |
| `*.ts`          | ts (strip types) | default                                    |
| `*.tsx / *.jsx` | jsx              | components; `jsx: "react-jsx"` in tsconfig |
| `*.mjs/*.cjs`   | esm/cjs explicit | dual-target libs                           |
| `*.wasm`        | wasm             | `import source` or instantiate from bytes  |
| `*.node`        | napi             | native addons                              |
| `*.sql`? (none) | —                | use `Bun.file().text()`                    |

## package.json `exports` map (both runtimes)

```json
{
  "name": "pkg",
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js",
      "require": "./dist/index.cjs"
    },
    "./internal": "./src/internal.ts",
    "./package.json": "./package.json"
  }
}
```

- Bun resolves `exports` first, then `main`; `-- conditions`: `"bun"` condition wins before
  `"node"`; use it to give Bun a faster variant.
- `paths`/`baseUrl` no longer needed (tsconfig paths work without baseUrl in TS 6/7).
