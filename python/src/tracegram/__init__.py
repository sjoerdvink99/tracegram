import sys
from pathlib import Path

from nodejs_wheel import node

PROGRAM = Path(__file__).parent / "program" / "dist" / "main.js"
INTERRUPTED = 130


def main() -> int:
    try:
        return node([str(PROGRAM), *sys.argv[1:]])
    except KeyboardInterrupt:
        return INTERRUPTED
