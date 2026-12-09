# tracegram

A grammar of agent processes, with declarative views compiled to Vega. Every run of an LLM agent becomes an expression such as `human -> model -> tool.search! -> model`, the same syntax that writes down designs, queries and policies. Read your traces, measure and query them, and draw views that render the same in a notebook, a page or a paper. It is a grammar of processes, not of graphics.

```bash
pip install "tracegram[save]"
```

The `save` extra writes `.svg`, `.png` and `.pdf` without Node or a browser. A linked overview of a corpus, two corpora compared, and the agent loop as a figure for a paper:

```python
import tracegram

tracegram.report("spans.jsonl").save("report.html")
tracegram.report(tracegram.Diff(tracegram.read("model-a.eval"), tracegram.read("model-b.eval"), labels=("a", "b")))
tracegram.diagram("(model -> tool[])* -> model").save("loop.pdf")
```

`tracegram.read` takes a file, a folder or a URL in a standard, such as OpenTelemetry, LangSmith, Inspect AI or Claude Code, or your own records with a mapping. A corpus then charts its runs, measures how many follow a design, finds patterns, and exports its tables, XES, OCEL, BPMN, OTLP or the compiled Vega spec:

```python
runs = tracegram.Corpus(tracegram.read(events, {"run": "session", "actor": "type", "name": "tool"}))
runs.chart(mark="variants", level="names")
runs.conformance("(model -> tool[])* -> model")
runs.find("(model -> tool!){3,}")
runs.check("every tool.delete after human.approve & no tool.$x! -> model -> tool.$x!")
runs.tables.pairs
tracegram.to_xes(runs)
runs.chart(mark="icicle").to_vega()
```

The package also installs the `tracegram` command, as in the npm package:

```bash
tracegram report logs/ -o report.html
tracegram report ~/.claude/projects/my-project --since 7d --open
tracegram check logs/ --policy "every tool.delete after human.approve"
tracegram view.json -o figure.pdf
```

Documentation: <https://sjoerdvink99.github.io/tracegram/> · Source: <https://github.com/sjoerdvink99/tracegram>

If tracegram helps your research, please cite it: see <https://sjoerdvink99.github.io/tracegram/#cite>.
