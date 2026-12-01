import json
import re
import urllib.parse
import urllib.request
from pathlib import Path

TARGET = Path(__file__).parents[2] / "docs" / "assets" / "magentic-one.jsonl"
DATASET = "https://huggingface.co/datasets/Kevin355/Who_and_When"
FOLDER = "Who&When/Hand-Crafted"
LISTING = f"https://huggingface.co/api/datasets/Kevin355/Who_and_When/tree/main/{urllib.parse.quote(FOLDER)}"
ORCHESTRATOR = re.compile(r"Orchestrator \((.*)\)")
NAMES = {"termination condition": "stop"}


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=120) as response:
        return response.read()


def events(task: str, log: dict) -> list[dict]:
    found: list[dict] = []
    delegated: dict[str, int] = {}
    for index, message in enumerate(log["history"]):
        role = message["role"]
        event: dict = {"task": task, "step": index}
        if role == "human":
            event["actor"] = "human"
        elif (said := ORCHESTRATOR.fullmatch(role)) and said.group(1).startswith("-> "):
            agent = said.group(1).removeprefix("-> ")
            event |= {"actor": "agent", "name": agent}
            delegated[agent] = index
        elif said:
            event |= {"actor": "model", **({"name": NAMES[said.group(1)]} if said.group(1) in NAMES else {})}
        elif role in delegated:
            event |= {"actor": "model", "parent": delegated.pop(role)}
        else:
            event |= {"actor": "agent", "name": role}
        found.append(event)
        if str(index) == str(log["mistake_step"]):
            found[event.get("parent", index)]["failed"] = True
    found[0] |= {"mistake": log["mistake_agent"]}
    return found


def main() -> None:
    paths = sorted(
        (item["path"] for item in json.loads(fetch(LISTING)) if item["path"].endswith(".json")),
        key=lambda path: int(Path(path).stem),
    )
    lines = "".join(
        json.dumps(event, separators=(",", ":")) + "\n"
        for path in paths
        for event in events(Path(path).stem, json.loads(fetch(f"{DATASET}/resolve/main/{urllib.parse.quote(path)}")))
    )
    TARGET.write_text(lines)


if __name__ == "__main__":
    main()
