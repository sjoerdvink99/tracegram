# Examples

Real use cases on real data, each built on the public API only.

| | Use case | Run |
|---|---|---|
| `explorer/` | a visual analytics tool in TypeScript with linked views | `npm install && npm run dev` |
| `node/` | a CI regression report comparing two models | `npm install && npm run report` |
| `web/` | the library in a plain page, no build step | serve the repository root, open `examples/web/` |
| `notebooks/` | the grammar, traces, a model comparison, and the [use cases](https://sjoerdvink99.github.io/tracegram/cases/): where runs go wrong, self-repair, agents that collide, and policies | `jupyter lab notebooks` |
| `benchmarks/` | compile time, spec size and interaction as a corpus grows, and agreement with pm4py | `make benchmarks` |

Build the library first with `make install` from the repository root.

## Data

The examples, the docs and the tests read five event logs of real agents in [`docs/assets`](../docs/assets), one record per step. Each script in `data/` downloads its source and writes the structure of every run, none of its text:

| Script | Writes | Source |
|---|---|---|
| `data/tau_bench.py` | `tau-bench.jsonl`: GPT-4o and Claude 3.5 Sonnet on 50 airline tasks, 4 trials each | [τ-bench](https://github.com/sierra-research/tau-bench), MIT |
| `data/claude_code.py` | `claude-code.jsonl`: 28 timed Claude Code sessions | [Trace Commons](https://huggingface.co/datasets/trace-commons/agent-traces), CC BY 4.0 |
| `data/magentic_one.py` | `magentic-one.jsonl`: 58 Magentic-One runs with their decisive errors | [Who&When](https://huggingface.co/datasets/Kevin355/Who_and_When), MIT |
| `data/swe_agent.py` | `swe-agent.jsonl`: 400 SWE-agent runs on 57 GitHub issues | [nebius/SWE-agent-trajectories](https://huggingface.co/datasets/nebius/SWE-agent-trajectories), CC BY 4.0 |
| `data/mast.py` | `mast.jsonl`: 158 Magentic-One runs on GAIA, labelled aligned or misaligned between their agents | [MAD](https://huggingface.co/datasets/mcemri/MAD), CC BY 4.0 |

`figures.py` draws the figure in the README from `tau-bench.jsonl`.
