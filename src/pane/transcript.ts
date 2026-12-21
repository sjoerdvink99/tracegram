import { LAUNCH, claudeCode, launched } from "../standards/messages";
import { records } from "../standards/records";
import type { TracedRun } from "../standards/runs";
import { NEARBY, subjectOf, type Subject } from "../text/scene";

export interface Files {
  stat(path: string): Promise<{ size: number; mtimeMs: number }>;
  list(folder: string): Promise<string[]>;
  read(path: string, offset: number, length: number): Promise<Uint8Array>;
}

export type Followed = { subject: Subject | null; modified: number };

const CHUNK = 4 * 1024 * 1024;
const NEWLINE = 10;
const RESCAN = 15;

class Tail {
  lines: unknown[] = [];
  modified = 0;
  private seen = 0;
  private rest = new Uint8Array();

  constructor(
    private readonly files: Files,
    private readonly path: string,
  ) {}

  async advance(): Promise<boolean> {
    const { size, mtimeMs } = await this.files.stat(this.path);
    this.modified = mtimeMs;
    if (size === this.seen) return false;
    if (size < this.seen) [this.lines, this.seen, this.rest] = [[], 0, new Uint8Array()];
    while (this.seen < size) {
      const bytes = await this.files.read(this.path, this.seen, Math.min(CHUNK, size - this.seen));
      if (!bytes.length) break;
      this.seen += bytes.length;
      this.take(bytes);
    }
    return true;
  }

  private take(bytes: Uint8Array): void {
    const joined = new Uint8Array(this.rest.length + bytes.length);
    joined.set(this.rest);
    joined.set(bytes, this.rest.length);
    const end = joined.lastIndexOf(NEWLINE) + 1;
    this.rest = joined.slice(end);
    for (const line of new TextDecoder().decode(joined.subarray(0, end)).split("\n")) this.lines.push(...records(line));
  }
}

class Session {
  run: TracedRun | null = null;
  modified = 0;
  private readonly folder: string;
  private readonly tails: Map<string, Tail>;
  private readonly launches = new Map<string, unknown[]>();

  constructor(
    private readonly files: Files,
    path: string,
  ) {
    this.folder = `${path.replace(/\.jsonl$/, "")}/subagents`;
    this.tails = new Map([[path, new Tail(files, path)]]);
  }

  async advance(): Promise<void> {
    let isChanged = await this.discover();
    const tails = [...this.tails.values()];
    for (const tail of tails) isChanged = (await tail.advance()) || isChanged;
    if (isChanged) this.run = claudeCode([...tails.flatMap((tail) => tail.lines), ...[...this.launches.values()].flat()])[0] ?? null;
    this.modified = Math.max(...tails.map((tail) => tail.modified));
  }

  private async discover(): Promise<boolean> {
    let isChanged = false;
    for (const name of (await this.files.list(this.folder).catch(() => [])).sort()) {
      const path = `${this.folder}/${name}`;
      if (name.endsWith(".jsonl") && !this.tails.has(path)) this.tails.set(path, new Tail(this.files, path));
      if (!LAUNCH.test(name) || this.launches.has(path)) continue;
      const { size } = await this.files.stat(path);
      this.launches.set(path, launched(name, records(new TextDecoder().decode(await this.files.read(path, 0, size)))));
      isChanged = true;
    }
    return isChanged;
  }
}

export function follow(files: Files, path: string): () => Promise<Followed> {
  const folder = path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")));
  const own = new Session(files, path);
  const others = new Map<string, Session>();
  let subject: Subject | null = null;
  let turns = 0;

  const discover = async () => {
    for (const name of await files.list(folder)) {
      const other = `${folder}/${name}`;
      if (!name.endsWith(".jsonl") || other === path || others.has(other)) continue;
      if (own.modified - (await files.stat(other)).mtimeMs < NEARBY) others.set(other, new Session(files, other));
    }
  };

  const nearby = async (): Promise<TracedRun[]> => {
    if (turns++ % RESCAN === 0) await discover().catch(() => undefined);
    for (const [other, session] of others) await session.advance().catch(() => others.delete(other));
    return [...others.values()].flatMap(({ run }) => run ?? []);
  };

  return async () => {
    await own.advance();
    const found = await nearby();
    subject = own.run && subjectOf(subject, own.run, found);
    return { subject, modified: own.modified };
  };
}
