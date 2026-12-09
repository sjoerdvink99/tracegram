import layout from "../../grammar/report.json";
import { compile, embed, report, type Spec, type View } from "../src";
import { records } from "../src/standards/records";
import { ASSETS, served } from "./assets";

const TAU_BENCH = { url: `${ASSETS}tau-bench.jsonl` };
const CLAUDE_CODE = { url: `${ASSETS}claude-code.jsonl` };
const MAGENTIC_ONE = { url: `${ASSETS}magentic-one.jsonl` };
const SWE_AGENT = { url: `${ASSETS}swe-agent.jsonl` };
const MAST = { url: `${ASSETS}mast.jsonl` };
const AIRLINE = { run: "run", actor: "actor", name: "tool", failed: "failed", group: "model" };
const SESSIONS = { run: "session", actor: "actor", name: "name", resource: "file", start: "start", end: "end", failed: "failed" };
const CHANGE =
  "(tool.book_reservation | tool.cancel_reservation | tool.update_reservation_flights | tool.update_reservation_baggages | tool.update_reservation_passengers | tool.send_certificate)";
const TEAMS = { run: "task", step: "step", parent: "parent", actor: "actor", name: "name", failed: "failed" };

const EXAMPLES: Record<string, object> = {
  "GPT-4o and Claude 3.5 Sonnet on τ-bench, as a report": { data: TAU_BENCH, trace: AIRLINE, vconcat: layout.views },
  "28 Claude Code sessions, as a report": { data: CLAUDE_CODE, trace: SESSIONS, vconcat: [...layout.views, layout.timed] },
  "Where Magentic-One runs go wrong": { mark: "sequences", highlight: "_! -> ...", limit: 20, data: MAGENTIC_ONE, trace: TEAMS },
  "How Claude Code repairs a failed edit": {
    mark: "sequences",
    highlight: "tool.Edit@$f! -> model -> tool.Read@$f -> model -> tool.Edit@$f",
    data: CLAUDE_CODE,
    trace: SESSIONS,
  },
  "τ-bench runs that change a booking twice without asking": {
    mark: "sequences",
    limit: 30,
    policy: `no ${CHANGE} -> ~human* -> ${CHANGE}`,
    data: TAU_BENCH,
    trace: { run: "run", actor: "actor", name: "tool", failed: "failed", group: { field: "outcome", order: ["fail", "pass"] } },
  },
  "Where Magentic-One agents collide": {
    mark: "sequences",
    limit: 24,
    highlight: "model.plan -> ... -> model.plan",
    data: MAST,
    trace: { run: "run", actor: "actor", name: "name", failed: "failed", group: { field: "alignment", order: ["misaligned", "aligned"] } },
  },
  "How two models start a conversation": { mark: "icicle", level: "names", height: 260, data: TAU_BENCH, trace: AIRLINE },
  "Hand-offs in a Magentic-One team": { mark: "handoffs", transform: [{ filter: { field: "task", equal: "14" } }], data: MAGENTIC_ONE, trace: TEAMS },
  "What resolved SWE-agent runs do differently": {
    mark: "activities",
    limit: 12,
    data: SWE_AGENT,
    trace: { run: "run", actor: "actor", name: "tool", failed: "failed", group: "outcome" },
  },
  "A design as a railroad diagram": {
    mark: "diagram",
    process: "model.plan(=> task:text[]) -> agent.worker{ (model -> tool[])* -> model }[] -> model.synthesize",
  },
};

export const SPEC = "#spec=";
const PAUSE = 400;

type Item = Record<string, unknown>;

const role = <T extends HTMLElement>(root: HTMLElement, name: string) => root.querySelector(`[data-role="${name}"]`) as T;

const blob = (content: string, type: string) => URL.createObjectURL(new Blob([content], { type }));

function formatted(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function download(name: string, href: string): void {
  Object.assign(document.createElement("a"), { download: name, href }).click();
}

export function playground(root: HTMLElement, assets: string): Promise<void> {
  const [example, file, spec, view, status] = (["example", "file", "spec", "view", "status"] as const).map((name) => role(root, name));
  const [picker, input, editor] = [example as HTMLSelectElement, file as HTMLInputElement, spec as HTMLTextAreaElement];
  const files = new Map<string, unknown[]>();
  let shown: View | null = null;
  let drawing = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const resolved = (item: Item): Item => {
    const found = { ...item };
    const data = found.data as { url?: string; format?: string } | undefined;
    if (data?.url && files.has(data.url)) found.data = { values: files.get(data.url), ...(data.format ? { format: data.format } : {}) };
    for (const key of ["vconcat", "hconcat"]) if (Array.isArray(found[key])) found[key] = (found[key] as Item[]).map(resolved);
    if (typeof found.spec === "object" && found.spec !== null) found.spec = resolved(found.spec as Item);
    return found;
  };

  const current = (): Spec => served(resolved(JSON.parse(editor.value)), assets) as unknown as Spec;

  const tell = (message: string, failed = false) => {
    status.textContent = message;
    status.className = failed ? "tracegram-error" : "";
  };

  const draw = (): Promise<void> =>
    (drawing = drawing.then(async () => {
      shown?.destroy();
      shown = null;
      try {
        shown = await embed(view, { width: "container", ...current() } as Spec);
        tell(files.size ? "Your file is read in this browser and never leaves it." : "");
      } catch (error) {
        tell(error instanceof Error ? error.message : String(error), true);
      }
    }));

  const show = (value: object) => {
    editor.value = JSON.stringify(value, null, 2);
    return draw();
  };

  const open = async (chosen: File) => {
    const values = records(await chosen.text());
    files.set(chosen.name, values);
    picker.value = "";
    await show({ data: { url: chosen.name }, vconcat: report({ values }).vconcat });
  };

  const actions: Record<string, () => Promise<void>> = {
    async link() {
      history.replaceState(null, "", `${SPEC}${encodeURIComponent(JSON.stringify(JSON.parse(editor.value)))}`);
      await navigator.clipboard?.writeText(location.href);
      tell(files.size ? "Link copied. It holds the spec, not your file." : "Link copied.");
    },
    async svg() {
      if (shown) download("tracegram.svg", blob(await shown.toSVG(), "image/svg+xml"));
    },
    async png() {
      if (shown) download("tracegram.png", await shown.vega.toImageURL("png", 2));
    },
    async vega() {
      download("tracegram.vg.json", blob(JSON.stringify(compile(current()), null, 2), "application/json"));
    },
  };

  picker.append(new Option("Open a file of your own…", ""), ...Object.keys(EXAMPLES).map((name) => new Option(name, name)));
  picker.addEventListener("change", () => (picker.value ? void show(EXAMPLES[picker.value]) : input.click()));
  input.addEventListener("change", () => input.files?.[0] && void open(input.files[0]));
  root.addEventListener("dragover", (event) => event.preventDefault());
  root.addEventListener("drop", (event) => {
    event.preventDefault();
    const dropped = event.dataTransfer?.files[0];
    if (dropped) void open(dropped);
  });
  editor.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(draw, PAUSE);
  });
  root
    .querySelectorAll<HTMLButtonElement>("button[data-action]")
    .forEach((button) => button.addEventListener("click", () => void actions[button.dataset.action ?? ""]().catch((error) => tell(String(error), true))));

  if (location.hash.startsWith(SPEC)) {
    editor.value = formatted(decodeURIComponent(location.hash.slice(SPEC.length)));
    return draw();
  }
  const [first] = Object.keys(EXAMPLES);
  picker.value = first;
  return show(EXAMPLES[first]);
}
