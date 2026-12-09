import { execFile, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";
import { beforeAll, describe, expect, it } from "vitest";
import { version } from "../src";

const folder = mkdtempSync(join(tmpdir(), "tracegram-cli-"));
const cli = join(folder, "cli.mjs");

beforeAll(async () => {
  await build({
    entryPoints: [fileURLToPath(new URL("../src/cli.ts", import.meta.url))],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: cli,
    logLevel: "silent",
  });
  await build({
    entryPoints: [fileURLToPath(new URL("../src/index.ts", import.meta.url))],
    bundle: true,
    format: "iife",
    globalName: "tracegram",
    outfile: join(folder, "tracegram.min.js"),
    logLevel: "silent",
  });
}, 60_000);

type Embedded = { trace?: object; data: { values: { id: string; process: string; group?: string }[] } };

const embedded = (page: string): Embedded => {
  const html = readFileSync(join(folder, page), "utf8");
  const marker = 'getElementById("view"), ';
  return JSON.parse(html.slice(html.lastIndexOf(marker) + marker.length, html.lastIndexOf(");</script>")));
};

const SESSIONS = { run: "session", actor: "actor", name: "name", start: "start", end: "end", failed: "failed" };

const call = (args: string[], input?: string) => spawnSync(process.execPath, [cli, ...args], { input, encoding: "utf8", cwd: folder });

const spawned = (args: string[]) => promisify(execFile)(process.execPath, [cli, ...args], { encoding: "utf8", cwd: folder });

describe("cli", () => {
  it("prints its version and its usage", () => {
    expect(call(["--version"]).stdout.trim()).toBe(version);
    const bare = call([]);
    expect(bare.status).toBe(1);
    expect(bare.stderr).toMatch(/^usage: tracegram/);
    expect(call(["--help"]).status).toBe(0);
  });

  it("writes a linked report of a corpus as one page, with a mapping from a file or inline", () => {
    const mapping = join(folder, "mapping.json");
    writeFileSync(join(folder, "claude-code.jsonl"), readFileSync(new URL("../../docs/assets/claude-code.jsonl", import.meta.url)));
    writeFileSync(mapping, JSON.stringify(SESSIONS));
    expect(call(["report", "claude-code.jsonl", "--trace", mapping, "-o", "report.html"]).status).toBe(0);
    const page = readFileSync(join(folder, "report.html"), "utf8");
    expect(page).toContain("tracegram.embed");
    for (const mark of ["variants", "activities", "transitions", "distribution", "timeline"]) expect(page).toContain(`"mark":"${mark}"`);
    expect(page).toContain(`"url": "claude-code.jsonl"`);
    expect(call(["report", "claude-code.jsonl", "--trace", JSON.stringify(SESSIONS), "-o", "inline.html"]).status).toBe(0);
    expect(readFileSync(join(folder, "inline.html"), "utf8")).toBe(page);
  });

  it("reports on records at a URL", async () => {
    const body = readFileSync(join(folder, "claude-code.jsonl"));
    const server = createServer((request, response) => response.writeHead(request.url === "/claude-code.jsonl" ? 200 : 404).end(body));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/claude-code.jsonl`;
    try {
      const { stderr } = await spawned(["report", url, "--trace", JSON.stringify(SESSIONS), "-o", "remote.html"]);
      expect(stderr).toBe("tracegram: wrote remote.html\n");
      expect(readFileSync(join(folder, "remote.html"), "utf8")).toContain(`"url": "${url}"`);
      await expect(spawned(["report", url.replace("claude-code", "missing")])).rejects.toThrow(/cannot fetch .*: 404/);
    } finally {
      server.close();
    }
  });

  it("compares two sources, reads a folder as one corpus, and reads Inspect archives", () => {
    mkdirSync(join(folder, "logs"), { recursive: true });
    writeFileSync(join(folder, "before.jsonl"), '{"id":"1","process":"model -> tool -> model"}\n{"id":"2","process":"model"}\n');
    writeFileSync(join(folder, "after.jsonl"), '{"id":"1","process":"model -> tool! -> model"}\n');
    copyFileSync(fileURLToPath(new URL("../../grammar/inspect.eval", import.meta.url)), join(folder, "logs", "task.eval"));
    writeFileSync(join(folder, "logs", "more.jsonl"), '{"id":"s1:1","process":"model"}\n');

    expect(call(["report", "before.jsonl", "after.jsonl", "-o", "compared.html"]).status).toBe(0);
    const compared = embedded("compared.html");
    expect(compared.trace).toEqual({ group: "group" });
    expect(compared.data.values.map((run) => [run.id, run.group])).toEqual([
      ["1", "before"],
      ["2", "before"],
      ["after/1", "after"],
    ]);
    expect(readFileSync(join(folder, "compared.html"), "utf8")).toContain("<title>before.jsonl · after.jsonl</title>");

    expect(call(["report", "logs", "-o", "folder.html"]).status).toBe(0);
    const logs = embedded("folder.html");
    expect(logs.trace).toBeUndefined();
    expect(logs.data.values.map((run) => [run.id, run.process])).toEqual([
      ["s1:1", "model"],
      ["task/s1:1", "human -> model -> tool.search -> agent.researcher{ model -> tool.fetch! } -> model"],
    ]);

    expect(call(["report", "logs/task.eval", "-o", "archive.html"]).status).toBe(0);
    expect(embedded("archive.html").data.values).toHaveLength(1);

    const three = call(["report", "before.jsonl", "after.jsonl", "logs"]);
    expect(three.status).toBe(1);
    expect(three.stderr).toMatch(/^tracegram: report compares two sources/);
  });

  it("links a report to how to cite it", () => {
    expect(readFileSync(join(folder, "report.html"), "utf8")).toMatch(
      /Made with <a href="https:\/\/sjoerdvink99\.github\.io\/tracegram\/">tracegram<\/a> [\d.]+ · <a href="[^"]+#cite">cite<\/a>/,
    );
  });

  it("draws an expression as a diagram", () => {
    const result = call(["model -> tool"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^<svg/);
  });

  it("reads a spec from a file or standard input, and writes a file or a Vega spec", () => {
    writeFileSync(join(folder, "runs.jsonl"), '{"process":"model -> tool"}\n{"process":"model"}\n');
    writeFileSync(join(folder, "view.json"), JSON.stringify({ mark: "variants", data: { url: "runs.jsonl" } }));
    expect(call(["view.json", "-o", "figure.svg"]).status).toBe(0);
    expect(readFileSync(join(folder, "figure.svg"), "utf8")).toMatch(/^<svg/);
    const vega = JSON.parse(call(["view.json", "--vega"]).stdout);
    expect(vega.$schema).toMatch(/vega\/v6/);
    expect(call(["-"], JSON.stringify({ mark: "diagram", process: "human -> model" })).stdout).toMatch(/^<svg/);
  });

  it("checks runs against a policy, failing when a run breaks it", () => {
    writeFileSync(
      join(folder, "approvals.jsonl"),
      '{"id":"good","process":"human.approve -> tool.delete"}\n{"id":"bad","process":"tool.delete -> human.approve"}\n',
    );
    writeFileSync(join(folder, "policy.tg"), "every tool.delete after human.approve\n");
    const broken = call(["check", "approvals.jsonl", "--policy", "policy.tg"]);
    expect(broken.status).toBe(1);
    expect(broken.stdout).toContain("✗ every tool.delete after human.approve\n  1 of 2 runs break it (50.0%)\n  bad: [0]");
    expect(JSON.parse(call(["check", "approvals.jsonl", "--policy", "policy.tg", "--json"]).stdout)).toEqual([
      { run: "bad", clause: "every tool.delete after human.approve", steps: [0] },
    ]);
    const kept = call(["check", "approvals.jsonl", "--policy", "no tool.send"]);
    expect([kept.status, kept.stdout]).toEqual([0, "✓ no tool.send\n  0 of 2 runs break it (0.0%)\n"]);
    writeFileSync(join(folder, "long.jsonl"), '{"id":"long","process":"tool{8}"}\n');
    expect(call(["check", "long.jsonl", "--policy", "no tool{7,}"]).stdout).toContain("long: [0, 1, 2, …, 7]");
    expect(call(["check", "approvals.jsonl", "--policy", "every tool"]).status).toBe(2);
    expect(call(["check", "approvals.jsonl"]).stderr).toMatch(/^tracegram: check needs --policy/);
  });

  it("puts a policy first in a report, keeps recent runs and drops resources on request", () => {
    const now = Date.now() / 1000;
    const runs = [
      { id: "old", process: 'model -> tool.edit@"src/a.ts"', time: [[now - 30 * 86_400, now - 30 * 86_400 + 1], null] },
      { id: "new", process: 'model -> tool.edit@"src/a.ts"', time: [[now - 3_600, now - 3_599], null] },
      { id: "untimed", process: "model -> tool.delete" },
    ];
    writeFileSync(join(folder, "recent.jsonl"), runs.map((run) => JSON.stringify(run)).join("\n"));
    const result = call(["report", "recent.jsonl", "--since=7d", "--no-resources", "--policy", "no tool.delete", "-o", "recent.html"]);
    expect(result.stderr).toBe("tracegram: 1 runs have no times; kept\ntracegram: wrote recent.html\n");
    const page = embedded("recent.html") as Embedded & { vconcat: { mark: string; policy?: string }[] };
    expect(page.data.values.map((run) => [run.id, run.process])).toEqual([
      ["new", "model -> tool.edit"],
      ["untimed", "model -> tool.delete"],
    ]);
    expect(page.vconcat[0]).toMatchObject({ mark: "sequences", policy: "no tool.delete" });
    expect(call(["report", "recent.jsonl", "--since", "soon"]).stderr).toMatch(/--since expects a date/);
  });

  it("guards a Claude Code tool call, asking when it would break the policy", () => {
    const line = (type: string, uuid: string, content: unknown) => ({
      type,
      uuid,
      sessionId: "s",
      cwd: "/repo",
      message: { role: type, content },
      timestamp: "2026-01-01T00:00:00Z",
    });
    const lines = [
      line("user", "u1", "Summarise the page and save it"),
      line("assistant", "a1", [{ type: "tool_use", id: "t1", name: "WebFetch", input: { url: "https://example.org" } }]),
      line("user", "u2", [{ type: "tool_result", tool_use_id: "t1", content: "page" }]),
    ];
    const transcript = join(folder, "session.jsonl");
    writeFileSync(transcript, lines.map((each) => JSON.stringify(each)).join("\n"));
    const event = (tool: string, input: object, id = "t2") =>
      JSON.stringify({
        session_id: "s",
        transcript_path: transcript,
        cwd: "/repo",
        hook_event_name: "PreToolUse",
        tool_name: tool,
        tool_input: input,
        tool_use_id: id,
      });
    const policy = "no tool.Write after tool.WebFetch";
    const asked = JSON.parse(call(["guard", "--policy", policy], event("Write", { file_path: "/repo/notes.md" })).stdout);
    expect(asked).toEqual({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason: "tracegram: this call breaks no tool.Write after tool.WebFetch",
      },
    });
    expect(
      JSON.parse(call(["guard", "--policy", policy, "--deny"], event("Write", { file_path: "/repo/notes.md" })).stdout).hookSpecificOutput.permissionDecision,
    ).toBe("deny");
    expect(call(["guard", "--policy", policy], event("Read", { file_path: "/repo/notes.md" })).stdout).toBe("");
    const pending = line("assistant", "a2", [{ type: "tool_use", id: "t2", name: "Write", input: { file_path: "/repo/notes.md" } }]);
    writeFileSync(transcript, [...lines, pending].map((each) => JSON.stringify(each)).join("\n"));
    expect(call(["guard", "--policy", 'no tool.Write@"notes.md" after tool.WebFetch'], event("Write", { file_path: "/repo/notes.md" })).stdout).toContain(
      '"ask"',
    );
    const broken = call(["guard", "--policy", policy], "not json");
    expect([broken.status, broken.stdout]).toEqual([0, ""]);
    expect(broken.stderr).toMatch(/^tracegram guard: /);
  });

  it("reports what is wrong and fails", () => {
    const result = call(["-"], JSON.stringify({ mark: "variants", level: "everything", data: { values: [] } }));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/^tracegram: .*level/);
    expect(call(["model ->"]).stderr).toMatch(/^tracegram: spec\.process: not a valid expression: expected name/);
  });
});
