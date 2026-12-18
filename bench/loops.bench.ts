// Backing bench for skills/bun-algorithms/references/loops-and-iterators.md claims.
// Run: bun add -d mitata && bun bench/loops.bench.ts
import { bench, run } from "mitata";

const N = Number(process.env.BENCH_N ?? 200_000);
const arr = Array.from({ length: N }, (_, i) => i % 97);

bench("indexed for", () => {
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i]!;
  return s;
});
bench("for..of", () => {
  let s = 0;
  for (const x of arr) s += x;
  return s;
});
bench("forEach", () => {
  let s = 0;
  arr.forEach((x) => {
    s += x;
  });
  return s;
});
bench("reduce", () => arr.reduce((a, x) => a + x, 0));

await run();
