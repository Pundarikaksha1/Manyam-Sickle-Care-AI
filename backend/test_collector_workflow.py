"""PHASE 3 — End-to-End Backend, RBAC & Lifecycle Tests for Sample Collector Workflow."""

from __future__ import annotations

import gc
import io
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import collector_store
import main
import report_store
import security_store


class TestPhase3CollectorWorkflow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmpdir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        cls._test_db = Path(cls._tmpdir.name) / "test_collector.db"
        cls._orig_sec_db = security_store.DB_PATH
        cls._orig_rep_db = report_store.DB_PATH
        cls._orig_col_db = collector_store.DB_PATH

        security_store.DB_PATH = cls._test_db
        report_store.DB_PATH = cls._test_db
        collector_store.DB_PATH = cls._test_db

        report_store.init_db()
        security_store.init_security_db()
        collector_store.init_collector_db()

        main.app.state.models_event = getattr(main.app.state, "models_event", None) or __import__("threading").Event()
        main.app.state.models_ready = False
        cls.client = TestClient(main.app)

        cls.asha_headers = cls._login("ashaworker@ytc", "Ashaworker@ytc")
        cls.col1_headers = cls._login("sample@ytc", "Sample@ytc")
        cls.col2_headers = cls._login("collector2@ytc", "Collector2@ytc")
        cls.lab_headers = cls._login("laboratory@ytc", "Laboratoy@ytc")

    @classmethod
    def tearDownClass(cls):
        security_store.DB_PATH = cls._orig_sec_db
        report_store.DB_PATH = cls._orig_rep_db
        collector_store.DB_PATH = cls._orig_col_db
        gc.collect()
        cls._tmpdir.cleanup()

    @classmethod
    def _login(cls, username: str, password: str) -> dict[str, str]:
        resp = cls.client.post("/api/v1/auth/login", json={"username": username, "password": password})
        assert resp.status_code == 200, f"Login failed for {username}: {resp.text}"
        return {"Authorization": f"Bearer {resp.json()['token']}"}

    def test_01_collector_login_profile_and_invalid_auth(self):
        bad = self.client.post("/api/v1/auth/login", json={"username": "sample@ytc", "password": "wrong"})
        self.assertEqual(bad.status_code, 401)

        me = self.client.get("/api/v1/auth/me", headers=self.col1_headers)
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["user"]["role"], "collector")

        prof = self.client.get("/api/v1/collector/profile", headers=self.col1_headers)
        self.assertEqual(prof.status_code, 200)
        self.assertEqual(prof.json()["profile"]["staff_id"], "COL-001")

    def test_02_assignment_isolation_consent_gate_and_full_lifecycle(self):
        # 1. ASHA registers three patients (P1 consented, P2 pending consent, P3 consented -> col2)
        p1 = self.client.post(
            "/api/v1/workflow/patients",
            headers=self.asha_headers,
            json={
                "patient_id": "MS-9001",
                "full_name": "Kaveri Devi",
                "age": 26,
                "gender": "Female",
                "village": "Araku",
                "phc_id": "PHC-ARK-01",
                "consent_status": "RECORDED",
            },
        )
        self.assertEqual(p1.status_code, 200)

        p2 = self.client.post(
            "/api/v1/workflow/patients",
            headers=self.asha_headers,
            json={
                "patient_id": "MS-9002",
                "full_name": "Mohan Rao",
                "age": 31,
                "gender": "Male",
                "village": "Dumbriguda",
                "phc_id": "PHC-DMB-01",
                "consent_status": "PENDING",
            },
        )
        self.assertEqual(p2.status_code, 200)

        p3 = self.client.post(
            "/api/v1/workflow/patients",
            headers=self.asha_headers,
            json={
                "patient_id": "MS-9003",
                "full_name": "Swathi G.",
                "age": 22,
                "gender": "Female",
                "village": "Paderu",
                "phc_id": "PHC-PDR-01",
                "consent_status": "RECORDED",
            },
        )
        self.assertEqual(p3.status_code, 200)

        # Unassigned patient P4 must never be visible to any collector
        p4 = self.client.post(
            "/api/v1/workflow/patients",
            headers=self.asha_headers,
            json={
                "patient_id": "MS-9004",
                "full_name": "Unassigned Patient",
                "village": "Hukumpeta",
                "phc_id": "PHC-HKM-01",
                "consent_status": "RECORDED",
            },
        )
        self.assertEqual(p4.status_code, 200)

        a1 = self.client.post(
            "/api/v1/workflow/assignments",
            headers=self.asha_headers,
            json={"patient_id": "MS-9001", "collector_user_id": "USR-COLL-001", "priority": "HIGH"},
        ).json()["assignment"]
        a2 = self.client.post(
            "/api/v1/workflow/assignments",
            headers=self.asha_headers,
            json={"patient_id": "MS-9002", "collector_user_id": "USR-COLL-001", "priority": "URGENT"},
        ).json()["assignment"]
        a3 = self.client.post(
            "/api/v1/workflow/assignments",
            headers=self.asha_headers,
            json={"patient_id": "MS-9003", "collector_user_id": "USR-COLL-002", "priority": "ROUTINE"},
        ).json()["assignment"]

        # 2. Visibility check: COL-001 sees ONLY MS-9001 & MS-9002
        vis = self.client.get("/api/v1/collector/assigned-patients", headers=self.col1_headers).json()
        vis_pids = {p["patient_id"] for p in vis["patients"]}
        self.assertEqual(vis_pids, {"MS-9001", "MS-9002"})

        # Cross-collector isolation: COL-001 cannot verify COL-002's assignment
        cross = self.client.post(
            f"/api/v1/collector/assignments/{a3['assignment_id']}/verify",
            headers=self.col1_headers,
            json={"identity_method": "Demographic match"},
        )
        self.assertEqual(cross.status_code, 403)

        # 3. Consent gate: MS-9002 lacks consent -> collector blocked AND cannot alter consent themselves
        no_consent = self.client.post(
            f"/api/v1/collector/assignments/{a2['assignment_id']}/verify",
            headers=self.col1_headers,
            json={"identity_method": "Demographic match"},
        )
        self.assertEqual(no_consent.status_code, 409)

        collector_consent_tamper = self.client.post(
            "/api/v1/workflow/patients/MS-9002/consent",
            headers=self.col1_headers,
        )
        self.assertEqual(collector_consent_tamper.status_code, 403)

        # ASHA records consent -> now verification succeeds
        self.assertEqual(
            self.client.post("/api/v1/workflow/patients/MS-9002/consent", headers=self.asha_headers).status_code,
            200,
        )

        # 4. State transition enforcement: cannot collect before identity verification
        pre_collect = self.client.post(
            "/api/v1/collector/collections",
            headers=self.col1_headers,
            json={
                "assignment_id": a1["assignment_id"],
                "collection_timestamp": "2026-12-28T14:15",
                "collection_location": "Araku Sub-Center",
                "sample_condition": "GOOD",
            },
        )
        self.assertEqual(pre_collect.status_code, 409)

        self.assertEqual(
            self.client.post(
                f"/api/v1/collector/assignments/{a1['assignment_id']}/verify",
                headers=self.col1_headers,
                json={"identity_method": "Demographic match"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/collector/assignments/{a2['assignment_id']}/verify",
                headers=self.col1_headers,
                json={"identity_method": "Demographic match"},
            ).status_code,
            200,
        )

        # 5. Unique Sample ID, QR privacy & Duplicate submission prevention
        col_req = {
            "assignment_id": a1["assignment_id"],
            "collection_timestamp": "2026-12-28T14:20",
            "collection_location": "Araku Sub-Center",
            "sample_type": "Peripheral Venous Blood (EDTA)",
            "volume_ml": 2.0,
            "sample_condition": "GOOD",
            "idempotency_key": "idem-p1-001",
        }
        c1 = self.client.post("/api/v1/collector/collections", headers=self.col1_headers, json=col_req)
        self.assertEqual(c1.status_code, 200)
        s1 = c1.json()["sample"]
        self.assertRegex(s1["sample_id"], r"^MSC-SMP-[A-F0-9]{8}$")
        self.assertNotEqual(s1["sample_id"], "MS-9001")
        self.assertTrue(s1["qr_token"].startswith(f"MSC-QR:{s1['sample_id']}:"))
        self.assertNotIn("Kaveri", s1["qr_token"])
        self.assertNotIn("Araku", s1["qr_token"])
        self.assertNotIn("MS-9001", s1["qr_token"])

        # Same idempotency key safely prevents duplicate creation
        c1_replay = self.client.post("/api/v1/collector/collections", headers=self.col1_headers, json=col_req)
        self.assertEqual(c1_replay.status_code, 200)
        self.assertTrue(c1_replay.json()["sample"]["duplicate_prevented"])

        # Different key on same assignment must fail cleanly (409)
        c1_dup = self.client.post(
            "/api/v1/collector/collections",
            headers=self.col1_headers,
            json={**col_req, "idempotency_key": "idem-p1-different"},
        )
        self.assertEqual(c1_dup.status_code, 409)

        # Collect MS-9002 as s2 to test laboratory rejection path too
        s2 = self.client.post(
            "/api/v1/collector/collections",
            headers=self.col1_headers,
            json={
                "assignment_id": a2["assignment_id"],
                "collection_timestamp": "2026-12-28T14:25",
                "collection_location": "Dumbriguda Camp",
                "sample_condition": "HEMOLYZED_RISK",
                "idempotency_key": "idem-p2-001",
            },
        ).json()["sample"]

        # 6. Transfer + Lab Technician Receipt Acknowledgement + Accept / Reject
        for sid in (s1["sample_id"], s2["sample_id"]):
            tr_resp = self.client.post(
                "/api/v1/collector/transfers",
                headers=self.col1_headers,
                json={
                    "sample_id": sid,
                    "laboratory_id": "LAB-MANYAM-01",
                    "receiving_technician_user_id": "USR-LAB-001",
                    "transferred_at": "2026-12-28T15:00",
                    "handover_notes": "Sealed cold chain box #4",
                },
            )
            self.assertEqual(tr_resp.status_code, 200)
            self.assertEqual(tr_resp.json()["transfer"]["receipt_acknowledged"], 0)

        # Collector MUST NOT be able to acknowledge their own transfer receipt!
        self.assertEqual(
            self.client.post(
                f"/api/v1/lab/samples/{s1['sample_id']}/acknowledge-receipt",
                headers=self.col1_headers,
                json={"notes": "Self ack attempt"},
            ).status_code,
            403,
        )

        # Lab Technician acknowledges both, accepts s1 -> IN_PROCESSING, rejects s2
        self.assertEqual(
            self.client.post(
                f"/api/v1/lab/samples/{s1['sample_id']}/acknowledge-receipt",
                headers=self.lab_headers,
                json={"notes": "Verified barcode & seal"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/lab/samples/{s1['sample_id']}/decision",
                headers=self.lab_headers,
                json={"decision": "ACCEPT", "reason": "Intact sample"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/lab/samples/{s1['sample_id']}/start-processing",
                headers=self.lab_headers,
            ).status_code,
            200,
        )

        self.assertEqual(
            self.client.post(
                f"/api/v1/lab/samples/{s2['sample_id']}/acknowledge-receipt",
                headers=self.lab_headers,
                json={"notes": "Received hemolyzed"},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/lab/samples/{s2['sample_id']}/decision",
                headers=self.lab_headers,
                json={"decision": "REJECT", "reason": "Visible severe hemolysis on receipt"},
            ).status_code,
            200,
        )

        # 7. Dashboard counts, history search/pagination, notifications & immutable custody audit
        dash = self.client.get("/api/v1/collector/dashboard", headers=self.col1_headers).json()["counts"]
        self.assertEqual(dash["assigned_collections"], 2)
        self.assertEqual(dash["pending_collections"], 0)
        self.assertEqual(dash["collected_samples"], 2)
        self.assertEqual(dash["samples_transferred"], 2)
        self.assertEqual(dash["rejected_samples"], 1)

        hist_page = self.client.get(
            "/api/v1/collector/history?q=Araku&status=IN_PROCESSING&page=1&page_size=5",
            headers=self.col1_headers,
        ).json()
        self.assertEqual(hist_page["total"], 1)
        self.assertEqual(hist_page["items"][0]["sample_id"], s1["sample_id"])

        notif = self.client.get("/api/v1/collector/notifications", headers=self.col1_headers).json()
        self.assertGreaterEqual(notif["unread_count"], 1)

    def test_04_patient_list_reports_active_assignment(self):
        def listed():
            rows = self.client.get("/api/v1/workflow/patients", headers=self.asha_headers).json()["patients"]
            return next(row for row in rows if row["patient_id"] == "MS-9100")

        created = self.client.post(
            "/api/v1/workflow/patients",
            headers=self.asha_headers,
            json={
                "patient_id": "MS-9100", "full_name": "Listed Patient", "age": 30, "gender": "Female",
                "village": "Araku", "phc_id": "PHC-ARK-01", "consent_status": "RECORDED",
            },
        )
        self.assertEqual(created.status_code, 200)
        self.assertIsNone(listed()["active_assignment"])

        request = {"patient_id": "MS-9100", "collector_user_id": "USR-COLL-001", "priority": "HIGH"}
        first = self.client.post("/api/v1/workflow/assignments", headers=self.asha_headers, json=request)
        self.assertEqual(first.status_code, 200, first.text)
        aid = first.json()["assignment"]["assignment_id"]
        active = listed()["active_assignment"]
        self.assertEqual(active["assignment_id"], aid)
        self.assertEqual(active["status"], "ASSIGNED")
        self.assertEqual(active["priority"], "HIGH")
        self.assertTrue(active["collector_name"])
        self.assertEqual(
            self.client.post("/api/v1/workflow/assignments", headers=self.asha_headers, json=request).status_code, 409
        )

        # A lab rejection frees the patient for a fresh collection.
        with sqlite3.connect(self._test_db) as conn:
            conn.execute("UPDATE collection_assignments SET status = 'REJECTED_BY_LAB' WHERE assignment_id = ?", (aid,))
        self.assertIsNone(listed()["active_assignment"])
        self.assertEqual(
            self.client.post("/api/v1/workflow/assignments", headers=self.asha_headers, json=request).status_code, 200
        )

    def test_03_collector_blocked_from_ai_clinical_lab_and_audit_routes(self):
        img = Image.new("RGB", (64, 64), (240, 235, 240))
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        png = buf.getvalue()

        blocked_calls = [
            self.client.post("/api/v1/analyze-smear", headers=self.col1_headers, files={"file": ("a.png", png, "image/png")}),
            self.client.post("/api/v1/detect-rbc", headers=self.col1_headers, files={"file": ("a.png", png, "image/png")}),
            self.client.get("/api/v1/reports", headers=self.col1_headers),
            self.client.get("/api/v1/analyses", headers=self.col1_headers),
            self.client.post(
                "/api/v1/analyses/fake-id/review",
                headers=self.col1_headers,
                json={"reviewer_name": "X", "review_status": "Approved", "ai_agreement": "Agree"},
            ),
            self.client.get("/api/v1/workflow/patients", headers=self.col1_headers),
            self.client.get("/api/v1/admin/users", headers=self.col1_headers),
            self.client.get("/api/v1/admin/audit-logs", headers=self.col1_headers),
            self.client.get("/api/v1/lab/incoming-samples", headers=self.col1_headers),
        ]
        for resp in blocked_calls:
            self.assertEqual(resp.status_code, 403, f"Expected 403, got {resp.status_code}: {resp.text}")

        # Verify SQLite triggers block deleting custody or audit events
        conn = sqlite3.connect(str(self._test_db))
        try:
            with self.assertRaises(sqlite3.DatabaseError):
                conn.execute("DELETE FROM custody_events")
            with self.assertRaises(sqlite3.DatabaseError):
                conn.execute("DELETE FROM audit_logs")
        finally:
            conn.close()


if __name__ == "__main__":
    unittest.main()
