import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ParseError, parsePolicy } from "../src/grammar/parse";
import { read } from "../src/standards/read";
import { plain } from "../src/text/line";
import { START, transcript } from "../src/text/screen";

const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const PAGES = ["README.md", "docs/usage.md", "docs/grammar.md", "docs/data.md", "plugin/skills/analyze/SKILL.md"];
const SESSION = { run: "session", actor: "actor", name: "name", start: "start", end: "end", failed: "failed" };

const queries = PAGES.flatMap((page) =>
  [...file(page).matchAll(/(?:find|--policy|--together) (?:'([^'\n]+)'|"([^"\n]+)")/g)].map(([, single, double]) => single ?? double),
);

describe("documentation", () => {
  it.each(queries)("writes the valid expression %s", (query) => {
    expect(() => parsePolicy(query)).not.toThrow(ParseError);
  });

  it("shows a real session as the terminal draws it", () => {
    const run = read(file("docs/assets/claude-code.jsonl"), SESSION).find(({ id }) => id === "0ca72c0c") ?? null;
    const subject = run && { run, others: [] };
    const shown = { project: "", name: "", modified: 0, position: 1, total: 1 };
    const [, ...drawn] = transcript({ ...START, subject, shown }, 64, 0).map(plain);
    expect(file("README.md")).toContain(drawn.join("\n"));
  });

  it("says when Claude should use the skill", () => {
    expect(file("plugin/skills/analyze/SKILL.md")).toMatch(/^---\nname: analyze\ndescription: .{100,}\n---\n/);
  });
});
