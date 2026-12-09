from __future__ import annotations

import json
import sys
from collections import Counter
from dataclasses import replace
from pathlib import Path

from .parser import parse_policy
from .policy import check
from .standards.conventions import MESSAGES
from .standards.messages import claude_code, resource_of
from .standards.records import dicts, identifier, listed, load, mapping, text
from .standards.timed import NONE, Timed, timed_parallel, timed_sequence, timed_step
from .syntax import Node, Par, Seq, Step, key
from .trace import Trace, trace

SUBAGENTS = set(MESSAGES["subagents"])


def checked(runs: list[Trace], policy: str) -> tuple[list[dict], str]:
    parsed = parse_policy(policy)
    violations = [
        {"run": run.id, "clause": found.clause, "steps": list(found.steps)}
        for run in runs
        for found in check(run, parsed)
    ]
    lines = []
    for clause in map(str, parsed):
        own = [each for each in violations if each["clause"] == clause]
        broken = list(dict.fromkeys(each["run"] for each in own))
        share = f"{100 * len(broken) / len(runs):.1f}" if runs else "0.0"
        lines += [f"{'✗' if broken else '✓'} {clause}", f"  {len(broken)} of {len(runs)} runs break it ({share}%)"]
        for run in broken[:3]:
            located = [_located(each["steps"]) for each in own if each["run"] == run]
            lines.append(f"  {run}: {', '.join(located)}")
    return violations, "\n".join(lines)


def _located(steps: list[int]) -> str:
    if not steps:
        return "ends before the design does"
    shown = [*steps[:3], "…", steps[-1]] if len(steps) > 6 else steps
    return f"[{', '.join(map(str, shown))}]"


def unplaced(run: Trace) -> Trace:
    intervals = iter(run.time or [None] * sum(1 for _ in run.steps()))

    def rebuild(node: Node) -> Timed:
        if isinstance(node, Step):
            interval = next(intervals)
            body = rebuild(node.body) if node.body is not None else NONE
            return timed_step(replace(node, resource=None, body=None), interval, body)
        if isinstance(node, Seq):
            return timed_sequence(map(rebuild, node.items))
        if isinstance(node, Par):
            return timed_parallel(map(rebuild, node.branches))
        raise TypeError(f"a trace holds only steps, sequences and parallel branches: {node}")

    timed = rebuild(run.process)
    return replace(run, process=timed.node, time=timed.time if run.time else ())


def guard(event_text: str, policy: str, decision: str = "ask") -> str | None:
    try:
        parse_policy(policy)
        event = mapping(json.loads(event_text))
        transcript = text(event.get("transcript_path")) or ""
        if not Path(transcript).is_file():
            raise ValueError(f"cannot read the transcript {json.dumps(transcript, ensure_ascii=False)}")
        lines = list(load(Path(transcript)))
        ident = text(event.get("session_id"))
        main = [line for line in lines if mapping(line).get("isSidechain") is not True]
        recorded = any(
            block.get("type") == "tool_use" and text(block.get("id")) == text(event.get("tool_use_id"))
            for block in _blocks(main)
        )
        now = _session(lines, ident)
        step = _candidate(event)
        current = step if now is None else now if recorded else f"({now}) -> {step}"
        before = _counts(_session(_finished(lines), ident), policy)
        broken = [clause for clause, count in _counts(current, policy).items() if count > before[clause]]
        if not broken:
            return None
        reason = f"tracegram: this call breaks {' & '.join(broken)}"
        output = {"hookEventName": "PreToolUse", "permissionDecision": decision, "permissionDecisionReason": reason}
        return json.dumps({"hookSpecificOutput": output}, separators=(",", ":"), ensure_ascii=False)
    except Exception as error:
        print(f"tracegram guard: {error}", file=sys.stderr)
        return None


def _blocks(lines: list) -> list[dict]:
    return [block for line in dicts(lines) for block in dicts(listed(mapping(line.get("message")).get("content")))]


def _candidate(event: dict) -> str:
    name = text(event.get("tool_name")) or ""
    arguments = mapping(event.get("tool_input"))
    if name in SUBAGENTS:
        return "agent" + _suffix(identifier(arguments.get("subagent_type")))
    resource = resource_of(arguments, text(event.get("cwd")))
    return "tool" + _suffix(identifier(name)) + (f"@{key(resource)}" if resource else "")


def _suffix(name: str | None) -> str:
    return f".{name}" if name else ""


def _finished(lines: list) -> list:
    returned = {text(block.get("tool_use_id")) for block in _blocks(lines) if block.get("type") == "tool_result"}
    kept = []
    for line in lines:
        message = mapping(mapping(line).get("message"))
        content = message.get("content")
        if not isinstance(line, dict) or not isinstance(content, list):
            kept.append(line)
            continue
        blocks = [b for b in dicts(content) if b.get("type") != "tool_use" or text(b.get("id")) in returned]
        kept.append({**line, "message": {**message, "content": blocks}})
    return kept


def _session(lines: list, ident: str | None) -> str | None:
    runs = claude_code(lines)
    found = next((run for run in runs if run.id == ident), runs[0] if runs else None)
    return str(found.process) if found is not None else None


def _counts(process: str | None, policy: str) -> Counter:
    return Counter(found.clause for found in check(trace(process), policy, partial=True)) if process else Counter()
