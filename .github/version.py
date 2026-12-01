import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).parents[1]
PACKAGE = ROOT / "js" / "package.json"
LOCK = ROOT / "js" / "package-lock.json"
SOURCES = {
    ROOT / "js" / "src" / "version.ts": re.compile(r'(export const version = ")([^"]+)(")'),
    ROOT / "python" / "src" / "tracegram" / "__init__.py": re.compile(r'(__version__ = ")([^"]+)(")'),
    ROOT / "CITATION.cff": re.compile(r"(^version: )(\S+)()", re.MULTILINE),
}
RELEASED = re.compile(r"(^date-released: )(\S+)()", re.MULTILINE)
CHANGELOG = ROOT / "CHANGELOG.md"
UNRELEASED = "## Unreleased"
SEMVER = re.compile(r"\d+\.\d+\.\d+")

USAGE = """usage: python .github/version.py <x.y.z>            set every version and date the changelog
       python .github/version.py --check [<x.y.z>]  check that every version agrees
       python .github/version.py --notes <x.y.z>    print the changelog of a release"""


def versions() -> dict[str, str]:
    found = {str(PACKAGE.relative_to(ROOT)): json.loads(PACKAGE.read_text())["version"]}
    lock = json.loads(LOCK.read_text())
    found[str(LOCK.relative_to(ROOT))] = lock["packages"][""]["version"]
    for path, pattern in SOURCES.items():
        match = pattern.search(path.read_text())
        found[str(path.relative_to(ROOT))] = match.group(2) if match else "missing"
    return found


def notes(version: str) -> str:
    sections = re.split(r"^## ", CHANGELOG.read_text(), flags=re.MULTILINE)
    found = [section for section in sections if section.startswith((f"{version} ", f"{version}\n"))]
    return found[0].split("\n", 1)[1].strip() if found else ""


def check(expected: str | None) -> int:
    found = versions()
    wanted = expected or found[str(PACKAGE.relative_to(ROOT))]
    wrong = {path: version for path, version in found.items() if version != wanted}
    for path, version in wrong.items():
        print(f"{path}: {version}, expected {wanted}", file=sys.stderr)
    if expected and not notes(expected):
        print(f"CHANGELOG.md: no section for {expected}", file=sys.stderr)
        return 1
    return 1 if wrong else 0


def bump(version: str) -> None:
    package = json.loads(PACKAGE.read_text())
    package["version"] = version
    PACKAGE.write_text(json.dumps(package, indent=2, ensure_ascii=False) + "\n")
    lock = json.loads(LOCK.read_text())
    lock["version"] = lock["packages"][""]["version"] = version
    LOCK.write_text(json.dumps(lock, indent=2, ensure_ascii=False) + "\n")
    for path, pattern in SOURCES.items():
        path.write_text(pattern.sub(rf"\g<1>{version}\g<3>", path.read_text(), count=1))
    citation = ROOT / "CITATION.cff"
    citation.write_text(RELEASED.sub(rf"\g<1>{date.today().isoformat()}\g<3>", citation.read_text(), count=1))
    log = CHANGELOG.read_text()
    if UNRELEASED not in log:
        raise SystemExit(f"CHANGELOG.md has no '{UNRELEASED}' section")
    CHANGELOG.write_text(log.replace(UNRELEASED, f"{UNRELEASED}\n\n## {version} ({date.today().isoformat()})", 1))


def main(args: list[str]) -> int:
    match args:
        case ["--check"]:
            return check(None)
        case ["--check", version] if SEMVER.fullmatch(version):
            return check(version)
        case ["--notes", version] if SEMVER.fullmatch(version):
            print(notes(version) or f"tracegram {version}")
            return 0
        case [version] if SEMVER.fullmatch(version):
            bump(version)
            return check(version)
    print(USAGE, file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
