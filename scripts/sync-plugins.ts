// Keep plugins/<skill>/skills/<skill>/ copies in sync with skills/ (single source of truth).
// skills.sh discovers skills under plugins/<name>/skills/<skill>/SKILL.md.
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs";

const src = "skills";
const dst = "plugins/bun-skills/skills";
if (!existsSync(dst)) rmSync("plugins", { recursive: true, force: true });
rmSync("plugins", { recursive: true, force: true });
for (const d of readdirSync(src)) {
  cpSync(`${src}/${d}`, `${dst}/${d}`, { recursive: true });
}
console.log("synced", readdirSync(dst).join(", "));
