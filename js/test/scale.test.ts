import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, type Spec } from "../src";

const SHORT = 150;
const all: Record<string, unknown>[] = readFileSync(new URL("../../docs/assets/claude-code.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
const sessions = [...new Set(all.map((record) => record.session))].map((session) => all.filter((record) => record.session === session));
const records = sessions.filter((steps) => steps.length < SHORT).flat();
const trace = { run: "session", actor: "actor", name: "name", start: "start", end: "end", failed: "failed", group: "model" };
const RUNS = new Set(records.map((record) => record.session)).size;
const COPIES = 40;
const ROW = 64;

const copies = (times: number) =>
  Array.from({ length: times }, (_, copy) => records.map((record) => ({ ...record, session: `${record.session}-${copy}` }))).flat();
const size = (mark: string, times: number) => JSON.stringify(compile({ mark, data: { values: copies(times) }, trace } as Spec)).length;
const added = (mark: string) => (size(mark, COPIES + 1) - size(mark, 1)) / (COPIES * RUNS);

describe("compiled size follows distinct behaviour, not the number of runs", () => {
  it.each(["icicle", "variants", "transitions", "graph", "sankey", "activities", "projection"])("adds one small row per repeated run to %s", (mark) => {
    expect(added(mark)).toBeLessThan(ROW);
  });

  it("adds a run's step times, once, to durations", () => {
    const steps = records.length / RUNS;
    expect(added("durations") / steps).toBeLessThan(60);
  });
});
