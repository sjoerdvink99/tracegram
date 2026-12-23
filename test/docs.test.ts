import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ParseError, parsePolicy } from "../src/grammar/parse";
import { read } from "../src/standards/read";
import type { TracedRun } from "../src/standards/runs";
import { PATTERNS } from "../src/text/patterns";
import { START, searched, transcript, type View } from "../src/text/screen";
import { stats, summarized } from "../src/text/stats";
import { together } from "../src/text/together";
import { picture } from "./picture";

const path = (name: string) => fileURLToPath(new URL(`../${name}`, import.meta.url));
const file = (name: string) => readFileSync(path(name), "utf8");
const PAGES = ["README.md", "docs/usage.md", "docs/grammar.md", "docs/data.md", "plugin/skills/analyze/SKILL.md"];
const COLUMNS = 92;

const queries = PAGES.flatMap((page) =>
  [...file(page).matchAll(/(?:find|--policy|--together|\/agentwatch) (?:'([^'\n]+)'|"([^"\n]+)")/g)].map(([, single, double]) => single ?? double),
);
const sessions = read(file("docs/assets/sessions.jsonl"));
const viewed = (run: TracedRun, others: TracedRun[] = []): View => ({
  ...START,
  subject: { run, others },
  shown: { project: "website", name: run.id, modified: 0, position: 1, total: 1 },
});

const edits = (id: string, ...starts: number[]): TracedRun => ({
  id,
  process: starts.map(() => 'tool.Edit@"src/cart.ts"').join(" -> "),
  time: starts.map((start) => [start, start + 5]),
});

describe("documentation", () => {
  it.each(queries)("writes the valid expression %s", (query) => {
    expect(() => parsePolicy(query)).not.toThrow(ParseError);
  });

  it("says when Claude should use the skill", () => {
    expect(file("plugin/skills/analyze/SKILL.md")).toMatch(/^---\nname: analyze\ndescription: .{100,}\n---\n/);
  });
});

describe("the pictures", () => {
  it("show a real session live", async () => {
    const run = sessions.find(({ id }) => id === "0ca72c0c") ?? sessions[0];
    await expect(picture(transcript(viewed(run), COLUMNS, 0))).toMatchFileSnapshot(path("docs/assets/live.svg"));
  });

  it("show the counts of real sessions", async () => {
    await expect(picture(stats(summarized({ runs: sessions, together: together(sessions).map(({ trace }) => trace) })))).toMatchFileSnapshot(
      path("docs/assets/stats.svg"),
    );
  });

  it("show a staged collision", async () => {
    const noon = Date.UTC(2026, 11, 1, 12) / 1000;
    const [one, two] = [edits("7f3c2a10", noon, noon + 240), edits("b81d44ce", noon + 120)];
    const view = searched(viewed(one, [two]), PATTERNS[0].policy);
    await expect(picture(transcript(view, COLUMNS, 0))).toMatchFileSnapshot(path("docs/assets/collision.svg"));
  });
});
