// Build the review-PR body from the drift report. Deterministic, no AI calls.
// Usage: bun run scripts/drift-pr.ts (reads reports/drift/drift-report.json)
import { existsSync, readFileSync } from "node:fs";

interface Finding {
  skill: string;
  kind: string;
  severity: string;
  message: string;
  url?: string;
}
interface Report {
  schema: string;
  checkedOn: string;
  lastReviewedBun: string;
  latestBunStable: { version: string; date: string; url: string } | null;
  counts: { total: number; review: number };
  findings: Finding[];
}

const SIG_AUTONOMOUS = `AI Generated message with "autonomous agent"`;

const path = "reports/drift/drift-report.json";
if (!existsSync(path)) {
  console.error("no drift report found; run scripts/drift.ts first");
  process.exit(1);
}
const r = JSON.parse(readFileSync(path, "utf8")) as Report;

const cadenceNote = `Pacing: this PR follows Bun patch-to-patch — each weekly run extends it with the probes against the newest patch binary; when the release chain crosses a minor/major, the same PR escalates with the heavy items (re-bench, availability-matrix diff, flag re-verify). Node majors (Apr/Oct) and ES editions (June) land in the quarterly sweep.`;

const bySkill = (s: string) =>
  r.findings.filter((f) => f.skill === s && f.severity === "review");
const sections = (
  ["bun-algorithms", "bun-modernjs", "bun-cli"] as const
).slice();

let body = `## 🌀 Skill drift review — ${r.checkedOn}

Reviewed against Bun \`${r.lastReviewedBun}\`.
${r.latestBunStable ? `Latest stable Bun: [\`${r.latestBunStable.version}\`](${r.latestBunStable.url}) (${r.latestBunStable.date}).` : "Latest stable Bun: probe failed."}

**${r.counts.review} item(s) need a human read.** ${cadenceNote}

`;

for (const s of sections) {
  const items = bySkill(s);
  body += `### ${s} — ${items.length} item(s)\n\n`;
  if (!items.length) body += `_Nothing flagged by the watchdog._\n\n`;
  for (const f of items) {
    body += `- [ ] (${f.kind}) ${f.message}${f.url ? ` — [source](${f.url})` : ""}\n`;
  }
  body += "\n";
}

body += `<details><summary>Info-only findings (${r.counts.total - r.counts.review})</summary>\n\n`;
for (const f of r.findings.filter((f) => f.severity === "info")) {
  body += `- \`${f.skill}/${f.kind}\`: ${f.message}\n`;
}
body += `\n</details>\n\n---\n\n`;
body += `### Review protocol (paste this into your notes once done)

1. \`bun upgrade\` to the latest stable (or \`--canary\` to verify a fix early).
2. \`${sections.map(() => "").join("")}bun run scripts/drift.ts\` re-run locally → 0 review items.
3. Re-run benches: \`bun bench/loops.bench.ts && bun bench/collections.bench.ts && bun bench/strings.bench.ts\` — update ratios that moved >±5%.
4. Re-probe the modern-JS matrix on the new binary and edit \`availability.md\` rows (only what changed).
5. \`bun run sync:plugins\` + \`bun run guard\` + commit.
`;

// Provenance: the drift bot acts autonomously, so the PR body carries the
// autonomous-agent signature required by CONTRIBUTING.md (checked in CI).
body += `${SIG_AUTONOMOUS}\n`;

await Bun.write("reports/drift/pr-body.md", body);
console.log(`pr body written (${body.length} bytes)`);
