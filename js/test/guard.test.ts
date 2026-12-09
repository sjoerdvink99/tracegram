import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { since } from "../src/files";
import { checked, guard } from "../src/guard";
import type { TracedRun } from "../src";

const folder = mkdtempSync(join(tmpdir(), "tracegram-guard-"));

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

describe("checked", () => {
  it("counts the runs that break each clause, with the steps where they do", () => {
    const runs: TracedRun[] = [
      { id: "good", process: "human.approve -> tool.delete", time: [null, null] },
      { id: "bad", process: "tool.delete -> human.approve", time: [null, null] },
      { id: "short", process: "model", time: [null] },
    ];
    const { violations, summary } = checked(runs, "every tool.delete after human.approve & model -> tool");
    expect(violations).toEqual([
      { run: "good", clause: "model -> tool", steps: [0] },
      { run: "bad", clause: "every tool.delete after human.approve", steps: [0] },
      { run: "bad", clause: "model -> tool", steps: [0] },
      { run: "short", clause: "model -> tool", steps: [] },
    ]);
    expect(summary).toContain("✗ model -> tool\n  3 of 3 runs break it (100.0%)\n  good: [0]\n  bad: [0]\n  short: ends before the design does");
    expect(checked([], "no tool").summary).toBe("✓ no tool\n  0 of 0 runs break it (0.0%)");
  });
});

describe("guard", () => {
  const path = transcript("fetched.jsonl", fetched);

  it("asks or denies when a call would break the policy, and lets it through otherwise", async () => {
    const reason = "tracegram: this call breaks no tool.Write after tool.WebFetch";
    expect(JSON.parse((await guard(event(path, "Write", { file_path: "/repo/a.md" }), "no tool.Write after tool.WebFetch", "ask")) ?? "")).toEqual({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: reason },
    });
    expect(await guard(event(path, "Write", {}), "no tool.Write after tool.WebFetch", "deny")).toContain('"deny"');
    expect(await guard(event(path, "Read", { file_path: "/repo/a.md" }), "no tool.Write after tool.WebFetch", "ask")).toBeNull();
  });

  it("names a sub-agent by its type and a tool by its file", async () => {
    expect(await guard(event(path, "Task", { subagent_type: "Explore" }), "no agent.Explore", "ask")).toContain("no agent.Explore");
    expect(await guard(event(path, "Edit", { file_path: "/repo/src/a.ts" }), 'no tool.Edit@"src/a.ts"', "ask")).toContain("src/a.ts");
    expect(await guard(event(path, "", {}), "no tool.WebFetch -> tool", "ask")).toContain("no tool.WebFetch -> tool");
  });

  it("counts a call already in the transcript once, and only what the call adds", async () => {
    const pending = line("assistant", "a2", [{ type: "tool_use", id: "t9", name: "Write", input: { file_path: "/repo/a.md" } }]);
    const recorded = transcript("recorded.jsonl", [...fetched, pending]);
    expect(await guard(event(recorded, "Write", { file_path: "/repo/a.md" }), "no tool.Write after tool.WebFetch", "ask")).toContain('"ask"');
    const broken = transcript("broken.jsonl", [
      ...fetched,
      line("assistant", "a3", [{ type: "tool_use", id: "t3", name: "Write", input: {} }]),
      line("user", "u3", [{ type: "tool_result", tool_use_id: "t3" }]),
    ]);
    expect(await guard(event(broken, "Read", {}), "no tool.Write after tool.WebFetch", "ask")).toBeNull();
  });

  it("checks a call inside a sub-agent that is still running", async () => {
    const delegated = line("assistant", "a4", [{ type: "tool_use", id: "t4", name: "Task", input: { subagent_type: "Explore" } }]);
    const main = transcript("delegating.jsonl", [...fetched, delegated]);
    mkdirSync(join(folder, "delegating", "subagents"), { recursive: true });
    const inside = { ...line("assistant", "s1", [{ type: "tool_use", id: "t9", name: "Bash", input: { command: "ls" } }]), isSidechain: true, agentId: "x" };
    writeFileSync(join(folder, "delegating", "subagents", "agent-x.jsonl"), JSON.stringify(inside));
    expect(await guard(event(main, "Bash", { command: "ls" }), "no tool.Bash", "ask")).toContain('"ask"');
  });

  it("lets every call through when it cannot read its input", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await guard("not json", "no tool", "ask")).toBeNull();
    expect(await guard(event(path, "Write", {}), "every tool", "ask")).toBeNull();
    expect(await guard(event(join(folder, "missing.jsonl"), "Write", {}), "no tool.Write", "ask")).toBeNull();
    expect(error.mock.calls.map(([message]) => String(message).split(":")[0])).toEqual(["tracegram guard", "tracegram guard", "tracegram guard"]);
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
    expect(since(runs, "1d", 100_000, untimed).map((run) => run.id)).toEqual(["new", "untimed"]);
    expect(since(runs, "48h", 100_000, untimed).map((run) => run.id)).toEqual(["old", "new", "untimed"]);
    expect(since(runs, "1970-01-01T12:00:00Z", 0, untimed).map((run) => run.id)).toEqual(["new", "untimed"]);
    expect(since(runs, "1970-01-01T12:00", 0, untimed).map((run) => run.id)).toEqual(["new", "untimed"]);
    expect(since(runs, "1970-01-01T13:00:00+01:00", 0, untimed).map((run) => run.id)).toEqual(["new", "untimed"]);
    expect(since(runs, "1970-01-02", 0, untimed).map((run) => run.id)).toEqual(["new", "untimed"]);
    expect(untimed).toHaveBeenCalledWith(1);
    expect(since(runs.slice(0, 2), "1d", 100_000, untimed)).toHaveLength(1);
    expect(untimed).toHaveBeenCalledTimes(6);
  });

  it("rejects what is neither a date nor a span", () => {
    for (const when of ["soon", "Dec 1 2026", "2026-13-45"]) expect(() => since(runs, when, 0, () => undefined)).toThrow(/--since expects a date/);
  });
});
