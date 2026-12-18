// Drift watchdog: probes upstream signals and writes a machine-report for the
// review PR workflow. Pure Bun, no network beyond the checked hosts, exits 0
// always (the report is the artifact; the workflow decides).
//
//   bun run scripts/drift.ts [outdir]
//
// Output: ${outdir}/drift-report.json (+ human-readable .md)
//
// Signals probed:
//  1. Latest stable Bun release (GitHub API) → new minor/patch since --since tag
//  2. Docs diff surface: presence of headings/APIs the skills cite (fetch .md, grep anchors)
//  3. CLI flags: live `bun <cmd> --help` vs flags the skills claim exist (this binary)
//  4. Modern-JS availability matrix: runtime probes vs skills/bun-modernjs availability table
//  5. TC39 stage-4 list: new finished proposals not yet in the matrix

import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const outDir = process.argv[2] ?? "reports/drift";
const today = new Date().toISOString().slice(0, 10);
mkdirSync(outDir, { recursive: true });

type Finding = {
  skill: "bun-algorithms" | "bun-modernjs" | "bun-cli";
  kind: "release" | "docs" | "cli" | "feature" | "tc39";
  severity: "info" | "review";
  message: string;
  url?: string;
};

const findings: Finding[] = [];
const note = (f: Finding) => findings.push(f);

async function jget(
  url: string,
  accept = "application/vnd.github+json",
): Promise<unknown> {
  const res = await fetch(url, {
    headers: { accept, "user-agent": "bun-skills-drift" },
  });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

async function textOf(url: string): Promise<string | null> {
  const res = await fetch(url, {
    headers: { "user-agent": "bun-skills-drift" },
  });
  if (!res.ok) return null;
  return await res.text();
}

// Patch-chain and minor-edge helpers (exported for drift.test.ts).
export function computeChain(
  releases: Array<Rel>,
  reviewed: string,
): Array<Rel> {
  const cur = reviewed.split(".").map((n) => parseInt(n, 10));
  return releases
    .filter((r) => {
      const v = r.version.split(".").map((n) => parseInt(n, 10));
      if (v[0]! !== cur[0]!) return v[0]! > cur[0]!;
      if (v[1]! !== cur[1]!) return v[1]! > cur[1]!;
      return v[2]! > cur[2]!;
    })
    .reverse();
}

export function minorEdges(chain: Array<Rel>, reviewed: string): string[] {
  const edges: string[] = [];
  let prev = reviewed;
  for (const rel of chain) {
    const a = prev.split(".").map((n) => parseInt(n, 10));
    const b = rel.version.split(".").map((n) => parseInt(n, 10));
    if (b[0]! !== a[0]! || b[1]! !== a[1]!) edges.push(rel.version);
    prev = rel.version;
  }
  return edges;
}

// ---------- 1. Bun releases ----------
const LAST_REVIEWED = "1.5.0"; // Skills verified against this tag (README "Versioning" section).
interface GhRelease {
  tag_name: string;
  published_at: string;
  prerelease: boolean;
  html_url: string;
}
type Rel = { version: string; date: string; url: string };

const verKey = (v: string): number[] =>
  v.split(".").map((n) => parseInt(n, 10));

let latestStable: Rel | null = null;
let recentMajors: Rel[] = [];
try {
  const rels = (await jget(
    "https://api.github.com/repos/oven-sh/bun/releases?per_page=40",
  )) as GhRelease[];
  const stable = rels.filter((r) => /^bun-v\d+\.\d+\.\d+$/.test(r.tag_name));
  const toRel = (r: GhRelease): Rel => ({
    version: r.tag_name.replace("bun-v", ""),
    date: r.published_at.slice(0, 10),
    url: r.html_url,
  });
  if (stable.length) {
    latestStable = toRel(stable[0]!);
    recentMajors = stable.map(toRel);
  }
} catch (e) {
  note({
    skill: "bun-cli",
    kind: "release",
    severity: "info",
    message: `Bun release probe failed: ${String(e)}`,
  });
}

if (latestStable) {
  const curated = verKey(LAST_REVIEWED);
  const fresh = verKey(latestStable.version);
  const minorBump = fresh[0]! > curated[0]! || fresh[1]! > curated[1]!;
  const patchBump = fresh[2]! > curated[2]!;

  // Chain-walk: list every release AFTER the reviewed one, patch by patch, so the
  // report shows the full path from the reviewed tag to the current one. When the
  // chain crosses a minor boundary, the heavy items (re-bench, matrix diff, flag
  // re-verify) are attached AT the boundary release; patch-only stretches stay
  // light. One PR accumulates: each weekly run extends it patch to patch, and the
  // same PR escalates itself when the chain reaches the minor.
  const chain = computeChain(recentMajors, LAST_REVIEWED);

  const edges = minorEdges(chain, LAST_REVIEWED);

  if (minorBump) {
    const edgeList = edges.join(", ");
    note({
      skill: "bun-algorithms",
      kind: "release",
      severity: "review",
      message: `Bun minor/major reached: ${LAST_REVIEWED} → ${latestStable.version}, crossing ${edges.length} minor edge(s): ${edgeList}. Re-run benches (bun bench/*.bench.ts), re-probe the modern-JS matrix, re-verify flag tables against the new binary.`,
      url: latestStable.url,
    });
    note({
      skill: "bun-modernjs",
      kind: "release",
      severity: "review",
      message: `New Bun minor ${latestStable.version}: probability of new shipped JS features (JSC upgrade). Diff the availability matrix against each minor's release blog in the chain.`,
      url: latestStable.url.replace("/releases/tag/", "/blog/"),
    });
    note({
      skill: "bun-cli",
      kind: "release",
      severity: "review",
      message: `New Bun minor ${latestStable.version}: re-check the command map and flag tables via 'bun <cmd> --help' on the new binary (patch-level releases in between are already probed by the flag/doc checks below).`,
    });
  } else if (patchBump) {
    note({
      skill: "bun-cli",
      kind: "release",
      severity: "info",
      message: `Bun patch chain ${LAST_REVIEWED} → ${latestStable.version} (${latestStable.date}): ${chain.length} release(s) since review, all patches. Probes below run against the latest patch binary — fix anything they flag; claims not flagged stay valid.`,
      url: latestStable.url,
    });
  }
}

// ---------- 2. Docs anchors the skills cite ----------
// Each anchor the skills depend on: {doc url (.md), host file, required substrings}
const docAnchors: Array<{ url: string; file: string; needles: string[] }> = [
  {
    url: "https://bun.com/docs/runtime/hashing.md",
    file: "skills/bun-algorithms/references/binary-and-hashing.md",
    needles: ["Bun.hash", "CryptoHasher", "digest"],
  },
  {
    url: "https://bun.com/docs/runtime/file-io.md",
    file: "skills/bun-algorithms/references/io-and-json.md",
    needles: ["Bun.write", "FileSink", "copy_file_range"],
  },
  {
    url: "https://bun.com/docs/runtime/sqlite.md",
    file: "skills/bun-algorithms/references/io-and-json.md",
    needles: ["WAL", "MAX_QUERY_CACHE_SIZE", "db.query"],
  },
  {
    url: "https://bun.com/docs/runtime/check.md",
    file: "skills/bun-cli/SKILL.md",
    needles: ["bun check", "--aot", "incremental"],
  },
  {
    url: "https://bun.com/docs/compiler/bytecode.md",
    file: "skills/bun-algorithms/references/startup.md",
    needles: ["--bytecode", "--bytecode-depth"],
  },
  {
    url: "https://bun.com/docs/compiler/executables.md",
    file: "skills/bun-algorithms/references/startup.md",
    needles: ["bytecode-order", "BUN_BYTECODE_ORDER_OUT"],
  },
  {
    url: "https://bun.com/docs/installation.md",
    file: "skills/bun-cli/SKILL.md",
    needles: ["--canary", "--stable", "crash reports"],
  },
  {
    url: "https://bun.com/docs/lint.md",
    file: "skills/bun-cli/SKILL.md",
    needles: ["--type-aware", "--fix", "--doctor", "bunfig.toml"],
  },
  {
    url: "https://bun.com/docs/typescript-6.md",
    file: "skills/bun-modernjs/references/typescript.md",
    needles: ["types", "@types/bun", "bun check"],
  },
  {
    url: "https://bun.com/docs/format.md",
    file: "skills/bun-cli/SKILL.md",
    needles: ["--staged", "--changed", "bunfig.toml"],
  },
  {
    url: "https://bun.com/docs/compiler/aot.md",
    file: "skills/bun-algorithms/references/startup.md",
    needles: ["--trim", "--asset", "--aot-order"],
  },
  {
    url: "https://bun.com/docs/compiler/size.md",
    file: "skills/bun-algorithms/references/startup.md",
    needles: ["--trim", "ERR_FEATURE_REMOVED", "explain=trim"],
  },
  {
    url: "https://bun.com/docs/runtime/diff.md",
    file: "skills/bun-modernjs/references/availability.md",
    needles: ["createPatch", "applyPatch", "Bun.diff"],
  },
  {
    url: "https://bun.com/docs/runtime/archive.md",
    file: "skills/bun-algorithms/references/binary-and-hashing.md",
    needles: ["Bun.Archive", 'format: "zip"'],
  },
  {
    url: "https://bun.com/docs/test/mocks.md",
    file: "skills/bun-cli/references/recipes.md",
    needles: ["vi.mock", "vi.hoisted", "mock.module"],
  },
];

for (const a of docAnchors) {
  if (!existsSync(a.file)) continue;
  const md = await textOf(a.url);
  if (md === null) {
    note({
      skill: "bun-cli",
      kind: "docs",
      severity: "info",
      message: `Doc unreachable: ${a.url}`,
    });
    continue;
  }
  const missing = a.needles.filter((n) => !md.includes(n));
  if (missing.length) {
    const skill = a.file.includes("modernjs")
      ? "bun-modernjs"
      : a.file.includes("algorithms")
        ? "bun-algorithms"
        : "bun-cli";
    note({
      skill,
      kind: "docs",
      severity: "review",
      message: `${a.file}: doc anchors missing from ${a.url}: ${missing.join(", ")}. The API the skill cites may have changed — review that reference file.`,
      url: a.url,
    });
  }
}

// ---------- 3. CLI flags: skills claims vs the live binary ----------
interface FlagClaim {
  cmd: string;
  flag: string;
  file: string;
}
const claims: FlagClaim[] = [
  {
    cmd: "test",
    flag: "--parallel",
    file: "skills/bun-cli/references/recipes.md",
  },
  {
    cmd: "test",
    flag: "--isolate",
    file: "skills/bun-cli/references/recipes.md",
  },
  {
    cmd: "test",
    flag: "--coverage",
    file: "skills/bun-cli/references/recipes.md",
  },
  { cmd: "test", flag: "--only", file: "skills/bun-cli/references/recipes.md" },
  {
    cmd: "test",
    flag: "--environment",
    file: "skills/bun-cli/references/recipes.md",
  },
  {
    cmd: "test",
    flag: "--files-from",
    file: "skills/bun-cli/references/recipes.md",
  },
  { cmd: "check", flag: "--aot", file: "skills/bun-cli/references/recipes.md" },
  {
    cmd: "check",
    flag: "--no-follow-imports",
    file: "skills/bun-cli/references/recipes.md",
  },
  {
    cmd: "fmt",
    flag: "--staged",
    file: "skills/bun-cli/references/recipes.md",
  },
  { cmd: "lint", flag: "--fix", file: "skills/bun-cli/references/recipes.md" },
  {
    cmd: "lint",
    flag: "--type-aware",
    file: "skills/bun-cli/SKILL.md",
  },
  {
    cmd: "build",
    flag: "--bytecode",
    file: "skills/bun-cli/references/recipes.md",
  },
  {
    cmd: "build",
    flag: "--dts",
    file: "skills/bun-cli/references/recipes.md",
  },
  {
    cmd: "build",
    flag: "--library",
    file: "skills/bun-cli/references/recipes.md",
  },
  {
    cmd: "compile",
    flag: "--trim",
    file: "skills/bun-cli/references/recipes.md",
  },
  {
    cmd: "compile",
    flag: "--aot-order",
    file: "skills/bun-cli/references/recipes.md",
  },
  {
    cmd: "compile",
    flag: "--compile-jit-policy",
    file: "skills/bun-cli/references/recipes.md",
  },
  // upgrade --canary/--stable verified via installation.md anchors below (help text omits --canary)
  { cmd: "add", flag: "--exact", file: "skills/bun-cli/references/recipes.md" },
  {
    cmd: "install",
    flag: "--frozen-lockfile",
    file: "skills/bun-cli/references/recipes.md",
  },
  {
    cmd: "install",
    flag: "--prefer-offline",
    file: "skills/bun-cli/references/recipes.md",
  },
];

const live = new Map<string, string>();
for (const cmd of [...new Set(claims.map((c) => c.cmd))]) {
  const proc = Bun.spawnSync(["bun", cmd, "--help"], {
    stdout: "pipe",
    stderr: "pipe",
  });
  live.set(cmd, `${proc.stdout.toString()}${proc.stderr.toString()}`);
}
for (const c of claims) {
  const help = live.get(c.cmd);
  if (help !== undefined && !help.includes(c.flag)) {
    note({
      skill: "bun-cli",
      kind: "cli",
      severity: "review",
      message: `\`bun ${c.cmd}\` here no longer exposes \`${c.flag}\` (claimed in ${c.file}). Flag table drifted from the installed binary.`,
    });
  }
}
// And the reverse: new top-level commands not in the skill's command map
const topHelp = Bun.spawnSync(["bun", "--help"], {
  stdout: "pipe",
  stderr: "pipe",
});
const topOut = `${topHelp.stdout.toString()}${topHelp.stderr.toString()}`;
const knownCommands = new Set([
  "run",
  "dev",
  "test",
  "check",
  "lint",
  "fmt",
  "x",
  "repl",
  "exec",
  "install",
  "add",
  "remove",
  "update",
  "audit",
  "dedupe",
  "prune",
  "outdated",
  "link",
  "unlink",
  "publish",
  "patch",
  "pm",
  "info",
  "why",
  "build",
  "compile",
  "init",
  "create",
  "upgrade",
]);
for (const line of topOut.split("\n")) {
  const m = /^ {2}(\w{2,}) {2,}/.exec(line);
  if (
    m?.[1] &&
    !knownCommands.has(m[1]) &&
    !/Flags|Usage|Examples|Commands|Documentation/.test(line)
  ) {
    note({
      skill: "bun-cli",
      kind: "cli",
      severity: "review",
      message: `\`bun --help\` lists a command the command map lacks: \`${m[1]}\`. Add it to skills/bun-cli/SKILL.md.`,
    });
  }
}

// ---------- 4. Modern-JS matrix vs runtime probe ----------
// Feature -> (probe expression, availability-file anchor)
interface MatrixRow {
  name: string;
  probe: string;
  anchor: string;
}
const matrix: MatrixRow[] = [
  { name: "Object.groupBy", probe: "Object.groupBy", anchor: "Object.groupBy" },
  { name: "Array.fromAsync", probe: "Array.fromAsync", anchor: "fromAsync" },
  { name: "Promise.try", probe: "Promise.try", anchor: "Promise.try" },
  { name: "RegExp.escape", probe: "RegExp.escape", anchor: "RegExp.escape" },
  { name: "Error.isError", probe: "Error.isError", anchor: "Error.isError" },
  {
    name: "Iterator.concat",
    probe: "Iterator.concat",
    anchor: "Iterator.concat",
  },
  {
    name: "Math.sumPrecise",
    probe: "Math.sumPrecise",
    anchor: "Math.sumPrecise",
  },
  {
    name: "Map.getOrInsert",
    probe: "Map.prototype.getOrInsert",
    anchor: "getOrInsert",
  },
  {
    name: "Uint8Array.fromBase64",
    probe: "Uint8Array.fromBase64",
    anchor: "fromBase64",
  },
  { name: "JSON.rawJSON", probe: "JSON.rawJSON", anchor: "rawJSON" },
  { name: "Temporal", probe: "Temporal", anchor: "Temporal" },
  {
    name: "DisposableStack",
    probe: "DisposableStack",
    anchor: "DisposableStack",
  },
  { name: "Atomics.pause", probe: "Atomics.pause", anchor: "Atomics.pause" },
  { name: "Float16Array", probe: "Float16Array", anchor: "Float16Array" },
  { name: "Set methods union", probe: "Set.prototype.union", anchor: "union" },
  {
    name: "iterator helpers",
    probe: "Iterator.prototype.take",
    anchor: "Iterator helpers",
  },
  {
    name: "structuredClone",
    probe: "structuredClone",
    anchor: "structuredClone",
  },
  {
    name: "Promise.withResolvers",
    probe: "Promise.withResolvers",
    anchor: "withResolvers",
  },
];
const availFiles = [
  "skills/bun-modernjs/references/availability.md",
  "skills/bun-modernjs/references/es2024-es2027.md",
  "skills/bun-modernjs/SKILL.md",
];
const availText = availFiles
  .filter(existsSync)
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");

const probeScript = matrix
  .map((r, i) => `out[${i}] = typeof ${r.probe};`)
  .join("\n");
const proc = Bun.spawnSync(
  [
    "bun",
    "-e",
    `const out = new Array(${matrix.length});\n${probeScript}\nconsole.log(JSON.stringify(out));`,
  ],
  {
    stdout: "pipe",
    stderr: "pipe",
  },
);
if (proc.exitCode === 0) {
  const results = JSON.parse(proc.stdout.toString()) as string[];
  for (let i = 0; i < matrix.length; i++) {
    const r = matrix[i]!;
    const existsHere = results[i] !== "undefined";
    const documented = availText.includes(r.anchor);
    if (existsHere && !documented) {
      note({
        skill: "bun-modernjs",
        kind: "feature",
        severity: "review",
        message: `Runtime has ${r.name} but the availability docs don't mention it: add to skills/bun-modernjs/references/availability.md.`,
      });
    }
    if (!existsHere && documented) {
      note({
        skill: "bun-modernjs",
        kind: "feature",
        severity: "review",
        message: `Availability docs claim ${r.name} but this Bun binary lacks it: fix the matrix or gate the claim.`,
      });
    }
  }
} else {
  note({
    skill: "bun-modernjs",
    kind: "feature",
    severity: "info",
    message: `Runtime probe failed: ${proc.stderr.toString().slice(0, 200)}`,
  });
}

// ---------- 5. TC39 stage-4 additions ----------
try {
  const md = await textOf(
    "https://raw.githubusercontent.com/tc39/proposals/main/finished-proposals.md",
  );
  if (md) {
    for (const row of md.split("\n")) {
      const m = /\| \[`([^`]+)`\]/.exec(row);
      const ed = /\|\s*(\d{4})\s*\|?\s*$/.exec(row);
      if (m && ed) {
        const feature = m[1]!;
        const edition = ed[1]!;
        if (Number(edition) >= 2026) {
          // Proposal titles drift from the API names; map common titles here.
          const aliases: Record<string, string[]> = {
            Upsert: ["getOrInsert"],
            "JSON.parse source text access": ["rawJSON", "source text"],
            "Uint8Array to/from Base64": ["fromBase64", "toBase64"],
            "Iterator Sequencing": ["Iterator.concat"],
            "Array.fromAsync": ["fromAsync"],
            "RegExp.escape": ["RegExp.escape"],
            "Math.sumPrecise": ["sumPrecise"],
            "Error.isError": ["Error.isError"],
            Temporal: ["Temporal"],
          };
          const anchors = aliases[feature] ?? [feature.split("`")[0]!];
          const covered = anchors.some((a) => availText.includes(a));
          if (!covered) {
            note({
              skill: "bun-modernjs",
              kind: "tc39",
              severity: "review",
              message: `TC39 stage-4 (ES${edition}) feature not covered by availability docs: ${feature}. Evaluate adding.`,
              url: "https://github.com/tc39/proposals/blob/main/finished-proposals.md",
            });
          }
        }
      }
    }
  }
} catch (e) {
  note({
    skill: "bun-modernjs",
    kind: "tc39",
    severity: "info",
    message: `TC39 probe failed: ${String(e)}`,
  });
}

// ---------- report ----------
const reviewedOn = latestStable
  ? `${latestStable.version} (${latestStable.date})`
  : "unknown";
const report = {
  schema: "bun-skills-drift-report@1",
  checkedOn: today,
  lastReviewedBun: LAST_REVIEWED,
  latestBunStable: latestStable,
  reviewedTags: recentMajors.slice(0, 10).map((r) => `${r.version} ${r.date}`),
  counts: {
    total: findings.length,
    review: findings.filter((f) => f.severity === "review").length,
  },
  findings,
};

writeFileSync(
  join(outDir, "drift-report.json"),
  `${JSON.stringify(report, null, 2)}\n`,
);

const md: string[] = [
  `# Bun-skills drift report — ${today}`,
  "",
  `Reviewed against Bun \`${LAST_REVIEWED}\`. Latest stable: \`${reviewedOn}\`.`,
  `**${report.counts.review} review items** of ${report.counts.total} findings.`,
  "",
  ...findings
    .filter((f) => f.severity === "review")
    .map(
      (f) =>
        `- **${f.skill}/${f.kind}**: ${f.message}${f.url ? ` (${f.url})` : ""}`,
    ),
  "",
  ...findings
    .filter((f) => f.severity === "info")
    .map((f) => `- \`${f.skill}/${f.kind}\`: ${f.message}`),
];
writeFileSync(join(outDir, "drift-report.md"), `${md.join("\n")}\n`);

console.log(
  `drift report: ${report.counts.review} review / ${report.counts.total} total -> ${outDir}/drift-report.{json,md}`,
);
