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
- [x] running CLI being locked to engine version? use engine-range in `engines` field
