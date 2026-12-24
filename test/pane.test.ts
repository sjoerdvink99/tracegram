import type { Element, Engine, On, PaneEvent } from "claude-code";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { follow, type Files } from "../src/pane/transcript";

type Drawn = { type: string; props: Record<string, unknown>; children: (Drawn | string)[] };
type Handler = ($: Engine, event: unknown, next: (event: unknown) => Promise<unknown>) => unknown;

const message = (type: "user" | "assistant", content: unknown, extra: object = {}) =>
  JSON.stringify({ type, sessionId: "s", timestamp: "2026-12-01T10:00:00Z", message: { role: type, content }, ...extra }) + "\n";
const called = (id: string, name: string, input = {}) => message("assistant", [{ type: "tool_use", id, name, input }]);
const returned = (id: string, failed = false) => message("user", [{ type: "tool_result", tool_use_id: id, is_error: failed, content: "é" }]);

const disk = new Map<string, Buffer>();
const save = (path: string, text: string) => disk.set(path, Buffer.from(text));

const stat = async (path: string) => {
  const found = disk.get(path);
  if (!found) throw new Error("missing");
  return { size: found.length, mtimeMs: 5 };
};

const files: Files = {
  stat,
  list: async (folder) => {
    const names = [...disk.keys()].filter((path) => path.startsWith(`${folder}/`)).map((path) => path.slice(folder.length + 1));
    if (!names.length) throw new Error("missing");
    return names;
  },
  read: async (path, offset, length) => new Uint8Array(disk.get(path)?.subarray(offset, offset + length) ?? []),
};

beforeEach(() => disk.clear());

describe("following a transcript", () => {
  it("reads what is appended, whole lines only, and starts over when the file shrinks", async () => {
    const [first, second] = [message("user", "gö"), called("t1", "Read")];
    save("/p/s.jsonl", first + second.slice(0, 20));
    const advance = follow(files, "/p/s.jsonl");
    expect(await advance()).toMatchObject({ subject: { run: { process: "human" } }, modified: 5 });
    const { subject } = await advance();
    expect((await advance()).subject).toBe(subject);
    save("/p/s.jsonl", first + second);
    expect((await advance()).subject?.run.process).toBe("human -> model -> tool.Read");
    save("/p/s.jsonl", first);
    expect((await advance()).subject?.run.process).toBe("human");
  });

  it("stops at a read that returns nothing", async () => {
    save("/p/s.jsonl", message("user", "go"));
    expect((await follow({ ...files, read: async () => new Uint8Array() }, "/p/s.jsonl")()).subject).toBeNull();
  });

  it("shows what a sub-agent does while it still runs", async () => {
    save("/p/s.jsonl", message("user", "go") + called("t1", "Agent"));
    const advance = follow(files, "/p/s.jsonl");
    expect((await advance()).subject?.run.process).toBe("human -> model -> agent");
    const side = { isSidechain: true, agentId: "a" };
    save("/p/s/subagents/agent-a.jsonl", message("assistant", [{ type: "tool_use", id: "t2", name: "Grep", input: {} }], side));
    save("/p/s/subagents/agent-a.meta.json", '{"toolUseId":"t1"}');
    expect((await advance()).subject?.run.process).toBe("human -> model -> agent{ model -> tool.Grep }");
  });

  it("knows the sessions beside it", async () => {
    save("/p/s.jsonl", message("user", "go"));
    save("/p/other.jsonl", message("user", "go", { sessionId: "other" }));
    expect((await follow(files, "/p/s.jsonl")()).subject?.others.map(({ id }) => id)).toEqual(["other"]);
  });

  it("outlives a session beside it that cannot be read", async () => {
    save("/p/s.jsonl", message("user", "go"));
    save("/p/other.jsonl", message("user", "go", { sessionId: "other" }));
    const advance = follow(files, "/p/s.jsonl");
    await advance();
    disk.delete("/p/other.jsonl");
    expect((await advance()).subject).toMatchObject({ run: { process: "human" }, others: [] });
    const list = async (folder: string) => Promise.reject(new Error(folder));
    expect((await follow({ ...files, list }, "/p/s.jsonl")()).subject?.run.process).toBe("human");
  });
});

describe("the pane", () => {
  const handlers = new Map<string, Handler>();
  const ticks: (() => void)[] = [];
  const cancel = vi.fn();
  const invalidate = vi.fn();
  const open = vi.fn(async () => ({}));
  const command = vi.fn(async () => ({}));
  let transcriptPath = "/p/s.jsonl";

  const $: Engine = {
    session: { info: async () => ({ transcriptPath }), root: async () => "/work/app" },
    fs: {
      stat,
      list: async (folder) => (await files.list(folder)).map((name) => ({ name })),
      read: async (path, { offset, length }) => ({ base64: Buffer.from(await files.read(path, offset, length)).toString("base64") }),
    },
    clock: {
      now: async () => 10,
      every: (_, tick) => {
        ticks.push(tick);
        return { cancel };
      },
    },
    command: { register: command },
    ui: { open, invalidate, resolve: () => ({ Box: "Box", Text: "Text", Button: "Button", Input: "Input" }) as unknown as ReturnType<Engine["ui"]["resolve"]> },
  };

  const raise = async (name: string, event: unknown = {}) => handlers.get(name)?.($, event, async (passed) => passed);
  const event: PaneEvent = { props: { bodyColumns: 50, scroll: { bodyRows: 10 } } };
  const render = async () => (await raise("ui.render", event)) as Drawn;
  const words = (node: Drawn | string): string => (typeof node === "string" ? node : node.children.map(words).join(""));
  const settled = async () => {
    invalidate.mockClear();
    ticks.at(-1)?.();
    await vi.waitFor(() => expect(invalidate).toHaveBeenCalled());
    return render();
  };
  const of = (tree: Drawn, type: string) => tree.children.filter((child): child is Drawn => typeof child !== "string" && child.type === type);

  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubGlobal(
      "h",
      (type: string, props: object | null, ...children: unknown[]) => ({ type, props: props ?? {}, children: children.flat(Infinity) }) as unknown as Element,
    );
    vi.stubGlobal("Uint8Array", Object.assign(Uint8Array, { fromBase64: (text: string) => new Uint8Array(Buffer.from(text, "base64")) }));
    transcriptPath = "/p/s.jsonl";
    handlers.clear();
    const { register } = await import("../src/pane/register");
    register(((name: string, ...rest: unknown[]) => handlers.set(name, rest.at(-1) as Handler)) as On);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("opens on /agentwatch and draws the session as it grows", async () => {
    save("/p/s.jsonl", message("user", "go"));
    expect(await raise("session.start", { cwd: "/" })).toEqual({ cwd: "/" });
    expect(command).toHaveBeenCalledWith(expect.objectContaining({ name: "agentwatch" }));
    await raise("command.run", { args: "" });
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: "agentwatch" }));
    expect(words(await render())).toContain("Waiting for an agent.");
    expect(words(await settled())).toContain("app · s · ● thinking");
    save("/p/s.jsonl", message("user", "go") + called("t1", "Read"));
    expect(words(await settled())).toMatch(/❯ 1 +Read/);
    expect(ticks).toHaveLength(1);
  });

  it("finds a pattern from the command, the field and a button", async () => {
    const tests = { command: "npm test" };
    save("/p/s.jsonl", [message("user", "go"), called("t1", "Bash", tests), returned("t1", true), called("t2", "Bash", tests), returned("t2", true)].join(""));
    await raise("command.run", { args: " tool! " });
    await render();
    const searched = await settled();
    expect(words(searched)).toContain("tool!  2 found");
    const [button, form] = of(searched, "Button");
    expect(words(form)).toBe("show the grammar");
    (form.props.onPress as () => void)();
    expect(words(await render())).toContain('tool.Bash@"npm test"!');
    expect(words(button)).toBe("repeats what just failed ×1");
    (button.props.onPress as () => void)();
    expect(words(of(await render(), "Button")[0])).toBe("repeats what just failed ×1 (shown)");
    const [field] = of(await render(), "Input");
    (field.props.onSubmit as (text: string) => void)("human");
    expect(words(await render())).toContain("human  1 found");
    (field.props.onSubmit as (text: string) => void)("  ");
    expect(words(await render())).not.toContain("found");
  });

  it("scrolls its own rows, and stops reading once closed", async () => {
    expect(await raise("ui.scroll", { by: -1 })).toEqual({});
    save("/p/s.jsonl", Array.from({ length: 30 }, (_, index) => called(`t${index}`, `T${index}`) + returned(`t${index}`)).join(""));
    await render();
    await settled();
    (of(await render(), "Button")[0].props.onPress as () => void)();
    expect(words(await render())).toContain("-> tool.T29");
    await raise("ui.scroll", { by: -50 });
    expect(words(await render())).not.toContain("-> tool.T29");
    expect(await raise("ui.close", { id: "agentwatch" })).toEqual({ id: "agentwatch" });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("keeps waiting without a transcript, or one it cannot read", async () => {
    transcriptPath = "";
    await render();
    expect(words(await settled())).toContain("Waiting");
    transcriptPath = "/p/missing.jsonl";
    expect(words(await settled())).toContain("Waiting");
  });
});
