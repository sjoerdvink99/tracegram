import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { render, validate } from "../src";
import { ASSETS, served } from "../docs/assets";

const ROOT = join(__dirname, "../../docs");
const LOCAL = `${join(ROOT, "assets")}/`;
const SKILL = readFileSync(join(__dirname, "../../skills/tracegram/SKILL.md"), "utf8");
const pages = readdirSync(ROOT, { recursive: true, encoding: "utf8" }).filter((path) => path.endsWith(".md"));
const blocks = pages.flatMap((page) =>
  [...readFileSync(join(ROOT, page), "utf8").matchAll(/```tracegram\n([\s\S]*?)```/g)].map((match, index) => [`${page} #${index + 1}`, match[1]] as const),
);
const urls = pages.flatMap((page) => [...readFileSync(join(ROOT, page), "utf8").matchAll(/"url": "([^"]+)"/g)].map((match) => match[1]));

describe("documentation", () => {
  it("has views", () => {
    expect(blocks.length).toBeGreaterThan(10);
  });

  it.each(blocks)("renders %s", async (_, source) => {
    expect(await render(served(JSON.parse(source), LOCAL))).not.toMatch(/NaN|undefined|Infinity/);
  });

  it("reads its data from the repository, so a copied spec renders anywhere", () => {
    const shipped = urls.filter((url) => url.startsWith(ASSETS));
    expect(shipped.length).toBeGreaterThan(10);
    for (const url of shipped) expect(existsSync(LOCAL + url.slice(ASSETS.length))).toBe(true);
    const drawn = blocks.flatMap(([, source]) => [...source.matchAll(/"url": "([^"]+)"/g)].map((match) => match[1]));
    expect(drawn.filter((url) => !url.startsWith(ASSETS))).toEqual([]);
  });

  it("serves the repository's data from the site", () => {
    const spec = {
      data: { url: `${ASSETS}tau-bench.jsonl` },
      vconcat: [{ mark: "variants", data: { url: "mine.jsonl" } }],
      facet: {},
      spec: { data: { url: `${ASSETS}a.jsonl` } },
    };
    expect(served(spec, "/site/assets/")).toEqual({
      data: { url: "/site/assets/tau-bench.jsonl" },
      vconcat: [{ mark: "variants", data: { url: "mine.jsonl" } }],
      facet: {},
      spec: { data: { url: "/site/assets/a.jsonl" } },
    });
  });
});

describe("agent skill", () => {
  const specs = [...SKILL.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]));

  it("names itself and says when to use it", () => {
    expect(SKILL).toMatch(/^---\nname: tracegram\ndescription: .{100,}\n---\n/);
  });

  it.each(specs.map((spec, index) => [index + 1, spec] as const))("writes valid spec %i", (_, spec) => {
    expect(() => validate(spec)).not.toThrow();
  });
});
