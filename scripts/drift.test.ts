// Unit tests for the patch-chain / minor-edge logic backing the drift watchdog.
// Path-protection record for this file lives in docs/features/init-skills/decisions.md.
import { describe, expect, test } from "bun:test";
import { computeChain, minorEdges } from "./drift.ts";

const rel = (version: string, date = "2026-01-01") => ({
  version,
  date,
  url: `https://github.com/oven-sh/bun/releases/tag/bun-v${version}`,
});

describe("computeChain", () => {
  test("returns releases after the reviewed tag, oldest first", () => {
    const chain = computeChain(
      [rel("1.4.5"), rel("1.4.2"), rel("1.3.9"), rel("1.4.0")],
      "1.3.9",
    );
    expect(chain.map((r) => r.version)).toEqual(["1.4.0", "1.4.2", "1.4.5"]);
  });

  test("empty when reviewed is the latest", () => {
    expect(computeChain([rel("1.5.0")], "1.5.0")).toEqual([]);
  });

  test("handles major jumps", () => {
    const chain = computeChain([rel("2.0.0"), rel("1.5.3")], "1.5.0");
    expect(chain.map((r) => r.version)).toEqual(["1.5.3", "2.0.0"]);
  });
});

describe("minorEdges", () => {
  test("flags only minor/major crossings along the patch chain", () => {
    const chain = [rel("1.4.0"), rel("1.4.1"), rel("1.4.5"), rel("1.5.0")];
    expect(minorEdges(chain, "1.3.14")).toEqual(["1.4.0", "1.5.0"]);
  });

  test("no edges for a pure patch stretch", () => {
    const chain = [rel("1.4.1"), rel("1.4.3"), rel("1.4.5")];
    expect(minorEdges(chain, "1.4.0")).toEqual([]);
  });

  test("edge at first element when reviewed minor is older", () => {
    expect(minorEdges([rel("1.5.0")], "1.3.9")).toEqual(["1.5.0"]);
  });
});
