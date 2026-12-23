import { countLines, countRuns, found, matchLines } from "../text/findings";
import { HELP } from "../text/help";
import { plural, span } from "../text/line";
import { print } from "./ansi";
import { corpus } from "./corpus";
import type { Options } from "./options";

export async function find({ sources: [query, ...sources], ...options }: Options): Promise<number> {
  if (query === undefined) {
    print(HELP);
    return 1;
  }
  const { runs, together } = await corpus({ ...options, sources });
  const searched = options.together ? together : runs;
  const matched = found(searched, query);
  if (options.json) console.log(JSON.stringify(matched, null, 2));
  else
    print([
      ...(options.count ? countLines : matchLines)(matched),
      [span(`${plural(matched.length, "match", "matches")} in ${countRuns(matched)} of ${plural(searched.length, "run")}`, "muted")],
    ]);
  return matched.length ? 0 : 1;
}
