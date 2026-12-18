# decisions — init-skills

## path-protection-records@1

```
kind | paths | phase | date | authority | justification
justification | scripts/skills.test.ts | P1 | 2026-12-18 | execute-phase | Fix this repo's own skill-lint test: multiline YAML description regex mismatch. Test bug, no behavior change.
justification | scripts/drift.ts | P1 | 2026-12-18 | review | Bun 1.5.0 re-verification round: add doc anchors (lint.md, format.md, compiler/aot.md, compiler/size.md, runtime/diff.md, runtime/archive.md, test/mocks.md) and live flag claims (test --environment/--files-from, check --no-follow-imports, lint --type-aware, build --dts/--library, compile --trim/--aot-order) that the updated skills now cite. Data additions only; no logic change.
justification | scripts/drift.ts | P1 | 2026-12-18 | review | Add bun.com/docs/typescript-6.md guard: bun-modernjs/typescript.md cites that page for TS 6/7 setup ("types": ["@types/bun"], bun check), so the weekly watchdog should fail loudly when the anchor moves. Single anchor + needles; no logic change.
```
