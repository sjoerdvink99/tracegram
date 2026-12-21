import { clausesIn, findingLines, patternsIn } from "../text/findings";
import { PATTERNS } from "../text/patterns";
import { print } from "./ansi";
import { corpus } from "./corpus";
import { policyOf, type Options } from "./options";

export async function check(options: Options): Promise<number> {
  const found = await corpus(options);
  const policy = policyOf(options);
  const findings = policy === undefined ? patternsIn(PATTERNS, found) : clausesIn(policy, options.together ? found.together : found.runs, options.together);
  if (options.json)
    console.log(
      JSON.stringify(
        findings.flatMap(({ matches }) => matches),
        null,
        2,
      ),
    );
  else print(findings.flatMap(findingLines));
  return findings.some(({ matches }) => matches.length) ? 1 : 0;
}
