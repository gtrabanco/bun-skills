// Provenance-signature gate for PRs and issues.
//
// Policy (CONTRIBUTING.md):
//   - AI-assisted PRs/issues MUST carry exactly one provenance line:
//       AI Generated message with "autonomous agent"     (agent decided on its own)
//       AI Generated message with "human instructions"   (a human ordered the work)
//   - Fully human contributions need no signature.
//
// In CI this runs once per event (shifted so both head and base commits are
// visible). Local runs audit the last N commits instead:
//
//   bun run scripts/pr-signature.ts            # audit last 10 commits
//   bun run scripts/pr-signature.ts --strict   # fail on any unsigned AI-suspect commit
//
// The heuristic signatures below are advisory (they can hypothesize), because
// messages like "Update loops-and-iterators.md" are indistinguishable from a
// human writing tersely. The GitHub-Workflow mode checks *machine-authored*
// commits (github-actions[bot]) which are known AI/automation output.
import { $ } from "bun";
import { existsSync, readFileSync } from "node:fs";

const SIG_AUTONOMOUS = `AI Generated message with "autonomous agent"`;
const SIG_HUMAN = `AI Generated message with "human instructions"`;
const BOTS = ["github-actions[bot]", "dependabot[bot]", "renovate[bot]"];

async function localAudit(count: number, strict: boolean): Promise<number> {
  const out = await $`git log -${count} --format=%H%x09%an%x09%B`
    .nothrow()
    .text();
  const commits = out
    .split("\n\n")
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const [sha, author, ...rest] = chunk.split("\t");
      return {
        sha: sha ?? "",
        author: author ?? "",
        message: rest.join("\t").trim(),
      };
    })
    .filter((c) => c.sha);

  const suspects = commits.filter((c) => BOTS.some((b) => c.author === b));
  let failures = 0;
  for (const c of commits) {
    const signed =
      c.message.includes(SIG_AUTONOMOUS) || c.message.includes(SIG_HUMAN);
    const isSuspect = suspects.includes(c);
    if (isSuspect && !signed) {
      failures++;
      console.error(
        `FAIL ${c.sha.slice(0, 8)} (${c.author}): automation commit without provenance signature.`,
      );
      console.error(
        `       Add one of:\n       - ${SIG_AUTONOMOUS}\n       - ${SIG_HUMAN}`,
      );
    } else if (
      strict &&
      !signed &&
      /generated|co-authored-by:/i.test(c.message)
    ) {
      // Strict mode: calls out likely-AI phrasing so a human can add the line.
      failures++;
      console.error(
        `CHECK ${c.sha.slice(0, 8)}: message looks AI-generated but carries no provenance line.`,
      );
      console.error(
        `       If this was AI-written, append one of the two signatures (see CONTRIBUTING.md).`,
      );
    }
  }
  return failures;
}

async function ciCheck(): Promise<number> {
  // GitHub context files written at push time.
  const eventPath = process.env.GITHUB_EVENT_PATH;
  const eventName = process.env.GITHUB_EVENT_NAME ?? "";
  if (!eventPath || !existsSync(eventPath)) return 0;
  const event = JSON.parse(readFileSync(eventPath, "utf8"));
  const body: string | undefined =
    event.pull_request?.body ?? event.issue?.body;
  const authorType = event.sender?.type ?? "";
  const login = event.sender?.login ?? "";

  if (!body) {
    // Empty PR/issue body: not provably AI; leave to humans. CI passes.
    return 0;
  }
  const signed = body.includes(SIG_AUTONOMOUS) || body.includes(SIG_HUMAN);
  if (signed) {
    console.log(
      `provenance: OK (${body.includes(SIG_AUTONOMOUS) ? "autonomous agent" : "human instructions"})`,
    );
    return 0;
  }
  // Machine-authored or bot login → requires a signature; humans without one pass.
  const isBot =
    authorType === "Bot" ||
    BOTS.some((b) => login === b) ||
    login.endsWith("[bot]");
  if (isBot) {
    console.error(
      `provenance: FAIL — ${login} opened ${eventName === "issues" ? "an issue" : "a PR"} "${event.pull_request?.title ?? event.issue?.title ?? ""}" without a provenance line.`,
    );
    console.error(
      `             Add one of:\n             - ${SIG_AUTONOMOUS}\n             - ${SIG_HUMAN}\n             See CONTRIBUTING.md.`,
    );
    return 1;
  }
  console.log(
    `provenance: no signature (human contribution by default). Add one if AI was involved.`,
  );
  return 0;
}

const strict = process.argv.includes("--strict");
const mode = process.env.CI_MODE ?? "";
if (mode === "pr" || mode === "issue") {
  process.exit(await ciCheck());
}
// Local default: audit recent commits; exit non-zero only in strict mode with findings.
const failures = await localAudit(10, strict);
process.exit(strict && failures > 0 ? 1 : 0);
