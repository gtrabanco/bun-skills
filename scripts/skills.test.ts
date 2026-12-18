// Content tests: every skill parses, has required frontmatter, and all local
// reference links resolve. Also enforces progressive-loading structure.
import { describe, expect, test } from "bun:test";
import { readdirSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = "skills";
const skills = readdirSync(root)
  .filter((d) => existsSync(join(root, d, "SKILL.md")))
  .map((d) => {
    const raw = readFileSync(join(root, d, "SKILL.md"), "utf8");
    const fm = /^---\n([\s\S]*?)\n---\n/.exec(raw)?.[1] ?? "";
    const name = /^name:\s*(.+)$/m.exec(fm)?.[1]?.trim();
    const descRaw =
      /^description: *[>\-+]?\s*\n((?:[ \t]+.*\n?)+)(?=\s*(?:[a-zA-Z][a-zA-Z-]*:|$))/m.exec(
        fm,
      )?.[1] ?? "";
    const descCollapsed = descRaw.replace(/\s+/g, " ").trim();
    const refs = [
      ...new Set(
        [...raw.matchAll(/\]\((references\/[^)#]+\.md)/g)].map((m) => m[1]!),
      ),
    ];
    return { d, raw, fm, name, descCollapsed, refs };
  });

test("skills found", () => {
  expect(skills.length).toBeGreaterThanOrEqual(3);
});

for (const s of skills) {
  const dir = join(root, s.d);
  describe(`skill ${s.d}`, () => {
    test("frontmatter has name + description", () => {
      expect(s.name).toEqual(s.d);
      expect(s.descCollapsed.length).toBeGreaterThan(40);
    });

    test("name is keBAB", () => {
      expect(s.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    });

    test("all reference links resolve", () => {
      expect(s.refs.length).toBeGreaterThan(0);
      for (const r of s.refs) {
        expect(existsSync(join(dir, r))).toBe(true);
      }
    });

    test("progressive loading: SKILL.md is the entry (no giant inline content)", () => {
      expect(s.raw.length).toBeLessThan(19_000);
      expect(s.refs.length).toBeLessThanOrEqual(12);
      // every referenced file should exist and be non-trivial but bounded
      for (const r of s.refs) {
        const size = readFileSync(join(dir, r)).length;
        expect(size).toBeLessThan(24_000);
      }
    });

    test("description free of AI mentions", () => {
      expect(/generated|written by (an )?ai/i.test(s.descCollapsed)).toBe(
        false,
      );
    });
  });
}

test("plugin copies (skills.sh) are in sync with skills/", () => {
  for (const s of skills) {
    const copy = `plugins/bun-skills/skills/${s.d}/SKILL.md`;
    expect(existsSync(copy)).toBe(true);
    expect(readFileSync(copy, "utf8")).toEqual(s.raw);
  }
});
