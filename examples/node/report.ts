import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { find, read, render, type Mapping, type TracedRun } from "tracegram";

const CHECKS: Record<string, string> = {
  "failed tool call": "tool!",
  "retry after a failure": "tool! -> model -> tool",
  "handed over to a person": "tool.transfer_to_human_agents",
};
const TOLERANCE = 0.05;

const [source, mapping, out = "report"] = process.argv.slice(2);
if (!source || !mapping) {
  console.error("usage: tsx report.ts <records.jsonl> <mapping.json> [out]");
  process.exit(2);
}

const trace: Mapping = JSON.parse(readFileSync(mapping, "utf8"));
const runs = read(readFileSync(source, "utf8"), trace);
const names = [...new Set(runs.map((run) => run.group))].filter((name): name is string => name !== undefined);
if (names.length !== 2) {
  console.error(`expected two groups of runs, found ${names.length}: set a group with two values in ${mapping}`);
  process.exit(2);
}

const rate = (group: TracedRun[], query: string) => group.filter((run) => find(run.process, query).length > 0).length / Math.max(1, group.length);

mkdirSync(out, { recursive: true });
for (const mark of ["variants", "transitions", "icicle"] as const) {
  const svg = await render({ mark, data: { values: runs, format: "runs" }, trace: { group: "group" }, level: "names", title: names.join(" → "), width: 900 });
  writeFileSync(join(out, `${mark}.svg`), svg);
}

const rows = Object.entries(CHECKS).map(([check, query]) => {
  const [before, after] = names.map((name) =>
    rate(
      runs.filter((run) => run.group === name),
      query,
    ),
  );
  return { check, query, [names[0]]: before.toFixed(3), [names[1]]: after.toFixed(3), regressed: after - before > TOLERANCE };
});
console.table(rows);
console.log(`figures written to ${out}/`);
process.exit(rows.some((row) => row.regressed) ? 1 : 0);
