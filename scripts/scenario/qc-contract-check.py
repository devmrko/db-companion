"""Compare compiled case contracts and exercise the installed QC API consumer."""

from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from scenario_qc.specifications import ApplicationSpecification, compile_scenarios


ROOT = Path(__file__).resolve().parents[2]
SPECIFICATION = Path("qc/specification.json")
REVIEW_FIELDS = (
    "screen", "goal", "variant", "preconditions", "preparation_order", "preparation_steps",
    "steps", "expected", "input_case_digest",
)


def case_contracts(raw):
    spec = ApplicationSpecification.model_validate_json(raw)
    compiled = compile_scenarios(spec)
    return {case["id"]: {field: case.get(field) for field in REVIEW_FIELDS} for case in compiled["cases"]}


def contract_changes(previous, candidate):
    changes = {}
    for case_id, contract in sorted(previous.items()):
        if case_id not in candidate:
            changes[case_id] = ("case removed",)
            continue
        fields = tuple(field for field in REVIEW_FIELDS if contract[field] != candidate[case_id][field])
        if fields:
            changes[case_id] = fields
    return changes


def main(base):
    reference = subprocess.check_output(
        ["git", "rev-parse", "--verify", "--end-of-options", f"{base}^{{commit}}"], cwd=ROOT, text=True
    ).strip()
    previous = subprocess.check_output(["git", "show", f"{reference}:{SPECIFICATION}"], cwd=ROOT)
    current = (ROOT / SPECIFICATION).read_bytes()
    changes = contract_changes(case_contracts(previous), case_contracts(current))
    for case_id, fields in changes.items():
        print(f"QC contract review {case_id}: {', '.join(fields)}", file=sys.stderr)

    work = ROOT / ".run" / "qc-contract-tests"
    work.mkdir(mode=0o700, parents=True, exist_ok=True)
    suite = unittest.defaultTestLoader.discover(str(ROOT / "src/test/python"), "qc_improvements_test.py")
    with tempfile.TemporaryDirectory(dir=work) as temp:
        previous_temp = tempfile.tempdir
        tempfile.tempdir = temp
        try:
            result = unittest.TextTestRunner(verbosity=2).run(suite)
        finally:
            tempfile.tempdir = previous_temp
    return int(bool(changes) or not result.wasSuccessful())


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
