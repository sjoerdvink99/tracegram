import { steps } from "../grammar/ast";
import { trace } from "../grammar/trace";
import { padded, plural, short, span, width, type Line } from "./line";
import { latest } from "./names";
import { scene, type Subject } from "./scene";
import { isIdle, state, type Shown } from "./screen";

export type Agent = { shown: Shown; subject: Subject };

const [PROJECT, SESSION, STATE, COUNT, FAILED] = [18, 10, 22, 7, 8];
const FEWEST = 10;
const MARGIN = 2;
const NONE: Line[] = [[span("No agents yet.", "strong")], [span("Start Claude Code or Codex anywhere, and it shows up here.", "muted")]];

export function agents(found: Agent[], columns: number, now: number, selected: number | null = null): Line[] {
  if (!found.length) return NONE;
  const room = Math.max(FEWEST, columns - PROJECT - SESSION - STATE - COUNT - FAILED - 2 * MARGIN);
  const active = found.filter(({ shown }) => !isIdle(shown, now));
  return [
    [span(plural(active.length, "agent"), "strong"), span(` active · ${found.length - active.length} idle`, "muted")],
    [],
    heading(room),
    ...found.map((agent, index) => row(agent, room, now, index === selected)),
    ...warnings(active, columns),
  ];
}

const heading = (room: number): Line => [
  span(
    `${" ".repeat(MARGIN)}${"project".padEnd(PROJECT)}${"session".padEnd(SESSION)}${"now".padEnd(STATE)}${"latest prompt".padEnd(room + MARGIN)}${"steps".padStart(COUNT)}${"failed".padStart(FAILED)}`,
    "muted",
  ),
];

function row({ shown, subject }: Agent, room: number, now: number, isSelected: boolean): Line {
  const process = trace(subject.run.process);
  const all = steps(process);
  const failed = all.filter(([step]) => step.failed).length;
  const done = latest(process, room);
  const doing = state(shown, scene(subject, room, null).doing, now);
  return [
    span(isSelected ? "›" : " ", "strong"),
    span(" "),
    { ...span(padded(shown.project, PROJECT - 1), "strong"), ...(isSelected ? { marked: true } : {}) },
    span(` ${padded(short(shown.name), SESSION - 1)} `, "muted"),
    { ...doing, text: `${padded(doing.text, STATE - 1)} ` },
    ...done,
    span(" ".repeat(room + MARGIN - width(done))),
    span(all.length.toLocaleString("en-US").padStart(COUNT)),
    span((failed ? String(failed) : "").padStart(FAILED), "fail"),
  ];
}

function warnings(active: Agent[], columns: number): Line[] {
  const found = active.flatMap(({ shown, subject }) =>
    scene(subject, columns, null)
      .patterns.filter(({ together }) => together)
      .map(({ name }): Line => [span("✗ ", "fail"), span(name, "strong"), span(` · ${shown.project} · ${short(shown.name)}`, "muted")]),
  );
  return found.length ? [[], ...found] : [];
}
