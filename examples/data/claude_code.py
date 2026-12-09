import json
import re
import tempfile
import urllib.request
from collections import Counter
from pathlib import Path

import tracegram
from tracegram.trace import walk

TARGET = Path(__file__).parents[2] / "docs" / "assets" / "claude-code.jsonl"
DATASET = "https://huggingface.co/datasets/trace-commons/agent-traces"
LISTING = "https://huggingface.co/api/datasets/trace-commons/agent-traces/tree/main/sessions/claude_code"
MODEL = '"model": "claude-'
ABSOLUTE = re.compile(r"[A-Za-z]:[\\/]|[\\/~]")


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=120) as response:
        return response.read()


def model(text: str) -> str | None:
    found = Counter(line.split(MODEL, 1)[1].split('"', 1)[0] for line in text.splitlines() if MODEL in line)
    return f"claude-{found.most_common(1)[0][0]}" if found else None


def spans(run: tracegram.Trace) -> list[tuple[float, float]]:
    origin = min(span[0] for span in run.time if span is not None)
    starts = [span[0] - origin for span in run.time]
    ends = [span[1] - origin for span in run.time]
    following = float("inf")
    for index, (step, _) in reversed(list(enumerate(walk(run.process)))):
        if step.actor == "model":
            ends[index] = max(starts[index], min(ends[index], following))
        following = min(following, starts[index])
    return [(round(start, 3), round(end, 3)) for start, end in zip(starts, ends, strict=True)]


def steps(run: tracegram.Trace) -> list[dict]:
    found = []
    for (step, _), (start, end) in zip(walk(run.process), spans(run), strict=True):
        event = {"session": run.id[:8], "actor": step.actor}
        if step.name:
            event["name"] = step.name
        if step.resource and not ABSOLUTE.match(step.resource):
            event["file"] = step.resource
        event["start"], event["end"] = start, end
        if step.failed:
            event["failed"] = True
        found.append(event)
    return found


def events(path: Path) -> list[dict]:
    name = model(path.read_text(encoding="utf-8", errors="replace"))
    found = []
    for run in tracegram.read(path, "claude_code"):
        first, *rest = steps(run)
        found += [first | {"model": name} if name else first, *rest]
    return found


def main() -> None:
    names = sorted(item["path"] for item in json.loads(fetch(LISTING)) if item["path"].endswith(".jsonl"))
    with tempfile.TemporaryDirectory() as folder:
        paths = [Path(folder) / Path(name).name for name in names]
        for name, path in zip(names, paths, strict=True):
            path.write_bytes(fetch(f"{DATASET}/resolve/main/{name}"))
        lines = "".join(json.dumps(event, separators=(",", ":")) + "\n" for path in paths for event in events(path))
    TARGET.write_text(lines)


if __name__ == "__main__":
    main()
