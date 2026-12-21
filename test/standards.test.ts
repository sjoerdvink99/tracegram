import { describe, expect, it } from "vitest";
import mappings from "../grammar/mappings.json";
import cases from "../grammar/standards.json";
import { fold } from "../src/grammar/fold";
import { print } from "../src/grammar/print";
import { trace } from "../src/grammar/trace";
import { checkMapping, type Mapping } from "../src/standards/channels";
import { read, type Format } from "../src/standards/read";
import type { TracedRun } from "../src/standards/runs";
import { unplaced } from "../src/standards/timed";

const folded = (runs: TracedRun[]) => runs.map((run) => print(fold(trace(run.process))));

describe("standards fixtures", () => {
  it.each(cases.map((each) => [each.standard, each] as const))("reads %s", (_, each) => {
    const runs = read(each.input, each.reader as Format);
    expect(folded(runs)).toEqual([each.expected]);
  });

  it.each(cases.map((each) => [each.standard, each] as const))("detects %s", (_, each) => {
    expect(folded(read(each.input))).toEqual([each.expected]);
  });

  it("aligns timing with the canonical step order", () => {
    const [run] = read(cases[0].input);
    expect(run.time).toEqual([
      [0, 1],
      [1.1, 1.5],
      [1, 2],
      [2, 3],
    ]);
  });
});

describe("mapping fixtures", () => {
  it.each(mappings.valid.map((each) => [each.name, each] as const))("reads %s", (_, each) => {
    const runs = read(each.input, each.trace as Mapping);
    expect(runs.map((run) => ({ id: run.id, process: print(fold(trace(run.process))) }))).toEqual(
      each.expected.map((run) => ({
        id: run.id,
        process: run.process,
      })),
    );
    each.expected.forEach((run, index) => {
      if ("time" in run) expect(runs[index].time).toEqual(run.time);
    });
  });

  it.each(mappings.invalid.map((each) => [each.reason, each] as const))("rejects %s", (_, each) => {
    expect(() => checkMapping(each.trace)).toThrow(/^trace(\.[a-z.]+)?: /);
  });
});

describe("resources", () => {
  it("are dropped without moving a time to another step", () => {
    const run: TracedRun = {
      id: "r",
      process: "tool.a@z || tool.a!",
      time: [
        [0, 1],
        [5, 6],
      ],
    };
    expect(trace(run.process)).toMatchObject({ items: [{ failed: true }, { resource: "z" }] });
    expect(unplaced(run)).toEqual({
      id: "r",
      process: "tool.a || tool.a!",
      time: [
        [5, 6],
        [0, 1],
      ],
    });
  });
});
