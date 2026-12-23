import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { TracedRun } from "../standards/runs";
import type { Agent } from "../text/agents";
import { subjectOf, type Subject } from "../text/scene";
import type { Shown } from "../text/screen";
import { mappingOf, type Options } from "./options";
import { everySession, neighbors, projectOf, sessions, sessionsOf, touched, type Session } from "./sessions";
import { runs } from "./sources";

export type Find = () => Session[];
type Read = (path: string) => Promise<TracedRun | null>;
type Followed = { session: Session; subject: Subject | null };
export type Follow = (session: Session) => Promise<Followed>;

export function finder([source]: string[]): Find {
  if (source === undefined) {
    return () => {
      const found = sessionsOf(process.cwd());
      return found.length ? found : everySession();
    };
  }
  const path = resolve(source);
  if (existsSync(path)) return () => sessions(path);
  const named = [...sessionsOf(process.cwd()), ...everySession()].find(({ name }) => name.startsWith(source));
  if (!named) throw new Error(`no such session, file or folder: ${source}`);
  return () => sessions(named.path);
}

function reader(options: Options): Read {
  const mapping = mappingOf(options);
  return async (path) => (await runs(path, mapping)).at(-1) ?? null;
}

export function follower(options: Options): Follow {
  const read = reader(options);
  const known = new Map<string, { version: string; run: TracedRun | null }>();
  const earlier = new Map<string, Subject>();
  const latest = async (path: string, version: string) => {
    const seen = known.get(path);
    if (seen?.version === version) return seen.run;
    const run = await read(path);
    known.set(path, { version, run });
    return run;
  };
  return async (session) => {
    const { path } = session;
    const { version, modified } = touched(path);
    const run = await latest(path, version);
    const others: TracedRun[] = [];
    for (const other of neighbors(path, modified)) {
      const found = await latest(other, touched(other).version);
      if (found) others.push(found);
    }
    const subject = run && subjectOf(earlier.get(path) ?? null, run, others);
    if (subject) earlier.set(path, subject);
    return { session: { ...session, modified }, subject };
  };
}

export async function newest(found: Session[], follow: Follow): Promise<{ session: Session; subject: Subject } | null> {
  for (const session of found) {
    const { session: current, subject } = await follow(session);
    if (subject) return { session: current, subject };
  }
  return null;
}

export const shownOf = (session: Session, found: Session[]): Shown => ({
  project: projectOf(session),
  name: session.name,
  modified: session.modified,
  position: found.findIndex(({ path }) => path === session.path) + 1,
  total: found.length,
});

const RECENT = 20;

export async function active(follow: Follow): Promise<(Agent & { path: string })[]> {
  const found = everySession().slice(0, RECENT);
  const followed: (Agent & { path: string })[] = [];
  for (const each of found) {
    const { session, subject } = await follow(each);
    if (subject) followed.push({ path: session.path, shown: shownOf(session, found), subject });
  }
  return followed;
}
