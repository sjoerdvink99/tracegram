# Quickstart

## Install

=== "Python"

    ```bash
    pip install tracegram
    pip install "tracegram[save]"
    ```

    Import it as `import tracegram`. Charts work in Jupyter, JupyterLab, VS Code, Colab and marimo. The `save` extra writes figures as SVG, PNG and PDF, without Node or a browser.

=== "TypeScript"

    ```bash
    npm install tracegram
    ```

    One dependency, [Vega](https://vega.github.io/vega/), with type declarations.

=== "Plain HTML"

    ```html
    <script src="https://cdn.jsdelivr.net/npm/tracegram/dist/tracegram.min.js"></script>
    ```

    Bundles Vega and exposes the same API as the global `tracegram`.

=== "From source"

    ```bash
    git clone https://github.com/sjoerdvink99/tracegram
    cd tracegram && make install
    ```

    Needs Node 22+ and Python 3.10+.

## Try it now

400 real conversations of GPT-4o and Claude 3.5 Sonnet serving the same airline customers, from [τ-bench](https://github.com/sierra-research/tau-bench), as one page of linked views. Nothing to download first:

```bash
npx tracegram report https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl --trace '{"run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model"}'
```

Open `report.html`. The same `tracegram` command comes with the Python package, and writes PNG and PDF too:

```bash
uvx --from "tracegram[save]" tracegram report https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl --trace '{"run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model"}' -o report.png
```

## A report of your runs

Point the CLI at a trace file, a folder or a URL. It reads every [standard](standards.md) without configuration, and writes one page of linked views: variants, activities, transitions, run lengths and, when the steps have times, a timeline of the selected run. A folder is one corpus: every `.json`, `.jsonl`, `.eval` and `.traj` file in it. Two sources are compared, one group each, so every view shows how they differ. For records of your own, pass a [`trace` mapping](data.md#trace), inline or in a JSON file.

=== "CLI"

    ```bash
    npx tracegram report spans.jsonl -o report.html
    npx tracegram report ~/.claude/projects/my-project/
    npx tracegram report logs/model-a.eval logs/model-b.eval
    npx tracegram report events.jsonl --trace mapping.json -o report.html
    ```

=== "Python"

    In a notebook the report shows in place; `save` writes the page or a figure. A `Diff` compares two corpora.

    ```python
    tracegram.report("spans.jsonl").save("report.html")
    tracegram.report(records, {"run": "session", "actor": "type", "name": "tool"})
    tracegram.report(tracegram.Diff(tracegram.read("model-a.eval"), tracegram.read("model-b.eval"), labels=("a", "b")))
    ```

=== "TypeScript"

    ```ts
    import { embed, report } from "tracegram";

    await embed(element, report({ values: records }, { run: "session", actor: "type", name: "tool" }));
    ```

The page prints its spec under the figure, so the next step is editing a spec.

## Your first view

You need two things: your records and a view spec.

Your records are whatever your agent logs. Here, [`tau-bench.jsonl`](https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl) holds one record per turn of an airline agent: the customer (`human`), the model, or a tool it called.

```json
{"run":"gpt-4o/12/0","actor":"human","model":"gpt-4o","task":12,"trial":0,"outcome":"pass"}
{"run":"gpt-4o/12/0","actor":"model"}
{"run":"gpt-4o/12/0","actor":"tool","tool":"get_user_details"}
```

The spec names a `mark`, points `data` at the records, and maps their fields with `trace`: `run` is the run, `actor` the actor, `tool` the step's name, and `failed` marks a failure.

```tracegram
{ "mark": "activities", "limit": 8,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed" } }
```

That is all. tracegram maps each run to a trace in its [grammar](grammar.md), `human -> model -> tool.get_user_details -> model`, and compiles the view to Vega, which counts how many runs use each step. Change `mark` to `variants`, `transitions` or `sequences` for another view of the same records, or add `"group": "model"` to `trace` to compare the two models.

The spec renders the same everywhere: its data is a URL.

=== "CLI"

    With the spec in `view.json`, draw it as SVG or, from the Python package, as PNG or PDF, or print the compiled Vega spec:

    ```bash
    npx tracegram view.json -o activities.svg
    npx tracegram view.json --vega
    uvx --from "tracegram[save]" tracegram view.json -o activities.pdf
    ```

=== "Python"

    ```python
    import tracegram

    chart = tracegram.Chart({
        "mark": "activities",
        "limit": 8,
        "data": {"url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl"},
        "trace": {"run": "run", "actor": "actor", "name": "tool", "failed": "failed"},
    })
    chart.save("activities.pdf")
    ```

=== "TypeScript"

    ```ts
    import { embed } from "tracegram";

    await embed(document.getElementById("view")!, {
      mark: "activities",
      limit: 8,
      data: { url: "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
      trace: { run: "run", actor: "actor", name: "tool", failed: "failed" },
    });
    ```

=== "Plain HTML"

    ```html
    <div id="view"></div>
    <script src="https://cdn.jsdelivr.net/npm/tracegram/dist/tracegram.min.js"></script>
    <script>
      tracegram.embed(document.getElementById("view"), {
        mark: "activities",
        limit: 8,
        data: { url: "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
        trace: { run: "run", actor: "actor", name: "tool", failed: "failed" },
      });
    </script>
    ```

A `url` may also name a local file: the CLI reads it relative to the spec, Python relative to the working directory, and a page relative to itself.

## Telemetry in a standard

OpenTelemetry spans, LangSmith runs, provider transcripts and the other [standards](standards.md) need no `trace` at all:

```json
{ "mark": "variants", "level": "names", "data": { "url": "spans.jsonl" } }
```

## Linked views

Views in one spec share their data and link through selections. Click a variant to see its runs:

```tracegram
{ "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed" },
  "vconcat": [
    { "mark": "variants", "level": "actors", "loops": "fold", "limit": 8, "params": [{ "name": "picked", "select": "click" }], "highlight": { "param": "picked" } },
    { "mark": "sequences", "limit": 12, "filter": { "param": "picked" } }
  ] }
```

In Python, a corpus gives the same charts and analyses over the grammar: every distinct run by frequency, the share of runs that follow a design (here 98.75%: the customer talks, the model answers or calls tools, and the conversation ends with the customer or a transfer to a person), and every place where two tool calls fail in a row.

```python
runs = tracegram.Corpus(tracegram.read("https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl", {"run": "run", "actor": "actor", "name": "tool", "failed": "failed"}))
runs.chart(mark="variants", level="actors", loops="fold")
runs.conformance("(human -> model -> (tool -> model)*)+ -> (human | tool.transfer_to_human_agents)")
runs.find("(tool! -> model){2,}")
```

A policy says what every run must keep. `check` lists every violation, and the same policy runs from the command line, where it fails a CI job when a run breaks it:

```python
runs.check("every tool.cancel_reservation after human & no (tool! -> model){3,}")
```

```bash
tracegram check runs.jsonl --policy "every tool.cancel_reservation after human"
```

## Figures for papers

A figure is the compiled Vega spec, rendered the same everywhere. Set its `width` to your column and `config.font` to the paper's font, then save it:

```python
tracegram.Chart({**spec, "width": 500, "config": {"font": "Helvetica"}}).save("figure.pdf")
```

```bash
tracegram view.json -o figure.pdf
```

The [playground](playground.md) does the same in the browser, for a file of your own.

## With an agent

Claude Code and other agents can write and render views for you. Install the [Agent Skill](https://github.com/sjoerdvink99/tracegram/tree/main/skills/tracegram) in Claude Code:

```text
/plugin install tracegram --marketplace sjoerdvink99/tracegram
```

On Claude Code before 2.1.275, run `/plugin marketplace add sjoerdvink99/tracegram`, then `/plugin install tracegram@tracegram`. Then ask: *"compare my last ten Claude Code sessions with tracegram"*, or run `/tracegram:sessions` for a report on the project you are in. [Your own runs](local.md) covers your sessions, policies and the guard. For other agents, copy [`skills/tracegram`](https://github.com/sjoerdvink99/tracegram/tree/main/skills/tracegram) into their skills folder, or point them at [`llms.txt`](llms.txt).

## Next

- [Data](data.md): map your records to runs.
- [Aggregation](aggregation.md): what every view counts, and how.
- [Grammar](grammar.md): what your runs become, and how to query them.
- [Views](views.md): every mark and its properties.
- [Interaction](interaction.md): build an analytics tool on top.
