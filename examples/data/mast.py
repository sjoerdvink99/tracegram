import json
import re
import urllib.request
from pathlib import Path

TARGET = Path(__file__).parents[2] / "docs" / "assets" / "mast.jsonl"
DATASET = "https://huggingface.co/datasets/mcemri/MAD/resolve/main/MAD_full_dataset.json"
SPEAKER = re.compile(r"^---------- (.+?) ----------$", re.M)
ORCHESTRATOR = "MagenticOneOrchestrator"
NAMES = {"We are working to address the following user request": "plan", "FINAL ANSWER": "answer"}
ERRORS = ("Web surfing error", "exited with an error", "No code blocks found")
MISALIGNMENT = ("2.1", "2.2", "2.3", "2.4", "2.5", "2.6")


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=600) as response:
        return response.read()


def messages(text: str) -> list[tuple[str, str]]:
    parts = SPEAKER.split(text)
    return [(parts[index], parts[index + 1].strip()) for index in range(1, len(parts), 2)]


def step(speaker: str, text: str) -> dict:
    if speaker == "user":
        return {"actor": "human"}
    if speaker == ORCHESTRATOR:
        named = [{"name": name} for start, name in NAMES.items() if text.startswith(start)]
        return {"actor": "model", **(named[0] if named else {})}
    failed = any(error in text for error in ERRORS)
    return {"actor": "agent", "name": speaker} | ({"failed": True} if failed else {})


def delegates(said: list[tuple[str, str]], index: int) -> bool:
    speaker, text = said[index]
    following = said[index + 1][0] if index + 1 < len(said) else ORCHESTRATOR
    return speaker == ORCHESTRATOR and following not in (ORCHESTRATOR, "user") and "name" not in step(speaker, text)


def events(run: str, said: list[tuple[str, str]], misaligned: bool) -> list[dict]:
    found = [{"run": run} | step(*message) for index, message in enumerate(said) if not delegates(said, index)]
    found[0]["alignment"] = "misaligned" if misaligned else "aligned"
    return found


def main() -> None:
    labels: dict[str, set[bool]] = {}
    for entry in json.loads(fetch(DATASET)):
        if entry["mas_name"] == "Magentic":
            annotation = entry["mast_annotation"]
            votes = labels.setdefault(entry["trace"]["trajectory"], set())
            votes.add(any(annotation.get(code) == 1 for code in MISALIGNMENT))
    runs = [(messages(text), votes.pop()) for text, votes in labels.items() if len(votes) == 1]
    lines = "".join(
        json.dumps(event, separators=(",", ":")) + "\n"
        for index, (said, misaligned) in enumerate(run for run in runs if run[0])
        for event in events(str(index), said, misaligned)
    )
    TARGET.write_text(lines)


if __name__ == "__main__":
    main()
