from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from urllib.parse import urlparse

from . import __version__
from .chart import Chart, _inline, report
from .corpus import Corpus, Diff
from .guard import checked, guard, unplaced
from .standards import read
from .standards.records import is_url
from .trace import Trace

USAGE = """tracegram <spec.json | expression | -> [-o out] [--vega]
       tracegram report <records> [<records>] [--trace mapping] [--policy policy] [--since when] [--no-resources]
                        [-o report.html] [--open]
       tracegram check <records> [<records>] --policy policy [--trace mapping] [--since when] [--json]
       tracegram guard --policy policy [--deny]"""

EXAMPLES = """examples:
  tracegram view.json -o figure.png               .svg, .png, .pdf, .vg.json or .html
  tracegram "(model -> tool[])* -> model" > loop.svg
  tracegram report logs/ -o report.html           a folder is one corpus
  tracegram report before.jsonl after.jsonl       two sources are compared
  tracegram report events.jsonl --trace '{"run": "session", "actor": "type"}'
  tracegram report ~/.claude/projects/my-project --since 7d --open
  tracegram check runs.jsonl --policy "every tool.delete after human.approve\""""

SPAN = re.compile(r"(\d+(?:\.\d+)?)([dh])")
DATE = re.compile(r"\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{3}|\.\d{6})?)?)?(Z|[+-]\d{2}:\d{2})?")
COMMANDS = ("report", "check", "guard")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="tracegram", usage=USAGE, epilog=EXAMPLES, formatter_class=_Raw)
    parser.add_argument("sources", nargs="*", help=argparse.SUPPRESS)
    parser.add_argument("-o", dest="output", help="the file to write; its suffix sets the format")
    parser.add_argument("--vega", action="store_true", help="write the compiled Vega spec")
    parser.add_argument("--trace", help="a trace mapping, as JSON or a JSON file")
    parser.add_argument("--policy", help="a policy, or a file that holds one")
    parser.add_argument("--since", help="keep runs that start on or after a date, or within a span such as 7d")
    parser.add_argument("--no-resources", action="store_true", help="drop the files and other resources of steps")
    parser.add_argument("--open", action="store_true", help="open the report in a browser")
    parser.add_argument("--json", action="store_true", help="print the violations of check as JSON")
    parser.add_argument("--deny", action="store_true", help="make guard deny a call instead of asking")
    parser.add_argument("-v", "--version", action="version", version=__version__)
    options = parser.parse_args(argv)
    command = options.sources[0] if options.sources else None
    if command is None:
        parser.print_usage(sys.stderr)
        return 1
    try:
        if command == "report":
            return _report(options)
        if command == "check":
            return _check(options)
        if command == "guard":
            return _guard(options)
        _write(_chart(command), options.output, options.vega)
    except Exception as error:
        print(f"tracegram: {error}", file=sys.stderr)
        return 2 if command == "check" else 1
    return 0


class _Raw(argparse.RawDescriptionHelpFormatter):
    pass


def _report(options: argparse.Namespace) -> int:
    sources = options.sources[1:]
    runs = _loaded(sources, _mapping(options.trace), options)
    data = Diff(Corpus(runs[0]), Corpus(runs[1]), labels=_labels(sources)) if len(runs) == 2 else Corpus(runs[0])
    temporary = Path(tempfile.gettempdir()) / f"tracegram-{time.time_ns()}.html"
    target = options.output or (str(temporary) if options.open else "report.html")
    policy = _text(options.policy).strip() if options.policy else None
    report(data, policy=policy).save(target)
    print(f"tracegram: wrote {target}", file=sys.stderr)
    if options.open:
        _opened(target)
    return 0


def _check(options: argparse.Namespace) -> int:
    if not options.policy:
        raise ValueError("check needs --policy, a policy or a file that holds one")
    runs = [run for group in _loaded(options.sources[1:], _mapping(options.trace), options) for run in group]
    violations, summary = checked(runs, _text(options.policy).strip())
    print(json.dumps(violations, indent=2, ensure_ascii=False) if options.json else summary)
    return 1 if violations else 0


def _guard(options: argparse.Namespace) -> int:
    if not options.policy:
        raise ValueError("guard needs --policy, a policy or a file that holds one")
    decision = guard(sys.stdin.read(), _text(options.policy).strip(), "deny" if options.deny else "ask")
    if decision:
        print(decision)
    return 0


def _loaded(sources: list[str], trace: dict | None, options: argparse.Namespace) -> list[list[Trace]]:
    if not sources:
        raise ValueError(f"{options.sources[0]} needs a file, a folder or a URL of records")
    if len(sources) > 2:
        hint = "put more in one folder to read them as one corpus"
        raise ValueError(f"{options.sources[0]} compares two sources; {hint}")
    groups = [read(source, trace) for source in sources]
    if options.since:
        start = _moment(options.since, time.time())
        untimed = sum(_start(run) is None for runs in groups for run in runs)
        if untimed:
            print(f"tracegram: {untimed} runs have no times; kept", file=sys.stderr)
        groups = [[run for run in runs if (begins := _start(run)) is None or begins >= start] for runs in groups]
    return [[unplaced(run) for run in runs] for runs in groups] if options.no_resources else groups


def _moment(when: str, now: float) -> float:
    if span := SPAN.fullmatch(when):
        return now - float(span[1]) * (86_400 if span[2] == "d" else 3_600)
    try:
        if not DATE.fullmatch(when):
            raise ValueError(when)
        found = datetime.fromisoformat(when.replace("Z", "+00:00"))
    except ValueError:
        expected = "a date such as 2026-12-01, or a span such as 7d or 12h"
        raise ValueError(f"--since expects {expected}, found {json.dumps(when, ensure_ascii=False)}") from None
    return (found if found.tzinfo else found.replace(tzinfo=timezone.utc)).timestamp()


def _start(run: Trace) -> float | None:
    return min((interval[0] for interval in run.time if interval is not None), default=None)


def _opened(target: str) -> None:
    if sys.platform == "win32":
        os.startfile(target)
    else:
        subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", target], start_new_session=True)


def _text(value: str) -> str:
    return Path(value).read_text() if os.path.isfile(value) else value


def _chart(source: str) -> Chart:
    if source == "-":
        return Chart(_inline(json.load(sys.stdin)))
    if source.endswith(".json"):
        path = Path(source)
        return Chart(_inline(json.loads(path.read_text()), path.parent))
    return Chart({"mark": "diagram", "process": source})


def _write(chart: Chart, output: str | None, vega: bool) -> None:
    if vega:
        text = json.dumps(chart.to_vega(), indent=2)
        Path(output).write_text(text) if output else print(text)
    elif output:
        chart.save(output)
    else:
        print(chart.to_svg())


def _mapping(trace: str | None) -> dict | None:
    if trace is None:
        return None
    return json.loads(trace if trace.lstrip().startswith("{") else Path(trace).read_text())


def _labels(sources: list[str]) -> tuple[str, str]:
    labels = [_label(source) for source in sources]
    a, b = sources if labels[0] == labels[1] else labels
    return a, b


def _label(source: str) -> str:
    path = PurePosixPath(urlparse(source).path) if is_url(source) else Path(source)
    return path.stem or path.name
