# Data

`live`, `stats`, `find` and `check` read files, folders and URLs, and detect the format by themselves. Without a source they read the Claude Code and Codex sessions of the current folder.

| Source | What it reads |
|---|---|
| OpenTelemetry GenAI, MCP | `gen_ai.operation.name`, `mcp.method.name` on spans, OTLP/JSON, Jaeger or Grafana Tempo exports |
| OpenInference (Phoenix, Arize), OpenLLMetry (Traceloop), Vercel AI SDK, Langfuse via OTel | `openinference.span.kind`, `traceloop.span.kind`, `ai.operationId`, `langfuse.observation.type` |
| MLflow | traces and spans, MLflow 2 and 3 (`mlflow.spanType`) |
| Langfuse | API and UI exports: a trace with `observations`, or the observations |
| LangSmith | runs with `run_type` and `child_runs` |
| OpenAI Agents SDK | spans with `span_data` |
| Inspect AI | evaluation logs: `.eval` archives, JSON logs and samples; each sample's timed model, tool and agent events |
| Chat transcripts | OpenAI Chat and Responses, Anthropic, Gemini, Amazon Bedrock Converse, LangChain, Pydantic AI, Google ADK sessions, ShareGPT datasets, Inspect AI samples without events |
| Claude Code | session files in `~/.claude/projects`, with their sub-agents |
| Codex CLI | rollout files in `~/.codex/sessions` |
| ATIF (Harbor) | trajectories with `steps`, and their sub-agent trajectories |
| SWE-agent, mini-SWE-agent | `.traj` trajectories |
| OpenHands | event streams, and evaluation output with a `history` |
| agentwatch runs | expressions, or `{ id, process, time }` |

Frameworks that emit OpenTelemetry GenAI or OpenInference (Google ADK, Strands, CrewAI, AutoGen, Semantic Kernel, Pydantic AI with Logfire, smolagents and others) read as OpenTelemetry.

- Spans that overlap in time become `||`; children become a body `{…}`. Tool calls made in one model turn are parallel.
- A step fails (`!`) on an `ERROR` status, `error.type`, an `exception` event, a tool result marked as an error, or a non-zero exit code.
- Sub-agents (a Claude Code `Task`, an OpenHands `delegate`, an ATIF sub-agent trajectory, an Inspect agent span) become `agent.name{…}`.
- A tool call that names a file, by `file_path`, `notebook_path`, `path` or `filename` in its arguments, touches that file: `tool.Edit@"src/app.ts"`. In a Claude Code session the path is made relative to the session's directory.
- A shell call is named by what it runs, the program and its subcommand: `tool.Bash@"npm test"`. Arguments are never kept. `cd` and other preparation is skipped when a command follows.
- Timestamps give each step its interval; without them, steps keep their order.
- Records that are not agent steps are skipped, never fatal: broken lines, unknown fields, values of the wrong type. Names and resources are kept as they are, and quoted when they are not identifiers: `web-search/v2` becomes `tool."web-search/v2"`.

## Your own records

For records in no format above, one per step, `--trace` maps their fields to the grammar. It takes JSON or a file that holds it:

```bash
agentwatch stats events.jsonl --trace '{"run": "session", "actor": "type", "name": "tool", "failed": "error"}'
```

| Channel | | Without it |
|---|---|---|
| `actor` | the step's actor | required |
| `name` | the step's name, as in `tool.search` | the name `actor` gives, if any |
| `resource` | the file, command or other resource the step touched, as in `tool.edit@"src/app.ts"` | no resource |
| `run` | the run the step belongs to | all records are one run |
| `step`, `parent` | the step's id and its parent's: a step's children become its context `{…}` | steps do not nest |
| `start`, `end` | when the step started and ended | record order, and `end` is `start` |
| `failed` | whether it failed (`!`) | no step fails |

A channel is a field name. A dot reaches into nested objects, `"attributes.gen_ai.tool.name"`, unless the record has a key with that dot in it. Some channels take an object:

| Channel | Object | |
|---|---|---|
| `actor` | `{ "field": "kind", "map": { "llm_call": "model", "tool_call": "tool", "log": null } }` | values to actors, as `model` or `tool.search`; `null` drops the step but keeps its children |
| `name` | `{ "field": "tool", "map": { "open": "look", "goto": "look" } }` | values to names; values not in the map keep their name, and `null` leaves the step unnamed |
| `failed` | `{ "field": "status", "equal": "error" }` | fails when the field equals the value; a plain field fails when it is set and not `false`, `0` or empty |
| `start`, `end` | `{ "field": "start_ms", "unit": "ms" }` | numbers in `s`, `ms`, `us` or `ns` since any origin; a plain field reads seconds, epoch milliseconds to nanoseconds by their size, or ISO 8601 text |

An actor value is an actor (`model`, `tool`, `agent`, `human`, `code`), an actor with a name (`tool.search`), or any term of the standards in [`conventions.json`](../grammar/conventions.json), in any case: `LLM`, `chat`, `generation` and `completion` are `model`; `execute_tool` and `function` are `tool`; `retriever` is `tool.retrieve`; `chain` and `workflow` are `code`. Steps whose actor is unknown are dropped, and their children kept.

Within a run, steps are ordered by `start`. Steps that overlap in time run in parallel (`||`), a step's children form its context, and a run that is a single agent step becomes that agent's context.

## Adding a format

Every mapping from a telemetry convention, role or event to an actor is data, in [`grammar/conventions.json`](../grammar/conventions.json):

```json
{ "standard": "OpenInference", "key": "openinference.span.kind", "values": { "LLM": "model", "TOOL": "tool", "AGENT": "agent" } }
```

To support a new dialect, add a rule and a real-shaped case to [`grammar/standards.json`](../grammar/standards.json).
