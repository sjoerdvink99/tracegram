import words from "../../grammar/work.json";
import { children, type Node, type Step } from "../grammar/ast";
import { isShell } from "../standards/commands";

export const COLUMNS = ["look", "change", "run"] as const;
export type Column = (typeof COLUMNS)[number];
type Kind = Column | "aside" | "answer" | "human" | "agent";
export type Work = { step: Step; kind: Kind; prompt: number; isFix: boolean; depth: number; group: Node | null; steps: number[] };

const TOOLS = new Map((["aside", ...COLUMNS] as const).flatMap((kind) => words.tools[kind].map((word) => [word, kind] as const)));
const LOOKS = new Set(words.looks);
const WORD = /[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g;

function kindOf({ actor, name, resource, failed }: Step): Kind {
  if (actor === "human" || actor === "agent") return actor;
  if (actor === "model") return failed ? "run" : "answer";
  if (isShell(name)) return resource && LOOKS.has(resource) ? "look" : "run";
  const known = [name ?? "", ...(name?.match(WORD) ?? [])].map((word) => TOOLS.get(word.toLowerCase()));
  const kind = known.find(Boolean) ?? "run";
  return failed && kind === "aside" ? "run" : kind;
}

export function work(run: Node): Work[] {
  const all: Work[] = [];
  let prompt = 0;
  const visit = (node: Node, depth: number, group: Node | null, broken: Set<string>) => {
    const isStep = node.t === "step";
    if (isStep) {
      const tried = `${node.actor}.${node.name}@${node.resource}`;
      if (node.actor === "human" && !depth) prompt += 1;
      all.push({ step: node, kind: kindOf(node), prompt, isFix: !node.failed && broken.delete(tried), depth, group, steps: [all.length] });
      if (node.failed) broken.add(tried);
    }
    const within = isStep ? null : (group ?? (node.t === "par" ? node : null));
    const failures = isStep ? new Set<string>() : broken;
    for (const child of children(node)) visit(child, isStep ? depth + 1 : depth, within, failures);
  };
  visit(run, 0, null, new Set());
  return all.flatMap((each, index) => {
    if (leadsToCall(each, all[index + 1])) return [];
    const before = all[index - 1];
    return [before && leadsToCall(before, each) ? { ...each, steps: [...before.steps, ...each.steps] } : each];
  });
}

const leadsToCall = ({ kind, depth }: Work, next?: Work): boolean =>
  kind === "answer" && next?.depth === depth && next.step.actor !== "model" && next.step.actor !== "human";

export const isColumn = (kind: Kind): kind is Column => COLUMNS.some((column) => column === kind);

const fileName = (resource: string): string => resource.replace(/^.*\/(?=[^/])/, "");

export const called = ({ actor, name, resource }: Step): string => (resource ? fileName(resource) : (name ?? actor));

export const spoken = ({ actor, name, resource }: Step): string => [name ?? actor, ...(resource ? [fileName(resource)] : [])].join(" ");
