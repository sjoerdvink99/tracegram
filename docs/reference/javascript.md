# TypeScript

`tracegram` is an ES module with type declarations. `tracegram.min.js` exposes the same API as the global `tracegram`.

## Views

| Function | Returns |
|---|---|
| `compile(spec)` | a self-contained [Vega](https://vega.github.io/vega/) spec; `data` must hold `values` |
| `load(spec, base?)` | a promise of the spec with every `data.url` fetched into `values`, relative to `base` |
| `render(spec, base?)` | a promise of an SVG string, rendered by Vega |
| `embed(element, spec)` | a promise of a [`View`](../interaction.md#the-view) |
| `report(data, trace?)` | the linked overview of a corpus, as a `vconcat` spec; adds a timeline when the steps have times |
| `validate(spec)` | a checked copy; throws `SpecError` with `path` and `reason` |

`compile` validates first. The compiled spec holds the [tables](../tables.md) its views read, `runs`, `variants`, `tokens`, `steps`, `pairs` and `times`, prefixed `s0_`, `s1_` when several data sources are drawn. A selection `name` is the data set `name_store`, and with `vconcat` or `hconcat` each view's own names start with `v0_`, `v1_` and so on.

## Readers

| Function | Returns |
|---|---|
| `read(source, format?)` | `TracedRun[]` from records, a record, or JSON or JSON Lines text; `format` is a `Format`, detected unless given, or a [`Mapping`](../data.md#trace) |

A `TracedRun` is `{ id, process, time, agent?, group? }`, with one `[start, end]` or `null` per step in `time`; a list of them is valid `data.values`.

| Function | Returns |
|---|---|
| `tables(runs)` | the [`Tables`](../tables.md) of `TracedRun[]`: `{ runs, variants, tokens, steps, pairs, times }`, arrays of rows |

## Grammar

| Function | Returns |
|---|---|
| `parse(text)` | a `Node`; throws `ParseError` with `position` and `reason` |
| `print(node)` | the canonical text |
| `trace(text)` | a ground `Node`; throws `TraceError` |
| `isGround(node)`, `size(node)` | whether a node is a trace, and its number of steps |
| `conforms(run, spec)` | `true` when the run is in the spec's language |
| `find(run, query)` | `Hit[]`: the `text` of each match and the positions of its `steps` |
| `parsePolicy(text)`, `printPolicy(policy)` | a `Policy`, an array of clauses, and its canonical text |
| `check(run, policy, { partial? })` | `Violation[]`: the `clause` each breaks and the positions of its `steps`; with `partial`, only what no continuation can repair |
| `abstract(node, level?, loops?)`, `fold(node)` | a coarser node; `level` is `full`, `names` or `actors`, `loops` is `count` or `fold` |
| `seq`, `par`, `alt`, `repeat`, `step` | node constructors; `repeat(node, lo, hi, parallel?)` |
| `steps(node)` | every step with its depth, in order |

Constants: `ACTORS`, `LEVELS`, `LOOPS`, `MAX_DEPTH`, `MAX_STEPS`, `DEFAULT_CONFIG`, `version`.

## Types

`Spec`, `UnitSpec`, `DiagramSpec`, `TimelineSpec`, `IcicleSpec`, `VariantsSpec`, `TransitionsSpec`, `GraphSpec`, `FoldingSpec`, `LeveledSpec`, `CorpusSpec`, `Counting`, `SankeySpec`, `ActivitiesSpec`, `SequencesSpec`, `VConcatSpec`, `HConcatSpec`, `FacetSpec`, `Facet`, `Panel`, `Views`, `ConfigSpec`, `Data`, `InlineData`, `UrlData`, `Format`, `Transform`, `FilterTransform`, `Predicate`, `EqualPredicate`, `OneOfPredicate`, `RangePredicate`, `ValidPredicate`, `AndPredicate`, `OrPredicate`, `NotPredicate`, `Scalar`, `Mapping`, `GroupChannel`, `Sourced`, `ActorChannel`, `NameChannel`, `FailedChannel`, `TimeChannel`, `TimeUnit`, `FieldName`, `Interval`, `Param`, `Name`, `PolicyText`, `Node`, `Step`, `Gap`, `Policy`, `Clause`, `Order`, `Violation`, `CheckOptions`, `View`, `ViewEvent`, `Selection`, `Listener`, `TracedRun`, `Tables`, `RunRow`, `VariantRow`, `TokenRow`, `StepRow`, `PairRow`, `TimeRow`.

The JSON Schema is `tracegram/view.schema.json`.

## CLI

```bash
tracegram view.json -o figure.svg
tracegram view.json --vega -o figure.vg.json
tracegram "(model -> tool[])* -> model" > loop.svg
cat view.json | tracegram -
tracegram report spans.jsonl -o report.html
tracegram report logs/ -o report.html
tracegram report before.jsonl after.jsonl -o report.html
tracegram report events.jsonl --trace mapping.json -o report.html
tracegram report https://example.org/runs.jsonl --trace '{"run": "session", "actor": "type"}'
```

A `data.url` is relative to the spec file, or a URL. `report` writes a linked overview of a corpus, reading a standard, or records mapped by a `trace`, given as JSON or as a JSON file. A source is a file, an Inspect AI `.eval` archive, a URL of either, or a folder of them read as one corpus; two sources are compared, one group each, named after the file. The Python package installs the same command, which also writes `.png`, `.pdf` and `.html` by the suffix of `-o`.
