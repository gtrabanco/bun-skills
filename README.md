# bun-skills

Agent skills for the [Bun](https://bun.com) runtime — measured performance idioms, modern
JavaScript/TypeScript usage, and a discovery-first CLI guide. Written for agents (Claude
Code, Codex, Cursor, Pi, opencode, ...) with **progressive loading**: the agent reads a
small `SKILL.md` and only opens the `references/*.md` it needs.

Verified against Bun **1.5** (JavaScriptCore) and the Bun docs at bun.com. Every
performance claim in these skills either cites a bench you can run, or names itself as
directional. The catalog's own anti-assumption policy is baked in: agents probe the
runtime (`bun -e`), check `bun <cmd> --help`, and fetch docs as markdown
(`https://bun.com/docs/<slug>.md`) instead of trusting memory.

## Skills

| Skill                                              | What it does                                                                                                                                                                                                                                 |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`bun-algorithms`](skills/bun-algorithms/SKILL.md) | Performance-focused algorithm & data-structure patterns under Bun/JavaScriptCore: collections, loops, strings, hashing/binary, IO & JSON, memory & GC, concurrency, startup and how to benchmark (mitata, `Bun.nanoseconds`).                |
| [`bun-modernjs`](skills/bun-modernjs/SKILL.md)     | Modern JS/TS catalog with per-feature minimum versions for Bun + Node: ES2023–2027 features, async/resources, iterators, Temporal, modules, TS 6/7 — plus a probe script to verify against the installed runtime before relying on anything. |
| [`bun-cli`](skills/bun-cli/SKILL.md)               | Driving the Bun CLI correctly from an agent: discovery-first workflow (`--help`, docs-as-markdown), scripts, package management, build/compile, test runner, formatting/lint/type-check, env vars, and upgrading (canary/stable channels).   |

Each skill is a small `SKILL.md` (progressive loading) with self-contained `references/*.md` loaded on demand, so the agent only pays context for what it needs.

# bun-skills

Agent skills for the [Bun](https://bun.com) runtime — measured performance idioms, modern
JavaScript/TypeScript usage, and a discovery-first CLI guide. Written for agents (Claude
Code, Codex, Cursor, Pi, opencode, ...) with **progressive loading**: the agent reads a
small `SKILL.md` and only opens the `references/*.md` it needs.

Verified against Bun **1.5** (JavaScriptCore) and the Bun docs at bun.com. Every
performance claim in these skills either cites a bench you can run, or names itself as
directional. The catalog's own anti-assumption policy is baked in: agents probe the
runtime (`bun -e`), check `bun <cmd> --help`, and fetch docs as markdown
(`https://bun.com/docs/<slug>.md`) instead of trusting memory.

## Skills

| Skill                                              | What it does                                                                                                                                                                                                                                 |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`bun-algorithms`](skills/bun-algorithms/SKILL.md) | Performance-focused algorithm & data-structure patterns under Bun/JavaScriptCore: collections, loops, strings, hashing/binary, IO & JSON, memory & GC, concurrency, startup and how to benchmark (mitata, `Bun.nanoseconds`).                |
| [`bun-modernjs`](skills/bun-modernjs/SKILL.md)     | Modern JS/TS catalog with per-feature minimum versions for Bun + Node: ES2023–2027 features, async/resources, iterators, Temporal, modules, TS 6/7 — plus a probe script to verify against the installed runtime before relying on anything. |
| [`bun-cli`](skills/bun-cli/SKILL.md)               | Driving the Bun CLI correctly from an agent: discovery-first workflow (`--help`, docs-as-markdown), scripts, package management, build/compile, test runner, formatting/lint/type-check, env vars, and upgrading (canary/stable channels).   |

Each skill is a small `SKILL.md` (progressive loading) with self-contained `references/*.md` loaded on demand, so the agent only pays context for what it needs.

## Installation

### Using the [skills CLI](https://skills.sh) (Recommended)

With the CLI (auto-detects your agent):

```bash
bunx -y skills add gtrabanco/bun-skills --skill bun-algorithms
bunx -y skills add gtrabanco/bun-skills --skill bun-modernjs
bunx -y skills add gtrabanco/bun-skills --skill bun-cli
# or everything at once:
bunx -y skills add gtrabanco/bun-skills --all
```

### Manual Installation (Claude Code layout)

```bash
git clone --depth 1 https://github.com/gtrabanco/bun-skills.git
cp -r bun-skills/skills/<skill> ~/.claude/skills/<skill>     # personal
# or: .claude/skills/<skill> inside the target repo           # project
```

## Development

### Repository Layout

```
skills/
  <skill>/
    SKILL.md          # frontmatter (name + trigger description) + short map — the only file loaded eagerly
    references/*.md   # self-contained topic files, loaded on demand
scripts/              # smoke + content tests (bun test)
docs/features/        # decision ledger (agentic-workflow compatible)
```

### Running Tests & Checks

```bash
bun install         # @types/bun
bun check           # type check
bun test            # content tests: frontmatter, links, progressive loading rules
bun fmt --check     # formatting gate
bun lint            # lint gate
```

## Maintenance & Reliability

### Drift Management

The skills claim facts about moving targets (Bun releases, docs, TC39, Node). Drift
velocity measured while writing them:

| signal                                | observed cadence                                          | how the single drift PR handles it                                                                 |
| ------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Bun **patch** release (1.4.x → 1.4.x) | every 2–5 weeks                                           | each weekly run walks the chain patch by patch; findings accumulate in the same PR                 |
| Bun **minor/major** (1.4 → 1.5)       | every 2–5 months                                          | the same PR **escalates** when the chain crosses the minor (re-bench, matrix diff, flag re-verify) |
| Bun docs edits on `main`              | bursts with each minor; a new built-in command ~2–4×/year | doc-anchor probe every run                                                                         |
| **Node** major (compat columns)       | every April & October                                     | quarterly sweep                                                                                    |
| **ES edition** (TC39 stage-4 batch)   | every June                                                | quarterly sweep (+ info item per stage-4 proposal)                                                 |
| `oven-sh/bun` repo agents docs        | with each minor                                           | with the escalated PR                                                                              |

`.github/workflows/drift.yml` runs **weekly (Mondays 04:30 UTC)** plus manual dispatch —
one privileged workflow handles both rhythms: Bun goes patch a patch (2–5 weeks), and the
same PR walks that chain every run, escalating automatically when the chain reaches the
next minor/major:

1. `bun run scripts/drift.ts` probes five signals: latest Bun stable vs the reviewed tag
   (`scripts/drift.ts` header), required doc anchors on bun.com `.md` pages, live CLI flag
   tables, the modern-JS feature matrix versus the installed binary, and new TC39 stage-4 items.
2. When review-items > 0 it opens/updates a PR (`drift/review-<date>`) whose body is the
   checklist per skill (`reports/drift/pr-body.md`), with the full report attached as an artifact.
3. When clean, it just uploads the report — no PR noise.
4. A clean gate always runs on the tree (`bun run guard`) so the PR never carries broken skills.

Manual run: `Actions → Skill drift review → Run workflow`, or locally
`bun run drift && bun run drift:pr` and read `reports/drift/drift-report.md`.

The PR deliberately contains **only the report** (what to review), never auto-edited skill
content: changing skill claims requires the re-measure step in the checklist so claims keep
their bench receipts.

### Versioning the "verified against" header

Each skill's sources of truth at time of writing: Bun 1.5.0 release + docs (2026-12),
Node 22/24/26 releases, TC39 finished-proposals (ES2026 published, ES2027 in stage 4).
When Bun's behavior shifts, update the availability matrix and re-run the probe recipe in
`bun-modernjs` — its output is the thing to paste next to any claim you adjust.

## Made with NaN

#### <img src="docs/assets/nan-cloud.svg" alt="NaN Cloud logo" width="20" height="19"> Running on [NaN.builders](https://cloud.nan.builders/r/7GK06FX8)

These skills were developed and benchmarked running on [NaN Cloud](https://cloud.nan.builders/r/7GK06FX8) — open-weight frontier models (GLM, Qwen, DeepSeek, ...) with per-request thinking toggle and effort control. Sign up via [this referral link](https://cloud.nan.builders/r/7GK06FX8).

## License

MIT. Bun's own docs/text referenced under their license; skills contain only original
prose and code snippets.
