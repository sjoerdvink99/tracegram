import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import cases from "../grammar/standards.json";
import { corpus } from "../src/cli/corpus";
import { files, isFolder, isUrl, label, records, runs, unique } from "../src/cli/sources";

const ARCHIVE = fileURLToPath(new URL("../grammar/inspect.eval", import.meta.url));
const lines = (path: string, items: object[]) => writeFileSync(path, items.map((item) => JSON.stringify(item)).join("\n"));

let messages = 0;

const claude = (type: "user" | "assistant", content: unknown, extra: object = {}) => ({
  type,
  sessionId: "s",
  uuid: String((messages += 1)),
  timestamp: "2026-11-25T10:00:00Z",
  message: { role: type, content },
  isSidechain: false,
  ...extra,
});

describe("files", () => {
  it("reads the samples of an Inspect archive as Python does", async () => {
    const inspect = cases.find((each) => each.reader === "inspect");
    expect((await runs(ARCHIVE)).map((run) => [run.id, run.process])).toEqual([["s1:1", inspect?.expected]]);
    expect(await records(ARCHIVE)).toHaveLength(1);
  });

  it("reads an empty file as no records", async () => {
    const empty = join(mkdtempSync(join(tmpdir(), "agentwatch-files-")), "empty.jsonl");
    writeFileSync(empty, "");
    expect(await records(empty)).toEqual([]);
  });

  it("reads a URL as it reads a file, archives included, and says when it cannot", async () => {
    const served = new Map([
      ["/runs.jsonl", Buffer.from('{"id":"1","process":"model -> tool"}\n')],
      ["/task.eval", readFileSync(ARCHIVE)],
    ]);
    const server = createServer((request, response) => {
      const body = served.get(request.url ?? "");
      response.writeHead(body ? 200 : 404).end(body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      expect(isUrl(root) && !isUrl("runs.jsonl")).toBe(true);
      expect((await runs(`${root}/runs.jsonl`)).map((run) => run.process)).toEqual(["model -> tool"]);
      expect(await records(`${root}/task.eval`)).toHaveLength(1);
      await expect(records(`${root}/missing.jsonl`)).rejects.toThrow(/cannot fetch .*missing\.jsonl: 404/);
    } finally {
      server.close();
    }
  });

  it("reads a Claude Code session with the sub-agent sessions beside it", async () => {
    const folder = mkdtempSync(join(tmpdir(), "agentwatch-files-"));
    const task = { type: "tool_use", id: "t1", name: "Task", input: { subagent_type: "Explore" } };
    lines(join(folder, "s.jsonl"), [
      claude("user", "Look around."),
      claude("assistant", [task]),
      claude("user", [{ type: "tool_result", tool_use_id: "t1" }], { toolUseResult: { agentId: "a1" } }),
    ]);
    mkdirSync(join(folder, "s", "subagents"), { recursive: true });
    const side = { isSidechain: true, agentId: "a1" };
    lines(join(folder, "s", "subagents", "agent-a1.jsonl"), [
      claude("user", "Look around.", side),
      claude("assistant", [{ type: "tool_use", id: "g", name: "Glob", input: {} }], side),
      claude("user", [{ type: "tool_result", tool_use_id: "g" }], side),
    ]);
    const [run] = await runs(join(folder, "s.jsonl"));
    expect(run.process).toBe("human -> model -> agent.Explore{ model -> tool.Glob }");
    expect(files(folder)).toEqual([join(folder, "s.jsonl")]);
  });

  it("lists the traces of a folder, and keeps the ids of its files apart", async () => {
    const folder = mkdtempSync(join(tmpdir(), "agentwatch-files-"));
    mkdirSync(join(folder, "nested"));
    writeFileSync(join(folder, "a.jsonl"), '{"id":"1","process":"model -> tool"}');
    writeFileSync(join(folder, "nested", "b.json"), '{"id":"1","process":"model"}');
    writeFileSync(join(folder, "notes.txt"), '{"id":"2","process":"tool"}');
    expect(isFolder(folder) && !isFolder(join(folder, "a.jsonl"))).toBe(true);
    expect(files(folder)).toEqual([join(folder, "a.jsonl"), join(folder, "nested", "b.json")]);
    const { runs: found } = await corpus({ sources: [folder] });
    expect(found.map((run) => [run.id, run.process])).toEqual([
      ["1", "model -> tool"],
      ["b/1", "model"],
    ]);
  });

  it("names a source after its file or folder", () => {
    expect([label("runs/before.jsonl"), label("logs/"), label("trace.eval")]).toEqual(["before", "logs", "trace"]);
    const earlier = [{ id: "1", process: "model", time: [null] }];
    expect(unique(earlier, [...earlier, { id: "2", process: "tool", time: [null] }], "b").map((run) => run.id)).toEqual(["b/1", "2"]);
  });
});
