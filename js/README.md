# tracegram

A grammar of agent processes, with declarative views compiled to Vega. Every run of an LLM agent becomes an expression such as `human -> model -> tool.search! -> model`; a JSON view spec maps the records your agent logs to those expressions and compiles one of thirteen views to a [Vega](https://vega.github.io/vega/) spec that renders the same in a browser, Node or a notebook. It is a grammar of processes, not of graphics.

```bash
npm install tracegram
```

```ts
import { check, compile, embed, render } from "tracegram";

const svg = await render({ mark: "diagram", process: "(model -> tool[])* -> model" });

const view = await embed(element, {
  mark: "variants",
  level: "names",
  data: { url: "events.jsonl" },
  trace: { run: "session", actor: "type", name: "tool", failed: "error", group: "model" },
  params: [{ name: "picked", select: "click" }],
  highlight: { param: "picked" },
});
view.on("select", ({ picked }) => console.log(picked));

const vega = compile({ mark: "sequences", data: { values: spans } });

check("tool.delete -> human.approve", "every tool.delete after human.approve");
```

From the command line: a linked overview of a corpus in any standard, of a folder or of a URL, two corpora compared, runs checked against a policy, a design as a diagram, and a compiled Vega spec.

```bash
npx tracegram report spans.jsonl -o report.html
npx tracegram report logs/model-a.eval logs/model-b.eval
npx tracegram report events.jsonl --trace '{"run": "session", "actor": "type", "name": "tool"}'
npx tracegram check logs/ --policy "every tool.delete after human.approve"
npx tracegram "(model -> tool[])* -> model" -o loop.svg
npx tracegram view.json --vega -o view.vg.json
```

Documentation: <https://sjoerdvink99.github.io/tracegram/> · Source: <https://github.com/sjoerdvink99/tracegram>

If tracegram helps your research, please cite it: see <https://sjoerdvink99.github.io/tracegram/#cite>.
