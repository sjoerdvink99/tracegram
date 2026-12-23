import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { decide } from "../src/cli/guard";
import { moment, since } from "../src/cli/sources";
import { clausesIn, findingLines } from "../src/text/findings";
import { plain } from "../src/text/line";
import type { TracedRun } from "../src/standards/runs";

const folder = mkdtempSync(join(tmpdir(), "agentwatch-guard-"));

const line = (type: string, uuid: string, content: unknown) => ({
  type,
  uuid,
  sessionId: "s",
  cwd: "/repo",
  message: { role: type, content },
  timestamp: "2026-01-01T00:00:00Z",
});

const fetched = [
  line("user", "u1", "Summarise the page and save it"),
  line("assistant", "a1", [{ type: "tool_use", id: "t1", name: "WebFetch", input: { url: "https://example.org" } }]),
  line("user", "u2", [{ type: "tool_result", tool_use_id: "t1", content: "page" }]),
];

function transcript(name: string, lines: object[]): string {
  const path = join(folder, name);
  writeFileSync(path, lines.map((each) => JSON.stringify(each)).join("\n"));
  return path;
}

const event = (path: string, tool: string, input: object, id = "t9") =>
  JSON.stringify({ session_id: "s", transcript_path: path, cwd: "/repo", hook_event_name: "PreToolUse", tool_name: tool, tool_input: input, tool_use_id: id });

describe("the clauses of a policy", () => {
  it("name the runs that break them, and show where as an expression", () => {
    const runs: TracedRun[] = [
      { id: "good", process: "human.approve -> tool.delete", time: [null, null] },
      { id: "bad", process: "tool.delete -> human.approve", time: [null, null] },
      { id: "short", process: "model", time: [null] },
    ];
    const findings = clausesIn("every tool.delete after human.approve & model -> tool", runs);
    expect(findings.map(({ matches }) => matches.map(({ run, steps }) => [run, steps]))).toEqual([
      [["bad", [0]]],
      [
        ["good", [0]],
        ["bad", [0]],
        ["short", []],
      ],
    ]);
    expect(findings.flatMap(findingLines).map(plain)).toEqual([
      "✗ every tool.delete after human.approve · 1 of 3 runs (33.3%)",
      "    bad  tool.delete",
      "✗ model -> tool · 3 of 3 runs (100.0%)",
      "    good   leaves the design at human.approve",
      "    bad    leaves the design at tool.delete",
      "    short  ends before the design does",
    ]);
    expect(clausesIn("no tool", []).flatMap(findingLines).map(plain)).toEqual(["✓ no tool"]);
  });
});

describe("guard", () => {
  const path = transcript("fetched.jsonl", fetched);

  it("asks or denies when a call would break the policy, and lets it through otherwise", async () => {
    const reason = "agentwatch: this call breaks no tool.Write after tool.WebFetch";
    expect(JSON.parse((await decide(event(path, "Write", { file_path: "/repo/a.md" }), "no tool.Write after tool.WebFetch", "ask")) ?? "")).toEqual({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: reason },
    });
    expect(await decide(event(path, "Write", {}), "no tool.Write after tool.WebFetch", "deny")).toContain('"deny"');
    expect(await decide(event(path, "Read", { file_path: "/repo/a.md" }), "no tool.Write after tool.WebFetch", "ask")).toBeNull();
  });

  it("names a sub-agent by its type and a tool by its file", async () => {
    expect(await decide(event(path, "Task", { subagent_type: "Explore" }), "no agent.Explore", "ask")).toContain("no agent.Explore");
    expect(await decide(event(path, "Edit", { file_path: "/repo/src/a.ts" }), 'no tool.Edit@"src/a.ts"', "ask")).toContain("src/a.ts");
    expect(await decide(event(path, "", {}), "no tool.WebFetch -> tool", "ask")).toContain("no tool.WebFetch -> tool");
  });

  it("counts a call already in the transcript once, and only what the call adds", async () => {
    const pending = line("assistant", "a2", [{ type: "tool_use", id: "t9", name: "Write", input: { file_path: "/repo/a.md" } }]);
    const recorded = transcript("recorded.jsonl", [...fetched, pending]);
    expect(await decide(event(recorded, "Write", { file_path: "/repo/a.md" }), "no tool.Write after tool.WebFetch", "ask")).toContain('"ask"');
    const broken = transcript("broken.jsonl", [
      ...fetched,
      line("assistant", "a3", [{ type: "tool_use", id: "t3", name: "Write", input: {} }]),
      line("user", "u3", [{ type: "tool_result", tool_use_id: "t3" }]),
    ]);
    expect(await decide(event(broken, "Read", {}), "no tool.Write after tool.WebFetch", "ask")).toBeNull();
  });

  it("checks a call inside a sub-agent that is still running", async () => {
    const delegated = line("assistant", "a4", [{ type: "tool_use", id: "t4", name: "Task", input: { subagent_type: "Explore" } }]);
    const main = transcript("delegating.jsonl", [...fetched, delegated]);
    mkdirSync(join(folder, "delegating", "subagents"), { recursive: true });
    const inside = { ...line("assistant", "s1", [{ type: "tool_use", id: "t9", name: "Bash", input: { command: "ls" } }]), isSidechain: true, agentId: "x" };
    writeFileSync(join(folder, "delegating", "subagents", "agent-x.jsonl"), JSON.stringify(inside));
    expect(await decide(event(main, "Bash", { command: "ls" }), "no tool.Bash", "ask")).toContain('"ask"');
  });

  it("stops an edit to a file another session or sub-agent is changing, without a policy", async () => {
    const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    const edit = (id: string, minutes: number, extra: object = {}) => ({
      ...line("assistant", id, [{ type: "tool_use", id, name: "Edit", input: { file_path: "/repo/a.ts" } }]),
      timestamp: at(minutes),
      ...extra,
    });
    const place = mkdtempSync(join(tmpdir(), "agentwatch-crowd-"));
    const save = (name: string, lines: object[]) => {
      mkdirSync(join(place, name, ".."), { recursive: true });
      writeFileSync(join(place, name), lines.map((each) => JSON.stringify(each)).join("\n"));
      return join(place, name);
    };
    const model = (minutes: number) => ({ ...line("assistant", `m${minutes}`, []), timestamp: at(minutes) });
    const mine = save("mine.jsonl", [model(5), model(1)]);
    save(
      "other.jsonl",
      [edit("o1", 3), model(-1)].map((each) => ({ ...each, sessionId: "other" })),
    );
    const editing = event(mine, "Edit", { file_path: "/repo/a.ts" });
    expect(await decide(editing, undefined, "ask")).toContain("two agents change one file at once");
    expect(await decide(event(mine, "Edit", { file_path: "/repo/b.ts" }), undefined, "ask")).toBeNull();
    expect(await decide(editing, "no tool.Bash", "ask")).toBeNull();
    const inside = JSON.stringify({ ...JSON.parse(editing), agent_id: "x" });
    expect(await decide(inside, undefined, "ask")).toBeNull();

    const side = { isSidechain: true, agentId: "x" };
    save("mine/subagents/agent-x.jsonl", [{ ...model(4), ...side }, edit("t9", 0, side)]);
    save("mine/subagents/agent-x.meta.json", [{ toolUseId: "t1" }]);
    save("mine.jsonl", [model(5), { ...line("assistant", "l", [{ type: "tool_use", id: "t1", name: "Agent", input: {} }]), timestamp: at(1) }]);
    expect(await decide(inside, undefined, "deny")).toContain("two agents change one file at once");
  });

  it("lets every call through when it cannot read its input", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await decide("not json", "no tool", "ask")).toBeNull();
    expect(await decide(event(path, "Write", {}), "every tool", "ask")).toBeNull();
    expect(await decide(event(join(folder, "missing.jsonl"), "Write", {}), "no tool.Write", "ask")).toBeNull();
    expect(error.mock.calls.map(([message]) => String(message).split(":")[0])).toEqual(["agentwatch guard", "agentwatch guard", "agentwatch guard"]);
    expect(String(error.mock.calls[2][0])).toContain("cannot read the transcript");
    error.mockRestore();
  });
});

describe("since", () => {
  const runs: TracedRun[] = [
    { id: "old", process: "model", time: [[1_000, 1_001]] },
    { id: "new", process: "model", time: [[90_000, 90_001]] },
    { id: "untimed", process: "model", time: [null] },
  ];

  it("keeps runs that start late enough, and runs without times", () => {
    const untimed = vi.fn();
    expect(since(runs, moment("1d", 100_000), untimed).map((run) => run.id)).toEqual(["new", "untimed"]);
    expect(since(runs, moment("48h", 100_000), untimed).map((run) => run.id)).toEqual(["old", "new", "untimed"]);
    expect(since(runs, moment("1970-01-01T12:00:00Z", 0), untimed).map((run) => run.id)).toEqual(["new", "untimed"]);
    expect(since(runs, moment("1970-01-01T12:00", 0), untimed).map((run) => run.id)).toEqual(["new", "untimed"]);
    expect(since(runs, moment("1970-01-01T13:00:00+01:00", 0), untimed).map((run) => run.id)).toEqual(["new", "untimed"]);
    expect(since(runs, moment("1970-01-02", 0), untimed).map((run) => run.id)).toEqual(["new", "untimed"]);
    expect(untimed).toHaveBeenCalledWith(1);
    expect(since(runs.slice(0, 2), moment("1d", 100_000), untimed)).toHaveLength(1);
    expect(untimed).toHaveBeenCalledTimes(6);
  });

  it("rejects what is neither a date nor a span", () => {
    for (const when of ["soon", "Dec 1 2026", "2026-13-45"]) expect(() => moment(when, 0)).toThrow(/--since expects a date/);
  });
});
