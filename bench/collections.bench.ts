// Backing bench for skills/bun-algorithms/references/collections.md claims:
// Set.has vs Array.includes, Map vs dynamic-key object.
import { bench, run } from "mitata";

const N = 200_000;
const arr = Array.from({ length: N }, (_, i) => i % 97);
const small = arr.slice(0, 1_000);
const set = new Set(small);
const needle = small[small.length - 1]!;

bench("includes on 1k (hot)", () => small.includes(needle));
bench("Set.has on 1k", () => set.has(needle));

const M = new Map<string, number>();
const O: Record<string, number> = {};
for (let i = 0; i < 1_000; i++) {
  M.set("k" + i, i);
  O["k" + i] = i;
}
bench("Map set+get (dyn keys)", () => {
  const m = new Map(M);
  for (let i = 0; i < 100; i++) m.set("x" + i, i);
  let s = 0;
  for (const v of m.values()) s += v;
  return s;
});
bench("object dyn keys", () => {
  const o = { ...O };
  for (let i = 0; i < 100; i++) o["x" + i] = i;
  let s = 0;
  for (const k in o) s += o[k]!;
  return s;
});

await run();
