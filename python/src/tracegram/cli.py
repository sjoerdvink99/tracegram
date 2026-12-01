from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path, PurePosixPath
from urllib.parse import urlparse

from . import __version__
from .chart import Chart, _inline, report
from .corpus import Corpus, Diff
from .standards import read
from .standards.records import is_url

USAGE = """tracegram <spec.json | expression | -> [-o out] [--vega]
       tracegram report <records> [<records>] [--trace mapping] [-o report.html]"""

EXAMPLES = """examples:
  tracegram view.json -o figure.png               .svg, .png, .pdf, .vg.json or .html
  tracegram "(model -> tool[])* -> model" > loop.svg
  tracegram report logs/ -o report.html           a folder is one corpus
  tracegram report before.jsonl after.jsonl       two sources are compared
  tracegram report events.jsonl --trace '{"run": "session", "actor": "type"}'"""


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="tracegram", usage=USAGE, epilog=EXAMPLES, formatter_class=_Raw)
    parser.add_argument("sources", nargs="*", help=argparse.SUPPRESS)
    parser.add_argument("-o", dest="output", help="the file to write; its suffix sets the format")
    parser.add_argument("--vega", action="store_true", help="write the compiled Vega spec")
    parser.add_argument("--trace", help="a trace mapping, as JSON or a JSON file")
    parser.add_argument("-v", "--version", action="version", version=__version__)
    options = parser.parse_args(argv)
    if not options.sources:
        parser.print_usage(sys.stderr)
        return 1
    try:
        if options.sources[0] == "report":
            target = options.output or "report.html"
            _reported(options.sources[1:], _mapping(options.trace)).save(target)
            print(f"tracegram: wrote {target}", file=sys.stderr)
        else:
            _write(_chart(options.sources[0]), options.output, options.vega)
    except Exception as error:
        print(f"tracegram: {error}", file=sys.stderr)
        return 1
    return 0


class _Raw(argparse.RawDescriptionHelpFormatter):
    pass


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


def _reported(sources: list[str], trace: dict | None) -> Chart:
    if not sources:
        raise ValueError("report needs a file, a folder or a URL of records")
    if len(sources) > 2:
        raise ValueError("report compares two sources; put more in one folder to read them as one corpus")
    if len(sources) == 1:
        return report(sources[0], trace)
    labels = [_label(source) for source in sources]
    a, b = sources if labels[0] == labels[1] else labels
    return report(Diff(Corpus(read(sources[0], trace)), Corpus(read(sources[1], trace)), labels=(a, b)))


def _label(source: str) -> str:
    path = PurePosixPath(urlparse(source).path) if is_url(source) else Path(source)
    return path.stem or path.name
