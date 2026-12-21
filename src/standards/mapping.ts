import type { ActorChannel, FailedChannel, Mapping, NameChannel, TimeChannel, TimeUnit } from "./channels";
import { lookup, term, type Kind } from "./conventions";
import { category, literal, instant, isObject, pick, seconds, text, truthy, type Record_ } from "./records";
import type { TracedRun } from "./runs";
import { build, parent, type Span } from "./spans";

const PER_SECOND: Record<TimeUnit, number> = { s: 1, ms: 1e3, us: 1e6, ns: 1e9 };

const fieldOf = (channel: string | { field: string }) => (typeof channel === "string" ? channel : channel.field);

const runOf = (record: unknown, mapping: Mapping) => (mapping.run === undefined ? null : category(pick(record, mapping.run))) ?? "";

export function mapped(items: unknown[], mapping: Mapping): TracedRun[] {
  return build(items.filter(isObject).map((record, index) => span(record, index, mapping)));
}

function span(record: Record_, index: number, mapping: Mapping): Span {
  const value = (channel: string | undefined) => (channel === undefined ? undefined : pick(record, channel));
  const id = text(value(mapping.step)) || `#${index}`;
  const name = mapping.name === undefined ? null : renamed(record, mapping.name);
  const start = moment(record, mapping.start);
  return {
    id,
    parent: mapping.parent === undefined ? null : parent(value(mapping.parent), id),
    trace: runOf(record, mapping),
    title: name ?? "",
    start,
    end: mapping.end === undefined ? start : moment(record, mapping.end),
    failed: mapping.failed !== undefined && failure(record, mapping.failed),
    kind: kind(record, mapping.actor, name),
    resource: literal(value(mapping.resource)),
  };
}

function kind(record: Record_, channel: string | ActorChannel, name: string | null): Kind {
  const value = category(pick(record, fieldOf(channel)));
  if (value === null) return null;
  const target = typeof channel === "object" && channel.map ? lookup(channel.map, value) : undefined;
  const found = target === undefined ? term(value) : target === null ? null : term(target);
  return found && { actor: found.actor, name: name ?? found.name };
}

function renamed(record: Record_, channel: string | NameChannel): string | null {
  const value = pick(record, fieldOf(channel));
  const target = typeof channel === "object" && channel.map ? lookup(channel.map, category(value)) : undefined;
  return literal(target === undefined ? value : target);
}

function failure(record: Record_, channel: string | FailedChannel): boolean {
  const value = pick(record, fieldOf(channel));
  return typeof channel === "string" ? truthy(value) : value === channel.equal;
}

function moment(record: Record_, channel: string | TimeChannel | undefined): number | null {
  if (channel === undefined) return null;
  const value = pick(record, fieldOf(channel));
  return typeof channel === "string" ? instant(value) : seconds(value, PER_SECOND[channel.unit]);
}
