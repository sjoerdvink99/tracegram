import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { build } from "esbuild";
import { version } from "../package.json";

const folder = realpathSync(mkdtempSync(join(tmpdir(), "agentwatch-cli-")));
const cli = join(folder, "cli", "main.js");
const home = join(folder, "home");
const project = join(folder, "project");

const ENVIRONMENT = { ...process.env, HOME: home, CLAUDE_CONFIG_DIR: join(home, ".claude"), CODEX_HOME: join(home, ".codex") };

beforeAll(async () => {
  writeFileSync(join(folder, "package.json"), '{"type":"module"}');
  await build({
    entryPoints: [fileURLToPath(new URL("../src/cli/main.ts", import.meta.url))],
    outdir: join(folder, "cli"),
    bundle: true,
    splitting: true,
    format: "esm",
    platform: "node",
  });
});

const call = (args: string[], input?: string, cwd = folder) => spawnSync(process.execPath, [cli, ...args], { input, encoding: "utf8", cwd, env: ENVIRONMENT });

describe("cli", () => {
  it("prints its version and its usage", () => {
    expect(call(["--version"]).stdout.trim()).toBe(version);
    expect(call(["--help"]).stdout).toMatch(/^agentwatch: see what your agents do/);
    expect(call(["stats", "--nope"]).stderr).toMatch(/^agentwatch: Unknown option '--nope'/);
  });

  it("checks runs against a policy, failing when a run breaks it", () => {
    writeFileSync(
      join(folder, "approvals.jsonl"),
      '{"id":"good","process":"human.approve -> tool.delete"}\n{"id":"bad","process":"tool.delete -> human.approve"}\n',
    );
    writeFileSync(join(folder, "policy.tg"), "every tool.delete after human.approve\n");
    const broken = call(["check", "approvals.jsonl", "--policy", "policy.tg"]);
    expect(broken.status).toBe(1);
    expect(broken.stdout).toContain("✗ every tool.delete after human.approve · 1 of 2 runs (50.0%)\n    bad  tool.delete");
    expect(JSON.parse(call(["check", "approvals.jsonl", "--policy", "policy.tg", "--json"]).stdout)).toEqual([
      { clause: "every tool.delete after human.approve", run: "bad", at: "", text: "tool.delete", steps: [0] },
    ]);
    const kept = call(["check", "approvals.jsonl", "--policy", "no tool.send"]);
    expect([kept.status, kept.stdout]).toEqual([0, "✓ no tool.send\n"]);
    writeFileSync(join(folder, "long.jsonl"), '{"id":"long","process":"tool{8}"}\n');
    expect(call(["check", "long.jsonl", "--policy", "no tool{7,}"]).stdout).toContain("long  tool{8}");
    expect(call(["check", "approvals.jsonl", "--policy", "every tool"]).status).toBe(2);
    expect(call(["check", "approvals.jsonl"]).stdout).toContain("✓ repeats what just failed");
    expect(call(["find", "tool.delete", "approvals.jsonl"]).stdout).toBe("good  tool.delete\nbad   tool.delete\n2 matches in 2 of 2 runs\n");
    expect(call(["find", "modle", "approvals.jsonl"]).status).toBe(2);
    expect(call(["guard"], "{}").stderr).toMatch(/^agentwatch guard: cannot read the transcript/);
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
        permissionDecisionReason: "agentwatch: this call breaks no tool.Write after tool.WebFetch",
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
    expect(broken.stderr).toMatch(/^agentwatch guard: /);
  });

  it("finds the sessions of a folder by itself, from a subfolder too", () => {
    const session = (cwd: string, tool: string, failed: boolean) =>
      [
        { type: "user", sessionId: tool, cwd, timestamp: "2026-12-01T10:00:00Z", message: { role: "user", content: "go" } },
        {
          type: "assistant",
          sessionId: tool,
          timestamp: "2026-12-01T10:00:02Z",
          message: { role: "assistant", content: [{ type: "tool_use", id: "t", name: tool, input: {} }] },
        },
        {
          type: "user",
          sessionId: tool,
          timestamp: "2026-12-01T10:00:05Z",
          message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t", is_error: failed, content: "" }] },
        },
      ]
        .map((line) => JSON.stringify(line))
        .join("\n");
    expect(call(["stats"], undefined, home.replace("home", "")).stderr).toMatch(/^agentwatch: no Claude Code or Codex sessions of this folder/);
    const recorded = join(home, ".claude", "projects", project.replace(/[^A-Za-z0-9]/g, "-"));
    const codex = join(home, ".codex", "sessions", "2026");
    for (const path of [join(project, "deep"), recorded, codex]) mkdirSync(path, { recursive: true });
    writeFileSync(join(recorded, "one.jsonl"), session(project, "Read", false));
    writeFileSync(join(recorded, "two.jsonl"), session(project, "Bash", true));
    writeFileSync(
      join(codex, "rollout.jsonl"),
      [
        { type: "session_meta", payload: { id: "c", cwd: project } },
        { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "go" }] } },
      ]
        .map((line) => JSON.stringify(line))
        .join("\n"),
    );
    utimesSync(join(recorded, "one.jsonl"), 1, 1);
    utimesSync(join(codex, "rollout.jsonl"), 2, 2);
    const stats = call(["stats"], undefined, join(project, "deep"));
    expect(stats.stdout).toMatch(/^3 runs · \d+ steps/);
    expect(stats.stdout).toMatch(/tool\.Bash .* 1 +100\.0% +3\.0s/);
    expect(call([], undefined, project).stdout).toMatch(/❯ 1 +Bash ✗/);
    const live = call(["--grammar"], undefined, project);
    expect(live.stdout).toMatch(/^project · two · (idle|●)/);
    expect(live.stdout).toContain("human\n-> model -> tool.Bash!");
    expect(live.stdout).not.toContain("\u001b[");
    expect(call([], undefined, folder).stdout).toContain("project · two");
    expect(call(["live", "nowhere"]).stderr).toBe("agentwatch: no such session, file or folder: nowhere\n");
    expect(call(["live", "a", "b"]).stderr).toBe("agentwatch: live follows one file or folder\n");
  });

  it("reports what is wrong and fails", () => {
    const unknown = call(["draw"]);
    expect([unknown.status, unknown.stderr]).toEqual([1, 'agentwatch: unknown command "draw", expected one of live, agents, stats, find, check, guard\n']);
    expect(call(["stats", "--trace", '{"actor":3}']).stderr).toBe("agentwatch: trace.actor: expected a field name, found number\n");
  });
});
