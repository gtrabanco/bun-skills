# Contributing

Issues and PRs are welcome — from humans and from AI agents alike. AI-assisted contributions
are explicitly allowed and appreciated; what we ask for is honest labeling, because the
repo's value is verifiable claims and the review effort depends on who wrote what.

## Provenance signatures (enforced)

Every PR or issue written with AI assistance must carry exactly one provenance line, chosen
by **who issued the order**:

| Who decided the work should happen                                                 | Signature to add                                 |
| ---------------------------------------------------------------------------------- | ------------------------------------------------ |
| The agent itself (it found the gap, ran the drift check, opened the PR unprompted) | `AI Generated message with "autonomous agent"`   |
| A human (asked the agent to write the PR/issue/comment, in full or in part)        | `AI Generated message with "human instructions"` |

- Place the line at the bottom of the PR/issue body (or each comment), on its own line.
- An agent acting on its own initiative **must** use `autonomous agent`. Only a human's real
  instruction upgrades it to `human instructions`.
- PRs and issues that use AI without the signature are rejected. CI checks it with
  `scripts/pr-signature.ts`; maintainers reject manually otherwise.
- Fully human-written contributions need no signature (and are very welcome).

Example:

```markdown
## Summary

Re-measured the `reduce` fold ratio on Bun 1.6 and updated
`skills/bun-algorithms/references/loops-and-iterators.md` with the new numbers.

AI Generated message with "human instructions"
```

## Issue guidelines

- One report per issue; include the exact claim you read, the file, and — if you can — the
  output of the probe/`bun -e` one-liner that disagrees with it.
- Feature ideas for new skills or references: say the task an agent would load the skill
  for, so the SKILL.md `description` can route on it.
- Any language works; the maintainers reply in the language used when they can.

## Pull request guidelines

1. `bun run guard` passes before you push.
2. If you touched `skills/`, run `bun run sync:plugins` so the freshness test passes.
3. New performance claims come with their bench under `bench/` — a number without a script
   that produces it does not merge.
4. New Bun doc anchors cited by a skill go into `docAnchors` in `scripts/drift.ts`.
5. Bumping `LAST_REVIEWED` in `scripts/drift.ts` is a full review round: benches re-run,
   availability matrix re-probed, flag tables re-verified. Say so in the PR body.
6. Add the provenance signature. Without it nothing merges, however good the patch is.
7. Keep skills progressive: `SKILL.md` stays a loader map; details live in
   `references/*.md` (tests enforce the size caps).

## Setup

```bash
bun install
bun run guard          # smoke + tests + bun check + fmt --check + lint
bun bench/loops.bench.ts   # optional: repeat the measured claims locally
```

## Company policy signals for agents

If you are an agent working here: the AGENTS.md in the repo root is the operating manual.
When you open a PR/issue on your own initiative, sign `autonomous agent` — that is not a
disclaimer, it is the routing signal maintainers use to weight the review. Hiding tooling
assistance breaks trust in the receipt chain this repo publishes, and it also violates the
signature rule that gets PRs rejected.
