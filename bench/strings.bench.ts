// Backing bench for skills/bun-algorithms/references/strings.md claims.
import { bench, run } from "mitata";

const words = Array.from(
  { length: Number(process.env.BENCH_N ?? 20_000) },
  (_, i) => "w" + i,
);

bench("+= in loop (JSC ropes)", () => {
  let s = "";
  for (const w of words) s += w;
  return s.length;
});
bench("push + join", () => {
  const a: string[] = [];
  for (const w of words) a.push(w);
  return a.join("").length;
});

await run();
