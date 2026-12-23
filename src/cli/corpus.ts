import { statSync } from "node:fs";
import { dirname } from "node:path";
import { append } from "../collections";
import type { TracedRun } from "../standards/runs";
import { unplaced } from "../standards/timed";
import type { Corpus } from "../text/findings";
import { plural } from "../text/line";
import { together } from "../text/together";
import { SCREEN } from "./ansi";
import { mappingOf, type Options } from "./options";
import { sessionsOf } from "./sessions";
import { files, isUrl, label, moment, runs, since, unique } from "./sources";

export async function corpus(options: Options): Promise<Corpus> {
  const mapping = mappingOf(options);
  const from = options.since === undefined ? null : moment(options.since, Date.now() / 1000);
  const found: TracedRun[] = [];
  const folders = new Map<string, TracedRun[]>();
  const paths = options.sources.length ? options.sources.flatMap(files) : here();
  for (const [index, path] of paths.entries()) {
    progress(index, paths.length);
    if (from !== null && !isUrl(path) && statSync(path).mtimeMs / 1000 < from) continue;
    const read = unique(found, await runs(path, mapping), label(path));
    for (const run of from === null ? read : since(read, from, untimed)) {
      found.push(run);
      append(folders, dirname(path), run);
    }
  }
  progress(paths.length, paths.length);
  return {
    runs: options["no-resources"] ? found.map(unplaced) : found,
    together: [...folders.values()].flatMap(together).map(({ trace }) => trace),
  };
}

const MANY = 200;

function progress(done: number, all: number): void {
  if (all < MANY || !process.stderr.isTTY || (done % MANY && done !== all)) return;
  process.stderr.write(done === all ? SCREEN.clearLine : `Reading ${done.toLocaleString("en-US")} of ${all.toLocaleString("en-US")} files\r`);
}

const untimed = (count: number) => console.error(`agentwatch: kept ${plural(count, "run")} without times`);

function here(): string[] {
  const paths = sessionsOf(process.cwd()).map(({ path }) => path);
  if (!paths.length) throw new Error("no Claude Code or Codex sessions of this folder; name a file, a folder or a URL of records");
  return paths;
}
