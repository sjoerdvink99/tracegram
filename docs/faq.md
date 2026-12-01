# FAQ

## What is tracegram?

A formal grammar of agent processes, with declarative views compiled to Vega. Every run of an agent becomes an expression such as `human -> model -> tool.search! -> model`; the same syntax writes down a design (every run a system allows) and a query (a pattern to find in runs). Thirteen views count, compare and query those expressions, and compile to [Vega](https://vega.github.io/vega/).

## Is it a visualization grammar, like Vega-Lite or ggplot2?

No. Vega-Lite and ggplot2 are grammars of graphics: their sentences describe charts. tracegram's grammar describes agent processes: what an agent did, may do, or should not do. Its views are a fixed vocabulary, each a defined aggregation of the expressions with its layout chosen for you, so that linked views always encode actors, failures and groups the same way. Vega does the drawing. See [A grammar of processes, not of graphics](index.md#a-grammar-of-processes-not-of-graphics).

## Why a grammar, and not just a set of charts?

Because the hard part of looking at many agent runs is not drawing them but deciding what counts as the same run. In the grammar, runs can be made coarser before they are counted (rename steps, keep only actors, fold loops), designs can be checked against runs, and patterns can be found inside them, all in one syntax. Every number in a view is then defined over the expressions, so it means the same in every view. See [Aggregation](aggregation.md).

## Do I have to change how my agent logs?

No. tracegram reads OpenTelemetry (GenAI and OpenInference), LangSmith, Langfuse, the OpenAI Agents SDK, Inspect AI `.eval` logs, OpenAI, Anthropic and Gemini transcripts, Claude Code and Codex sessions, ATIF, SWE-agent and OpenHands trajectories as they are. For any other records, a `trace` mapping names the field for the run, the actor, the step's name, its time and whether it failed. See [Standards](standards.md) and [Data](data.md).

## Does my data leave my machine?

No. The CLI, the Python package and the library run locally, and the [playground](playground.md) reads a dropped file in your browser. Nothing is sent anywhere; only a URL you name in `data` is fetched.

## How do I compare two models, prompts or versions?

Give the runs a group. `npx tracegram report a.jsonl b.jsonl` compares two sources; in a spec, `"group": "model"` in `trace` splits runs by a field; in Python, `tracegram.Diff(a, b)`. Every corpus view then shows the difference on one diverging scale. See the [comparisons](gallery.md#comparisons) in the gallery.

## Every one of my runs is different. Are variants useless?

Long runs rarely repeat exactly. Abstract them first: `"level": "actors"` keeps only who acted, `"loops": "fold"` turns any number of rounds into one, and `"name": { "field": "tool", "map": { … } }` renames tools into categories. Views that read steps or pairs of steps, such as `activities`, `transitions` and `graph`, stay informative at any level. See [Abstract](aggregation.md#abstract).

## How many runs can it handle?

A compiled view holds a small row per run and the steps of each distinct variant once, so its size follows how differently runs behave more than how many there are. Counting happens in the Vega dataflow, so a selection recounts without recompiling. [`examples/benchmarks`](https://github.com/sjoerdvink99/tracegram/tree/main/examples/benchmarks) measures compile time, spec size and interaction as a corpus grows.

## How do I put a figure in a paper?

Set `width` to your column and `config.font` to the paper's font, then save it: `chart.save("figure.pdf")` in Python with `pip install "tracegram[save]"`, or `tracegram view.json -o figure.pdf` from the same package. The npm CLI writes SVG. See [Figures for papers](quickstart.md#figures-for-papers).

## Do I need both Python and Node?

No. The npm package draws, embeds and reports on its own. The Python package compiles with the same bundled JavaScript in an embedded engine, so it needs no Node, and with the `save` extra it writes SVG, PNG and PDF.

## Can an AI agent use it?

Yes. Specs are small JSON with a [schema](https://cdn.jsdelivr.net/npm/tracegram/dist/view.schema.json), and every mistake fails with the path of what is wrong, such as `spec.level: expected one of full, names, actors`. The [Agent Skill](https://github.com/sjoerdvink99/tracegram/tree/main/skills/tracegram) teaches Claude Code and other agents to report on, compare and draw runs, and to look at the figures they make; [`llms.txt`](llms.txt) is the reference for any other model. See [With an agent](quickstart.md#with-an-agent).

## The views don't show what I need. What now?

Every corpus is six [tables](tables.md) that pandas, Altair, Vega-Lite or ggplot read, and every view compiles to plain Vega that you can edit: `tracegram view.json --vega`. If a view from the literature is missing, [open an issue](https://github.com/sjoerdvink99/tracegram/issues/new?template=feature.yml).

## How does it relate to LangSmith, Langfuse or Phoenix?

Those tools collect telemetry and show one trace at a time, with metrics across traces. tracegram reads their exports and shows what many runs do: which paths they take, where they branch, which steps fail, and how two groups differ. Use them together.

## How does it relate to process mining tools such as pm4py?

tracegram borrows process mining's aggregates: variants, directly-follows graphs, dotted charts and performance spectra. Its trace model keeps what event logs flatten: parallel steps, sub-agents with their own context, the kind of actor behind each step, and failure. A corpus exports to XES, OCEL 2.0, BPMN 2.0 and pm4py process trees, and [`examples/benchmarks`](https://github.com/sjoerdvink99/tracegram/tree/main/examples/benchmarks) checks its counts against pm4py.

## How do I cite it?

See [Cite](index.md#cite) on the home page, or GitHub's *Cite this repository* button, which reads [`CITATION.cff`](https://github.com/sjoerdvink99/tracegram/blob/main/CITATION.cff).
