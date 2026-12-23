import { append, remember } from "../collections";
import { steps, type Step } from "../grammar/ast";
import { trace } from "../grammar/trace";
import { isShell } from "../standards/commands";
import { run, type TracedRun } from "../standards/runs";
import { timedParallel, timedSequence, timedStep } from "../standards/timed";
import { short } from "./line";

type Meeting = { runs: string[]; trace: TracedRun };

type Moment = [start: number, end: number];
type Touch = { step: Step; at: Moment };
type Agent = { run: string; name: string | null; parent: Agent | null };
type Shift = { agent: Agent; from: number; to: number; touches: Touch[] };
type Visit = Touch & { agent: Agent };

export function together(runs: TracedRun[]): Meeting[] {
  const files = new Map<string, Shift[]>();
  for (const shift of runs.flatMap(shifts)) for (const file of new Set(shift.touches.map(({ step }) => step.resource ?? ""))) append(files, file, shift);
  const meetings = new Map<string, Visit[]>();
  const numbers = new Map<Agent, number>();
  for (const [file, visitors] of files) {
    const shared = visitors.flatMap((shift) => visits(shift, file, visitors));
    const agents = new Set(shared.map(({ agent }) => agent));
    if (agents.size < 2) continue;
    const key = [...agents].map((agent) => remember(numbers, agent, () => numbers.size)).sort((a, b) => a - b);
    meetings.set(key.join(), [...(meetings.get(key.join()) ?? []), ...shared]);
  }
  return [...meetings.values()].flatMap(met);
}

function shifts({ id, process, time }: TracedRun): Shift[] {
  const found: Shift[] = [];
  const agents: Agent[] = [{ run: id, name: short(id), parent: null }];
  const working: (Shift | null)[] = [null];
  steps(trace(process)).forEach(([step, depth], position) => {
    if (step.body) [agents[depth + 1], working[depth + 1]] = [{ run: id, name: step.name, parent: agents[depth] }, null];
    const at = time[position];
    if (step.actor === "human") working[depth] = null;
    else if (at) {
      const shift = working[depth] ?? { agent: agents[depth], from: at[0], to: at[1], touches: [] };
      if (shift !== working[depth]) found.push(shift);
      shift.to = Math.max(shift.to, at[1]);
      if (step.resource && !isShell(step.name)) shift.touches.push({ step, at });
      working[depth] = shift;
    }
  });
  return found;
}

const isWithin = (agent: Agent | null, ancestor: Agent): boolean => agent !== null && (agent === ancestor || isWithin(agent.parent, ancestor));

function isUnaware({ agent, from }: Shift, at: number, other: Shift): boolean {
  if (other.agent === agent || at < other.from) return false;
  return (isWithin(other.agent, agent) ? at : from) <= other.to;
}

function visits(shift: Shift, file: string, visitors: Shift[]): Visit[] {
  return shift.touches
    .filter(({ step, at: [start] }) => step.resource === file && visitors.some((other) => isUnaware(shift, start, other)))
    .map((touch) => ({ ...touch, agent: shift.agent }));
}

function met(visited: Visit[]): Meeting[] {
  const agents = new Map<Agent, Visit[]>();
  for (const visit of [...visited].sort((a, b) => a.at[0] - b.at[0])) append(agents, visit.agent, visit);
  const runs = [...new Set([...agents.keys()].map((agent) => agent.run))].sort();
  const process = timedParallel(
    [...agents].map(([{ name }, own]) => {
      const span: Moment = [own[0].at[0], Math.max(...own.map(({ at }) => at[1]))];
      return timedStep("agent", { name }, span, timedSequence(own.map(({ step, at }) => timedStep(step.actor, { ...step, sig: null }, at))));
    }),
  );
  const found = run(runs.map(short).join(" + "), process);
  return found ? [{ runs, trace: found }] : [];
}
