# TypeScript 6/7 setup for Bun

## The tsconfig that `bun init` writes (recommended base)

```json
{
  "compilerOptions": {
    "lib": ["ESNext"],
    "target": "ESNext",
    "module": "Preserve",
    "moduleDetection": "force",
    "jsx": "react-jsx",
    "allowJs": true,
    "types": ["bun"],

    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "noEmit": true,

    "strict": true,
    "skipLibCheck": true,
    "noFallthroughCasesInSwitch": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,

    "noUnusedLocals": false,
    "noUnusedParameters": false,
    "noPropertyAccessFromIndexSignature": false
  }
}
```

Key points:

- **`"types": ["bun"]`** is required from TS 6.0 — `@types/*` no longer auto-included
  (the `Cannot find name 'Bun'` / `'process'` / `'describe'` error class).
- `"moduleResolution": "bundler"` for bundler-run code, `"nodenext"` for Node-run files.
- `verbatimModuleSyntax` keeps `import type` vs `import` explicit → type-only imports are
  elided at Bun's type-stripping layer (they must not stay in output).
- Removed in TS 6/7 (Bun enforces): `baseUrl`, `esModuleInterop: false`, `alwaysStrict: false`,
  `downlevelIteration`, `outFile`, `module: "amd|umd|system"`, `"target": "es5"`.
  `bun check` reports option errors and stops.

## Type checking: `bun check` (Bun ≥ 1.5)

```bash
bun check                       # whole project, all cores, tsc 7.1-parity errors
bun check src/a.ts              # file + imports
bun check -p packages/server    # workspace
bun check -b                    # follow project references (tsc -b parity)
bun check --incremental         # cache via tsconfig.bun-check.tsbuildinfo
bun check -i                    # incremental + affected-files-only recheck (1.5: first run 287 ms, no-change 9 ms on Playwright-scale trees)
bun check --no-follow-imports src/api.ts  # whole project loaded, errors only in named files (migrations, pre-commit)
bun check --aot --explain src/cli.ts   # also list what `bun compile` would deopt (worst first)
bun --check src/index.ts        # check then run; nothing runs if errors
bun test --check                # check tests and their imports before running
bun build --check src/a.ts --outdir dist
```

- Prettier-styled per-error output; in CI it emits exactly one line per error + GitHub
  workflow annotations; exit 1 on any error; **empty runs fail** (nothing to check = config
  problem). `--threads=N` on shared runners.
- 1.5 follows TypeScript **7.1** (target default `es2026`): new errors can appear on code that
  passed 7.0. With tsconfig `incremental`/`composite`, it writes a
  `tsconfig.bun-check.tsbuildinfo` — gitignore it, and pass `--force` when checking untrusted
  code (Bun trusts the cache). `--incremental` (or `-i`) is the CI-friendly reuse lever.
- Keep `tsc` only to emit `.d.ts` — or drop it: `bun build --dts` (and `--library`, which also
  writes a publish-ready `package.json`) generate declarations from the bundler since 1.5.

## TypeScript 7.1 (stable 7.1.2, Dec 2026) — Bun compatibility and novelties

- **Bun is TS 7.1-compatible**: `bun check` follows TS 7.1 and
  `bun -p process.versions.typescript` reports the exact matched version (`7.1.2` on Bun 1.5).
  Pin the editor to the same checker so errors agree:
  `bun add -d typescript@$(bun -p process.versions.typescript)`.
- Ambient module declarations can key on the import attribute instead of the extension — one
  declaration covers every text import, and an attribute-less import fails `bun check` with
  TS2307 (probed on 7.1.2), exactly the discipline Bun's loaders already require at runtime:

  ```ts
  declare module "*" with { type: "text" } {
    const content: string;
    export default content;
  }
  // import readme from "./README.md" with { type: "text" }  ✓
  // import readme from "./README.md"                        ✗ Cannot find module
  ```

  `type: "bytes"`/`"css"` follow the same shape; match them to the bundled loader table
  (see [modules.md](modules.md)). Do not ship these declarations in published packages.

- `--target`/`--lib es2026` are stable: `Iterator.concat`, `Map.prototype.getOrInsert`,
  `Math.sumPrecise`, `Error.isError` and `Array.fromAsync` moved out of `esnext`.
- Stricter distributive conditional types can produce new errors on code that passed 7.0;
  expect a small fix-up pass on generic-heavy code (tuple brackets `[A] extends [B]` opt out
  only when you do not need distribution).
- 7.x dropped the classic `ts` compiler object (`transpileModule` and friends) — one more
  reason the bundler owns emit (`bun build --dts`); anything embedding the old compiler API
  stays on TS 6, while `bun check` needs no `typescript` install at all.

## Type stripping rules (what Bun runs)

- Type-only `.ts` runs directly. **Not supported** by stripping (they need a real build):
  `enum`, `namespace` (value ones), parameter properties (`constructor(private x: number)`),
  `declare`-module augmentations without import.
  Replace: `enum Color { R }` → `const Color = { R: 0 } as const` (or `type`/`satisfies`);
  namespaces → modules; param props → explicit fields.
- `satisfies` over `as` when possible — same narrowing, no lying.
- `import type`/`export type` — always, with `verbatimModuleSyntax`.
- Fields with initializers construct at runtime; `declare` fields are metadata only.

```ts
class Vec {
  x = 0;
  y = 0;
} // initializer runs
class Vec2 {
  declare x: number;
  declare y: number;
}
```

## AOT/compile-relevant types ([bun-algorithms/startup.md](node_modules-ish))

For `bun compile --aot`, types become machine-code promises:

```ts
import type { int32 } from "bun"; // 4-byte int fields; arithmetic gets `(x + y) | 0`

class Cursor {
  line: int32 = 0;
  column: int32 = 0;
}

// JSON.parse returns `any`: rebuild for stable layout:
const { id, name } = JSON.parse(raw) as { id: string; name: string };
const user: User = { id, name }; // now it's a real, laid-out object
// cast alone would keep the string at runtime ("as number" is a lie):
const page = Number(query.page); // convert, don't cast
```

`bun check --aot --explain src/cli.ts` lists slow paths so you can fix types before building.

## Editor/type drift checklist

- [x] `bun add -d @types/bun` (dev dep, not types-published)
- [x] tsconfig lists `"types": ["bun"]` (+ others used: react, node for dual-target)
- [x] editor agrees with `bun check`? `typescript` pinned to `process.versions.typescript` (7.1)
- [x] running CLI being locked to engine version? use engine-range in `engines` field
