import json
import urllib.request
from pathlib import Path

TARGET = Path(__file__).parents[2] / "docs" / "assets" / "tau-bench.jsonl"
SOURCE = "https://raw.githubusercontent.com/sierra-research/tau-bench/main/historical_trajectories/{}-airline.json"
MODELS = {"gpt-4o": "gpt-4o", "claude-3.5-sonnet": "sonnet-35-new"}
TRIALS = 4
ACTORS = {"user": "human", "assistant": "model", "tool": "tool"}


def fetch(name: str) -> list[dict]:
    with urllib.request.urlopen(SOURCE.format(name), timeout=120) as response:
        return json.load(response)


def events(model: str, row: dict) -> list[dict]:
    run = f"{model}/{row['task_id']}/{row['trial']}"
    found = []
    for message in row["traj"]:
        actor = ACTORS.get(message["role"])
        if actor is None:
            continue
        event = {"run": run, "actor": actor}
        if actor == "tool":
            event["tool"] = message["name"]
            if str(message.get("content", "")).startswith("Error"):
                event["failed"] = True
        found.append(event)
    if found:
        outcome = "pass" if row["reward"] == 1 else "fail"
        found[0] = {**found[0], "model": model, "task": row["task_id"], "trial": row["trial"], "outcome": outcome}
    return found


def main() -> None:
    rows = [
        (model, row)
        for model, name in MODELS.items()
        for row in sorted(fetch(name), key=lambda row: (row["task_id"], row["trial"]))
        if row["trial"] < TRIALS
    ]
    lines = "".join(
        json.dumps(event, separators=(",", ":")) + "\n" for model, row in rows for event in events(model, row)
    )
    TARGET.write_text(lines)


if __name__ == "__main__":
    main()
