from pathlib import Path

import tracegram

HERE = Path(__file__).parent
DATA = HERE.parent / "docs" / "assets" / "tau-bench.jsonl"
FIGURE = HERE.parent / "docs" / "figures" / "difference.svg"
AIRLINE = {"run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model"}


def main() -> None:
    chart = tracegram.Chart(
        {
            "mark": "icicle",
            "level": "names",
            "height": 300,
            "width": 900,
            "title": "Two models, the same 50 customers",
            "data": {"url": str(DATA)},
            "trace": AIRLINE,
        }
    )
    chart.save(FIGURE)


if __name__ == "__main__":
    main()
