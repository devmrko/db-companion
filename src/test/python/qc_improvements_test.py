import asyncio
from collections import Counter
from copy import deepcopy
import json
from pathlib import Path
import runpy
import tempfile
import time
import unittest
from unittest.mock import patch

import httpx
from python_foundation.browser import BrowserDriver, PageSnapshot
from scenario_qc.artifacts import Artifacts, digest
from scenario_qc.cycle import source_snapshot
from scenario_qc.execution_policy import ExecutionBlocked
from scenario_qc.journeys import Journey, JourneyStage, contract_digest
from scenario_qc.local_targets import local_target_id
from scenario_qc.models import Check, Target
from scenario_qc.portal import create_app
from scenario_qc.specifications import ApplicationSpecification
from scenario_qc.target_run import run_target


SPEC = {
    "application": "Synthetic contract check",
    "evidence_basis": ["source"],
    "prerequisites": [],
    "screens": [{
        "id": "home", "title": "Home", "requires": [],
        "flows": [["Read synthetic value", "read", "Open page → Inspect value", "Synthetic value shown"]],
    }],
}
CASE_ID = "home-01-ready"
ROOT = Path(__file__).resolve().parents[3]


class SpecificationGuardTest(unittest.TestCase):
    def test_case_guard_detects_weakened_contracts(self):
        guard = runpy.run_path(str(ROOT / "scripts/scenario/qc-contract-check.py"))
        compile_cases, changes = guard["case_contracts"], guard["contract_changes"]
        previous = compile_cases(json.dumps(SPEC))
        self.assertEqual(changes(previous, compile_cases(json.dumps(SPEC, indent=4))), {})

        for position, replacement, field in [
            (2, "Open page", "steps"),
            (3, "Some output exists", "expected"),
        ]:
            with self.subTest(field=field):
                changed = deepcopy(SPEC)
                changed["screens"][0]["flows"][0][position] = replacement
                self.assertIn(field, changes(previous, compile_cases(json.dumps(changed)))[CASE_ID])

        removed = deepcopy(SPEC)
        removed["screens"][0]["test_variants"] = [["ready"]]
        self.assertEqual(
            changes(previous, compile_cases(json.dumps(removed)))["home-01-failure"], ("case removed",)
        )

        added = deepcopy(SPEC)
        added["screens"][0]["flows"].append(["Read second value", "read", "Inspect", "Second value shown"])
        self.assertEqual(changes(previous, compile_cases(json.dumps(added))), {})


class SyntheticBrowser(BrowserDriver):
    async def start(self):
        pass

    async def close(self):
        pass

    async def goto(self, _url):
        pass

    async def snapshot(self):
        return PageSnapshot(
            url="http://localhost:8000", title="Synthetic", fingerprint="fixture", text="Synthetic", elements=[]
        )

    async def check(self, kind, selector="", value=""):
        return selector in {"#build", "#home", "#value"}

    async def screenshot(self, path):
        path.write_text("synthetic browser observation")


def synthetic_project(repo):
    def write(name, payload):
        (config_dir / name).write_text(json.dumps(payload))

    config_dir = repo / "qc"
    config_dir.mkdir()
    template = repo / "src/main/resources/templates/home.html"
    template.parent.mkdir(parents=True)
    template.write_text('<p id="value">Synthetic</p>')
    spec = ApplicationSpecification.model_validate(SPEC)
    config = config_dir / "project.json"
    write("project.json", {"name": spec.application, "repo": "..", "environment_file": "environment.json"})
    write("specification.json", spec.model_dump(mode="json"))
    source = source_snapshot(repo)
    write("reviewed-source.json", {**source, "specification_digest": digest(spec)})
    write("environment.json", {
        "ready": True, "verified_at_epoch": time.time(), "served_source_digest": source["source_digest"],
    })
    def stage(stage_id, selector):
        return JourneyStage(id=stage_id, title=stage_id, checks=[Check(kind="visible", selector=selector)])

    journey = Journey(
        id="home", goal="Read synthetic value", variant="ready", expectation_source="user",
        target=Target(url="http://localhost:8000", build="synthetic", build_selector="#build"),
        initial=stage("initial", "#home"), stages=[stage("read", "#value")],
    )
    write("journey.json", journey.model_dump(mode="json"))
    write("bindings.json", {"bindings": [{
        "id": "read", "case_ids": [CASE_ID], "kind": "journey", "evidence_scope": "live_case",
        "specification_digest": digest(spec), "journey_contract_digest": contract_digest(journey),
        "journey": "journey.json",
    }]})
    token = "synthetic-local-qc-token-for-in-process-tests"
    (config_dir / "token").touch(mode=0o600)
    (config_dir / "token").write_text(token)
    write("execution-policy.json", {"token_file": "token"})
    return config, token


class LedgerContractTest(unittest.TestCase):
    def test_response_loss_after_commit_does_not_repeat_run_or_browser(self):
        for lost in ({"run"}, {"version"}, {"run", "version"}):
            with self.subTest(lost=lost):
                asyncio.run(self.exercise(lost=lost))

    def test_incomplete_or_mismatched_preflight_blocks_before_browser(self):
        for update in ({"history_complete": False}, {"specification_digest": "0" * 64}):
            with self.subTest(update=update):
                asyncio.run(self.exercise(preflight_update=update))

    async def exercise(self, *, lost=(), preflight_update=None):
        with tempfile.TemporaryDirectory() as work:
            repo = Path(work)
            config, token = synthetic_project(repo)
            app = create_app([config], [], api_database=repo / "ledger.sqlite3", api_token=token)
            transport = httpx.ASGITransport(app=app)
            puts = Counter()
            dropped = set()

            async def respond(request):
                path = request.url.path
                response = await transport.handle_async_request(request)
                if request.method == "PUT":
                    kind = "run" if "/runs/" in path else "version"
                    puts[kind] += 1
                    if kind in lost and kind not in dropped:
                        self.assertEqual(response.status_code, 201, path)
                        dropped.add(kind)
                        await response.aclose()
                        raise httpx.ReadError("synthetic response lost after commit", request=request)
                if path.endswith("/execution-preflight") and preflight_update:
                    self.assertEqual(response.status_code, 200)
                    payload = json.loads(await response.aread())
                    await response.aclose()
                    return httpx.Response(200, json={**payload, **preflight_update})
                return response

            def client(_settings, base_url):
                return httpx.AsyncClient(transport=httpx.MockTransport(respond), base_url=base_url)

            with (
                patch("scenario_qc.execution_policy.async_http_client", side_effect=client),
                patch("scenario_qc.cycle.driver_for", side_effect=lambda _target: SyntheticBrowser()) as browser,
            ):
                if preflight_update:
                    with self.assertRaisesRegex(ExecutionBlocked, "incomplete or mismatched official history"):
                        await run_target(config, Artifacts(repo / "blocked"))
                    browser.assert_not_called()
                    self.assertFalse(puts)
                    return

                first = await run_target(config, Artifacts(repo / "first"))
                self.assertEqual(first["executed_bindings"], ["read"])
                self.assertEqual(first["confirmed_results"][0]["status"], "PASS")
                second = await run_target(config, Artifacts(repo / "second"))
                self.assertEqual(second["executed_bindings"], [])
                browser.assert_called_once()
                self.assertEqual(puts, {"version": 1, "run": 1})
                self.assertEqual(dropped, lost)

            async with httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8766") as official:
                response = await official.get(
                    f"/api/v1/targets/{local_target_id(config)}/execution-preflight",
                    params={"case_id": CASE_ID}, headers={"Authorization": f"Bearer {token}"},
                )
                self.assertEqual(response.status_code, 200)
                row = response.json()
                self.assertTrue(row["history_complete"])
                # An API-only historical PASS blocks replay when the local current view has no PASS.
                self.assertEqual(row["disposition"], "approval_required")
                self.assertEqual(
                    [(item["run_id"], item["status"]) for item in row["history"]],
                    [(first["published_run"], "PASS")],
                )
