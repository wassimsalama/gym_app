#!/usr/bin/env python3
"""Summarise a mutation run as a Markdown table (CIS*4150 study, RQ1).

Reads the results the two tools leave behind:

  backend   api/mutants/**/*.meta              (mutmut 3, after `mutmut run`)
  frontend  app/reports/mutation/mutation.json (StrykerJS, after `npm run test:mutation`)

  python3 study/mutation_summary.py                 # both sides
  python3 study/mutation_summary.py --equivalent study/results/equivalent.txt

Mutation score = detected / (all mutants - equivalent - not runnable), where
detected = killed + timed out. Equivalent mutants are excluded only once someone
has checked them by hand and listed their IDs (one per line, `#` comments
allowed) in the --equivalent file: the backend ID is mutmut's name
(app.services.tdee.x_estimate__mutmut_3), the frontend ID is `<file>#<id>`
(lib/units.ts#17). Until then every surviving mutant counts against the suite.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# mutmut 3.9.0, mutmut/stats.py: status_by_exit_code
MUTMUT_STATUS = {
    1: "killed",
    3: "killed",
    0: "survived",
    5: "no tests",
    33: "no tests",
    34: "skipped",
    36: "timeout",
    37: "type check",
    -24: "timeout",
    24: "timeout",
    152: "timeout",
    255: "timeout",
}
STRYKER_STATUS = {
    "Killed": "killed",
    "Timeout": "timeout",
    "Survived": "survived",
    "NoCoverage": "no tests",
    "CompileError": "not runnable",
    "RuntimeError": "not runnable",
    "Ignored": "skipped",
}
COLUMNS = ["killed", "timeout", "survived", "no tests", "equivalent", "other"]


def load_equivalent(path: Path | None) -> set[str]:
    if path is None:
        return set()
    lines = (line.split("#", 1)[0].strip() for line in path.read_text().splitlines())
    return {line for line in lines if line}


def backend(equivalent: set[str]) -> dict[str, Counter]:
    rows: dict[str, Counter] = {}
    for meta in sorted((ROOT / "api" / "mutants").rglob("*.meta")):
        data = json.loads(meta.read_text())
        name = str(meta.relative_to(ROOT / "api" / "mutants")).removesuffix(".meta")
        counts = Counter()
        for key, code in data["exit_code_by_key"].items():
            status = "equivalent" if key in equivalent else MUTMUT_STATUS.get(code, "other")
            counts[status] += 1
        rows[name] = counts
    return rows


def frontend(equivalent: set[str]) -> dict[str, Counter]:
    report = ROOT / "app" / "reports" / "mutation" / "mutation.json"
    if not report.exists():
        return {}
    rows: dict[str, Counter] = {}
    for name, entry in sorted(json.loads(report.read_text())["files"].items()):
        counts = Counter()
        for mutant in entry["mutants"]:
            mutant_id = f"{name}#{mutant['id']}"
            status = (
                "equivalent"
                if mutant_id in equivalent
                else STRYKER_STATUS.get(mutant["status"], "other")
            )
            counts[status] += 1
        rows[name] = counts
    return rows


def score(counts: Counter) -> str:
    detected = counts["killed"] + counts["timeout"]
    excluded = counts["equivalent"] + counts["not runnable"] + counts["skipped"]
    denominator = sum(counts.values()) - excluded
    return f"{100 * detected / denominator:.1f}%" if denominator else "n/a"


def table(title: str, rows: dict[str, Counter]) -> str:
    if not rows:
        return f"### {title}\n\nNo results found.\n"
    header = ["File", "Mutants", *COLUMNS, "Score"]
    lines = [
        f"### {title}",
        "",
        "| " + " | ".join(header) + " |",
        "|" + "---|" * len(header),
    ]
    total = Counter()
    for name, counts in rows.items():
        if not counts:
            continue  # files with nothing to mutate, e.g. __init__.py
        total.update(counts)
        other = counts["other"] + counts["not runnable"] + counts["skipped"] + counts["type check"]
        cells = [counts[c] for c in COLUMNS[:-1]] + [other]
        lines.append(
            f"| {name} | {sum(counts.values())} | "
            + " | ".join(map(str, cells))
            + f" | {score(counts)} |"
        )
    other = total["other"] + total["not runnable"] + total["skipped"] + total["type check"]
    cells = [total[c] for c in COLUMNS[:-1]] + [other]
    lines.append(
        f"| **All** | **{sum(total.values())}** | "
        + " | ".join(f"**{c}**" for c in cells)
        + f" | **{score(total)}** |"
    )
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--equivalent", type=Path, help="file of mutant IDs judged equivalent")
    args = parser.parse_args()
    equivalent = load_equivalent(args.equivalent)
    print(table("Backend: mutmut 3.9.0, app/services", backend(equivalent)))
    print(table("Frontend: StrykerJS 9.6.1, lib/", frontend(equivalent)))


if __name__ == "__main__":
    main()
