// Smoke: load every SKILL.md, check structure & that every reference/*.md resolves.
import { readdirSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

let skills = 0;
let failures = 0;
const fail = (m: string) => {
  failures++;
  console.error("FAIL", m);
};
for (const dir of readdirSync("skills")) {
  const sk = join("skills", dir);
  if (!existsSync(sk)) continue;
  const md = join(sk, "SKILL.md");
  if (!existsSync(md)) {
    fail(`${dir}: missing SKILL.md`);
    continue;
  }
  skills++;
  const s = readFileSync(md, "utf8");
  const fm = /^---\n([\s\S]*?)\n---/.exec(s);
  if (!fm || !fm[1]) fail(`${dir}: no frontmatter`);
  else {
    if (!/^name: /m.test(fm[1])) fail(`${dir}: no name in frontmatter`);
    if (!/^description: /m.test(fm[1])) fail(`${dir}: no description`);
  }
  // every reference link must exist
  const refs = [...s.matchAll(/\]\((references\/[^)#]+)/g)].map((m) => m[1]!);
  for (const r of new Set(refs)) {
    if (!existsSync(join(sk, r))) fail(`${dir}: broken ref ${r}`);
  }
}
console.log(`${skills} skills checked, ${failures} failures`);
if (failures > 0) process.exit(1);
