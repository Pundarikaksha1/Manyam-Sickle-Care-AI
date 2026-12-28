"""Non-destructive SQLite persistence and state machine for Sample Collector workflows.

Reuses ``manyam_reports.db`` alongside ``analysis_records``, ``users``, and
``audit_logs`` while keeping every patient, collection task, sample, transfer,
and chain-of-custody event normalized, auditable, and strictly permission-scoped.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from security_store import init_security_db, log_audit

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "manyam_reports.db"

_col_lock = threading.Lock()
_QR_SECRET = os.environ.get("MANYAM_QR_HMAC_SECRET", "manyam-phase3-sample-qr-secret").encode("utf-8")

SAMPLE_ID_PATTERN = re.compile(r"^MSC-SMP-[A-F0-9]{8}$")
VALID_PRIORITIES = {"ROUTINE", "HIGH", "URGENT"}
# Statuses that free a patient for a new collection task; any other is active.
REASSIGNABLE_STATUSES = ("REJECTED_BY_LAB", "IN_PROCESSING")
VALID_CONDITIONS = {"GOOD", "ADEQUATE", "LOW_VOLUME", "HEMOLYZED_RISK", "CLOTTED_RISK"}

VALID_STATUS_TRANSITIONS: dict[str, set[str]] = {
    "ASSIGNED": {"IDENTITY_VERIFIED"},
    "IDENTITY_VERIFIED": {"COLLECTED"},
    "COLLECTED": {"TRANSFERRED"},
    "TRANSFERRED": {"RECEIVED_BY_LAB"},
    "RECEIVED_BY_LAB": {"ACCEPTED_BY_LAB", "REJECTED_BY_LAB"},
    "ACCEPTED_BY_LAB": {"IN_PROCESSING"},
    "REJECTED_BY_LAB": set(),
    "IN_PROCESSING": set(),
}


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _validate_transition(current_status: str, target_status: str) -> None:
    allowed = VALID_STATUS_TRANSITIONS.get(current_status, set())
    if target_status not in allowed:
        raise ValueError(
            f"Invalid workflow transition from '{current_status}' to '{target_status}'."
        )


def _generate_unique_sample_id(conn: sqlite3.Connection, patient_id: str) -> str:
    for _ in range(16):
        candidate = f"MSC-SMP-{secrets.token_hex(4).upper()}"
        if candidate == patient_id:
            continue
        exists = conn.execute(
            "SELECT 1 FROM sample_collections WHERE sample_id = ?",
            (candidate,),
        ).fetchone()
        if exists is None:
            return candidate
    raise RuntimeError("Could not allocate a unique Sample ID.")


def generate_secure_qr_token(sample_id: str, collection_timestamp: str) -> str:
    """Create a non-PII opaque sample QR token containing only sample_id and HMAC tag."""
    if not SAMPLE_ID_PATTERN.match(sample_id):
        raise ValueError("Invalid Sample ID format for QR token generation.")
    msg = f"{sample_id}|{collection_timestamp}".encode("utf-8")
    sig = hmac.new(_QR_SECRET, msg, hashlib.sha256).hexdigest()[:12].upper()
    return f"MSC-QR:{sample_id}:{sig}"


def init_collector_db() -> None:
    """Create workflow tables idempotently without modifying or wiping existing tables."""
    init_security_db()
    with _col_lock, _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS phc_facilities (
                phc_id TEXT PRIMARY KEY,
                phc_name TEXT NOT NULL,
                mandal TEXT NOT NULL,
                district TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS laboratories (
                lab_id TEXT PRIMARY KEY,
                lab_name TEXT NOT NULL,
                phc_id TEXT NOT NULL,
                location TEXT NOT NULL,
                FOREIGN KEY(phc_id) REFERENCES phc_facilities(phc_id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS collector_profiles (
                user_id TEXT PRIMARY KEY,
                staff_id TEXT NOT NULL,
                phc_id TEXT NOT NULL,
                phone TEXT,
                zone TEXT,
                FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE,
                FOREIGN KEY(phc_id) REFERENCES phc_facilities(phc_id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS patient_records (
                patient_id TEXT PRIMARY KEY,
                full_name TEXT NOT NULL,
                age INTEGER,
                gender TEXT,
                village TEXT NOT NULL,
                mandal TEXT,
                district TEXT,
                phc_id TEXT NOT NULL,
                consent_status TEXT NOT NULL DEFAULT 'PENDING',
                consent_recorded_at TEXT,
                consent_recorded_by TEXT,
                registered_by_user_id TEXT,
                care_status TEXT NOT NULL DEFAULT 'REGISTERED',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY(phc_id) REFERENCES phc_facilities(phc_id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS collection_assignments (
                assignment_id TEXT PRIMARY KEY,
                patient_id TEXT NOT NULL,
                collector_user_id TEXT NOT NULL,
                assigned_by_user_id TEXT NOT NULL,
                phc_id TEXT NOT NULL,
                assigned_date TEXT NOT NULL,
                priority TEXT NOT NULL DEFAULT 'ROUTINE',
                status TEXT NOT NULL DEFAULT 'ASSIGNED',
                identity_verified INTEGER NOT NULL DEFAULT 0,
                identity_verified_method TEXT,
                identity_verified_at TEXT,
                consent_verified_by_collector INTEGER NOT NULL DEFAULT 0,
                consent_verified_at TEXT,
                notes TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY(patient_id) REFERENCES patient_records(patient_id),
                FOREIGN KEY(collector_user_id) REFERENCES users(user_id),
                FOREIGN KEY(phc_id) REFERENCES phc_facilities(phc_id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sample_collections (
                sample_id TEXT PRIMARY KEY,
                idempotency_key TEXT UNIQUE,
                assignment_id TEXT NOT NULL UNIQUE,
                patient_id TEXT NOT NULL,
                collector_user_id TEXT NOT NULL,
                phc_id TEXT NOT NULL,
                laboratory_id TEXT,
                collection_timestamp TEXT NOT NULL,
                collection_location TEXT NOT NULL,
                sample_type TEXT NOT NULL,
                volume_ml REAL,
                sample_condition TEXT NOT NULL,
                collector_notes TEXT,
                consent_verification_status TEXT NOT NULL,
                identity_verification_method TEXT NOT NULL,
                qr_token TEXT NOT NULL UNIQUE,
                qr_generated_at TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                CHECK (sample_id != patient_id),
                FOREIGN KEY(assignment_id) REFERENCES collection_assignments(assignment_id),
                FOREIGN KEY(patient_id) REFERENCES patient_records(patient_id),
                FOREIGN KEY(collector_user_id) REFERENCES users(user_id),
                FOREIGN KEY(phc_id) REFERENCES phc_facilities(phc_id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sample_transfers (
                transfer_id TEXT PRIMARY KEY,
                sample_id TEXT NOT NULL UNIQUE,
                collector_user_id TEXT NOT NULL,
                laboratory_id TEXT NOT NULL,
                receiving_technician_user_id TEXT NOT NULL,
                receiving_technician_name TEXT NOT NULL,
                transferred_at TEXT NOT NULL,
                handover_notes TEXT,
                transfer_status TEXT NOT NULL,
                receipt_acknowledged INTEGER NOT NULL DEFAULT 0,
                receipt_acknowledged_at TEXT,
                receipt_acknowledged_by_user_id TEXT,
                lab_decision TEXT,
                lab_decision_reason TEXT,
                lab_decision_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY(sample_id) REFERENCES sample_collections(sample_id),
                FOREIGN KEY(collector_user_id) REFERENCES users(user_id),
                FOREIGN KEY(laboratory_id) REFERENCES laboratories(lab_id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS custody_events (
                event_id TEXT PRIMARY KEY,
                sample_id TEXT,
                assignment_id TEXT,
                event_type TEXT NOT NULL,
                actor_user_id TEXT NOT NULL,
                actor_role TEXT NOT NULL,
                from_status TEXT,
                to_status TEXT NOT NULL,
                notes TEXT,
                details_json TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS collector_notifications (
                notification_id TEXT PRIMARY KEY,
                recipient_user_id TEXT NOT NULL,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                related_sample_id TEXT,
                related_assignment_id TEXT,
                severity TEXT NOT NULL DEFAULT 'info',
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                read_at TEXT
            )
            """
        )

        # Immutable chain-of-custody ledger triggers
        conn.execute(
            """
            CREATE TRIGGER IF NOT EXISTS trg_custody_no_update
            BEFORE UPDATE ON custody_events
            BEGIN
                SELECT RAISE(ABORT, 'custody_events is append-only');
            END;
            """
        )
        conn.execute(
            """
            CREATE TRIGGER IF NOT EXISTS trg_custody_no_delete
            BEFORE DELETE ON custody_events
            BEGIN
                SELECT RAISE(ABORT, 'custody_events is append-only');
            END;
            """
        )

        conn.execute("CREATE INDEX IF NOT EXISTS idx_ca_collector ON collection_assignments(collector_user_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_ca_status ON collection_assignments(status)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sc_collector ON sample_collections(collector_user_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sc_status ON sample_collections(status)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_st_status ON sample_transfers(transfer_status)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_cn_recipient ON collector_notifications(recipient_user_id, is_read)")

        # Reference facilities & collector staff metadata (no fake patients/samples!)
        for row in (
            ("PHC-ARK-01", "Araku Valley PHC", "Araku Valley", "Alluri Sitharama Raju"),
            ("PHC-PDR-01", "Paderu Area Hospital PHC", "Paderu", "Alluri Sitharama Raju"),
            ("PHC-DMB-01", "Dumbriguda PHC", "Dumbriguda", "Alluri Sitharama Raju"),
            ("PHC-HKM-01", "Hukumpeta PHC", "Hukumpeta", "Alluri Sitharama Raju"),
        ):
            conn.execute(
                "INSERT OR IGNORE INTO phc_facilities (phc_id, phc_name, mandal, district) VALUES (?, ?, ?, ?)",
                row,
            )

        for row in (
            ("LAB-MANYAM-01", "District Sickle Cell Screening Lab — Paderu", "PHC-PDR-01", "Paderu Hub Block A"),
            ("LAB-ARK-02", "Araku PHC Hematology Lab", "PHC-ARK-01", "Araku PHC Ground Floor"),
        ):
            conn.execute(
                "INSERT OR IGNORE INTO laboratories (lab_id, lab_name, phc_id, location) VALUES (?, ?, ?, ?)",
                row,
            )

        for row in (
            ("USR-COLL-001", "COL-001", "PHC-ARK-01", "94400-01001", "Araku & Dumbriguda Cluster"),
            ("USR-COLL-002", "COL-002", "PHC-PDR-01", "94400-01002", "Paderu & Hukumpeta Cluster"),
        ):
            user_exists = conn.execute("SELECT 1 FROM users WHERE user_id = ?", (row[0],)).fetchone()
            if user_exists:
                conn.execute(
                    "INSERT OR IGNORE INTO collector_profiles (user_id, staff_id, phc_id, phone, zone) VALUES (?, ?, ?, ?, ?)",
                    row,
                )

        conn.commit()


def _append_custody_event(
    conn: sqlite3.Connection,
    *,
    sample_id: str | None,
    assignment_id: str | None,
    event_type: str,
    actor_user_id: str,
    actor_role: str,
    from_status: str | None,
    to_status: str,
    notes: str | None = None,
    details: dict[str, Any] | None = None,
) -> str:
    eid = f"EVT-{uuid.uuid4().hex[:12].upper()}"
    conn.execute(
        """
        INSERT INTO custody_events (
            event_id, sample_id, assignment_id, event_type,
            actor_user_id, actor_role, from_status, to_status,
            notes, details_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            eid,
            sample_id,
            assignment_id,
            event_type,
            actor_user_id,
            actor_role,
            from_status,
            to_status,
            notes,
            json.dumps(details) if details is not None else None,
            _utc_now(),
        ),
    )
    return eid


def _notify(
    conn: sqlite3.Connection,
    *,
    recipient_user_id: str,
    title: str,
    message: str,
    related_sample_id: str | None = None,
    related_assignment_id: str | None = None,
    severity: str = "info",
) -> str:
    nid = f"NTF-{uuid.uuid4().hex[:12].upper()}"
    conn.execute(
        """
        INSERT INTO collector_notifications (
            notification_id, recipient_user_id, title, message,
            related_sample_id, related_assignment_id, severity, is_read, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
        """,
        (nid, recipient_user_id, title, message, related_sample_id, related_assignment_id, severity, _utc_now()),
    )
    return nid


# ==========================================
# Reference Lookups
# ==========================================

def list_reference_data() -> dict[str, Any]:
    init_collector_db()
    with _col_lock, _connect() as conn:
        phcs = [dict(r) for r in conn.execute("SELECT * FROM phc_facilities ORDER BY phc_name").fetchall()]
        labs = [dict(r) for r in conn.execute("SELECT * FROM laboratories ORDER BY lab_name").fetchall()]
        collectors = [
            dict(r)
            for r in conn.execute(
                """
                SELECT u.user_id, u.full_name, u.staff_id, u.username, cp.phc_id, cp.zone
                FROM users u
                LEFT JOIN collector_profiles cp ON u.user_id = cp.user_id
                WHERE u.role = 'collector' AND u.is_active = 1
                ORDER BY u.full_name
                """
            ).fetchall()
        ]
        lab_techs = [
            dict(r)
            for r in conn.execute(
                """
                SELECT user_id, full_name, staff_id, username
                FROM users
                WHERE role = 'lab' AND is_active = 1
                ORDER BY full_name
                """
            ).fetchall()
        ]
    return {"phcs": phcs, "laboratories": labs, "collectors": collectors, "lab_technicians": lab_techs}


# ==========================================
# Upstream Workflow: ASHA / PHC Patient & Task Registration
# ==========================================

def register_patient_record(
    *,
    patient_id: str,
    full_name: str,
    age: int | None,
    gender: str | None,
    village: str,
    mandal: str | None,
    district: str | None,
    phc_id: str,
    consent_status: str,
    actor: dict[str, Any],
) -> dict[str, Any]:
    init_collector_db()
    pid = patient_id.strip().upper()
    if not pid or len(pid) < 4:
        raise ValueError("Valid patient_id is required.")
    if SAMPLE_ID_PATTERN.match(pid):
        raise ValueError("Patient ID cannot use the Sample ID format (MSC-SMP-XXXXXXXX).")
    if consent_status not in {"PENDING", "RECORDED"}:
        raise ValueError("consent_status must be PENDING or RECORDED.")
    now = _utc_now()
    with _col_lock, _connect() as conn:
        phc = conn.execute("SELECT 1 FROM phc_facilities WHERE phc_id = ?", (phc_id,)).fetchone()
        if phc is None:
            raise KeyError(f"Unknown PHC facility '{phc_id}'.")
        existing = conn.execute("SELECT * FROM patient_records WHERE patient_id = ?", (pid,)).fetchone()
        if existing is not None:
            raise ValueError(f"Patient '{pid}' already exists.")
        conn.execute(
            """
            INSERT INTO patient_records (
                patient_id, full_name, age, gender, village, mandal, district, phc_id,
                consent_status, consent_recorded_at, consent_recorded_by, registered_by_user_id,
                care_status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REGISTERED', ?, ?)
            """,
            (
                pid,
                full_name.strip(),
                age,
                gender,
                village.strip(),
                mandal,
                district or "Alluri Sitharama Raju",
                phc_id,
                consent_status,
                now if consent_status == "RECORDED" else None,
                actor["user_id"] if consent_status == "RECORDED" else None,
                actor["user_id"],
                now,
                now,
            ),
        )
        row = conn.execute("SELECT * FROM patient_records WHERE patient_id = ?", (pid,)).fetchone()
        conn.commit()
    log_audit(
        action="patient_register",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="patient",
        target_id=pid,
        after_obj={"consent_status": consent_status, "phc_id": phc_id},
    )
    return dict(row)


def record_patient_consent(patient_id: str, actor: dict[str, Any]) -> dict[str, Any]:
    init_collector_db()
    now = _utc_now()
    with _col_lock, _connect() as conn:
        row = conn.execute("SELECT * FROM patient_records WHERE patient_id = ?", (patient_id,)).fetchone()
        if row is None:
            raise KeyError(f"Patient '{patient_id}' not found.")
        before = dict(row)
        conn.execute(
            """
            UPDATE patient_records
            SET consent_status = 'RECORDED', consent_recorded_at = ?, consent_recorded_by = ?, updated_at = ?
            WHERE patient_id = ?
            """,
            (now, actor["user_id"], now, patient_id),
        )
        updated = conn.execute("SELECT * FROM patient_records WHERE patient_id = ?", (patient_id,)).fetchone()
        conn.commit()
    log_audit(
        action="patient_consent_record",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="patient",
        target_id=patient_id,
        before_obj={"consent_status": before["consent_status"]},
        after_obj={"consent_status": "RECORDED"},
    )
    return dict(updated)


def list_workflow_patients(phc_id: str | None = None) -> list[dict[str, Any]]:
    init_collector_db()
    with _col_lock, _connect() as conn:
        if phc_id:
            rows = conn.execute(
                """
                SELECT p.*, pf.phc_name
                FROM patient_records p
                JOIN phc_facilities pf ON p.phc_id = pf.phc_id
                WHERE p.phc_id = ?
                ORDER BY p.created_at DESC
                """,
                (phc_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT p.*, pf.phc_name
                FROM patient_records p
                JOIN phc_facilities pf ON p.phc_id = pf.phc_id
                ORDER BY p.created_at DESC
                """
            ).fetchall()
        active = {
            r["patient_id"]: {k: r[k] for k in ("assignment_id", "status", "priority", "collector_name")}
            for r in conn.execute(
                """
                SELECT ca.patient_id, ca.assignment_id, ca.status, ca.priority, u.full_name AS collector_name
                FROM collection_assignments ca
                LEFT JOIN users u ON ca.collector_user_id = u.user_id
                WHERE ca.status NOT IN (?, ?)
                ORDER BY ca.created_at ASC
                """,
                REASSIGNABLE_STATUSES,
            )
        }
    return [{**dict(r), "active_assignment": active.get(r["patient_id"])} for r in rows]


def assign_collection_task(
    *,
    patient_id: str,
    collector_user_id: str,
    phc_id: str | None,
    priority: str,
    notes: str | None,
    actor: dict[str, Any],
) -> dict[str, Any]:
    init_collector_db()
    prio = priority.strip().upper()
    if prio not in VALID_PRIORITIES:
        raise ValueError(f"Priority must be one of {sorted(VALID_PRIORITIES)}.")
    now = _utc_now()
    aid = f"ASG-{uuid.uuid4().hex[:8].upper()}"
    with _col_lock, _connect() as conn:
        patient = conn.execute("SELECT * FROM patient_records WHERE patient_id = ?", (patient_id,)).fetchone()
        if patient is None:
            raise KeyError(f"Patient '{patient_id}' not found.")
        collector = conn.execute(
            "SELECT * FROM users WHERE user_id = ? AND role = 'collector' AND is_active = 1",
            (collector_user_id,),
        ).fetchone()
        if collector is None:
            raise KeyError(f"Active Sample Collector '{collector_user_id}' not found.")
        active_existing = conn.execute(
            """
            SELECT assignment_id FROM collection_assignments
            WHERE patient_id = ? AND status NOT IN (?, ?)
            """,
            (patient_id, *REASSIGNABLE_STATUSES),
        ).fetchone()
        if active_existing is not None:
            raise ValueError(f"Patient '{patient_id}' already has an active collection assignment ({active_existing['assignment_id']}).")

        resolved_phc = phc_id or patient["phc_id"]
        conn.execute(
            """
            INSERT INTO collection_assignments (
                assignment_id, patient_id, collector_user_id, assigned_by_user_id,
                phc_id, assigned_date, priority, status, notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ASSIGNED', ?, ?, ?)
            """,
            (aid, patient_id, collector_user_id, actor["user_id"], resolved_phc, now[:10], prio, notes, now, now),
        )
        _append_custody_event(
            conn,
            sample_id=None,
            assignment_id=aid,
            event_type="TASK_ASSIGNED",
            actor_user_id=actor["user_id"],
            actor_role=actor["role"],
            from_status="REGISTERED",
            to_status="ASSIGNED",
            notes=notes or f"Assigned {patient_id} to {collector['full_name']}",
        )
        _notify(
            conn,
            recipient_user_id=collector_user_id,
            title="New collection task assigned",
            message=f"{patient['full_name']} ({patient_id}, {patient['village']}) assigned · Priority: {prio}",
            related_assignment_id=aid,
            severity="warning" if prio == "URGENT" else "info",
        )
        created = conn.execute("SELECT * FROM collection_assignments WHERE assignment_id = ?", (aid,)).fetchone()
        conn.commit()
    log_audit(
        action="collection_task_assign",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="assignment",
        target_id=aid,
        after_obj={"patient_id": patient_id, "collector_user_id": collector_user_id, "priority": prio},
    )
    return dict(created)


# ==========================================
# Collector Scoped Queries & Mutations
# ==========================================

def get_collector_dashboard_summary(collector_user_id: str) -> dict[str, Any]:
    init_collector_db()
    with _col_lock, _connect() as conn:
        assigned_count = conn.execute(
            "SELECT COUNT(*) FROM collection_assignments WHERE collector_user_id = ?",
            (collector_user_id,),
        ).fetchone()[0]
        pending_count = conn.execute(
            "SELECT COUNT(*) FROM collection_assignments WHERE collector_user_id = ? AND status IN ('ASSIGNED', 'IDENTITY_VERIFIED')",
            (collector_user_id,),
        ).fetchone()[0]
        collected_count = conn.execute(
            "SELECT COUNT(*) FROM sample_collections WHERE collector_user_id = ?",
            (collector_user_id,),
        ).fetchone()[0]
        transferred_count = conn.execute(
            "SELECT COUNT(*) FROM sample_transfers WHERE collector_user_id = ?",
            (collector_user_id,),
        ).fetchone()[0]
        rejected_count = conn.execute(
            "SELECT COUNT(*) FROM sample_collections WHERE collector_user_id = ? AND status = 'REJECTED_BY_LAB'",
            (collector_user_id,),
        ).fetchone()[0]
        recent_events = [
            dict(r)
            for r in conn.execute(
                """
                SELECT ce.*
                FROM custody_events ce
                LEFT JOIN collection_assignments ca ON ce.assignment_id = ca.assignment_id
                LEFT JOIN sample_collections sc ON ce.sample_id = sc.sample_id
                WHERE ca.collector_user_id = ? OR sc.collector_user_id = ?
                ORDER BY ce.created_at DESC
                LIMIT 8
                """,
                (collector_user_id, collector_user_id),
            ).fetchall()
        ]
    return {
        "counts": {
            "assigned_collections": int(assigned_count),
            "pending_collections": int(pending_count),
            "collected_samples": int(collected_count),
            "samples_transferred": int(transferred_count),
            "rejected_samples": int(rejected_count),
        },
        "recent_events": recent_events,
    }


def list_collector_assigned_patients(
    collector_user_id: str,
    *,
    q: str | None = None,
    status: str | None = None,
    priority: str | None = None,
) -> list[dict[str, Any]]:
    init_collector_db()
    clauses = ["ca.collector_user_id = ?"]
    params: list[Any] = [collector_user_id]
    if status and status != "ALL":
        clauses.append("ca.status = ?")
        params.append(status)
    if priority and priority != "ALL":
        clauses.append("ca.priority = ?")
        params.append(priority.upper())
    if q and q.strip():
        like = f"%{q.strip().lower()}%"
        clauses.append("(LOWER(p.patient_id) LIKE ? OR LOWER(p.full_name) LIKE ? OR LOWER(p.village) LIKE ?)")
        params.extend([like, like, like])
    where = "WHERE " + " AND ".join(clauses)
    with _col_lock, _connect() as conn:
        rows = conn.execute(
            f"""
            SELECT
                ca.assignment_id, ca.patient_id, p.full_name AS patient_name,
                p.age, p.gender, p.village, p.mandal, p.district,
                ca.phc_id, pf.phc_name, p.consent_status, p.consent_recorded_at,
                ca.status AS collection_status, ca.assigned_date, ca.priority,
                ca.identity_verified, ca.identity_verified_method, ca.consent_verified_by_collector,
                sc.sample_id
            FROM collection_assignments ca
            JOIN patient_records p ON ca.patient_id = p.patient_id
            JOIN phc_facilities pf ON ca.phc_id = pf.phc_id
            LEFT JOIN sample_collections sc ON ca.assignment_id = sc.assignment_id
            {where}
            ORDER BY
                CASE ca.priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 ELSE 2 END ASC,
                ca.created_at DESC
            """,
            params,
        ).fetchall()
    return [dict(r) for r in rows]


def verify_collector_assignment(
    assignment_id: str,
    *,
    collector: dict[str, Any],
    identity_method: str,
) -> dict[str, Any]:
    init_collector_db()
    if not identity_method.strip():
        raise ValueError("Identity verification method is required.")
    now = _utc_now()
    with _col_lock, _connect() as conn:
        row = conn.execute(
            """
            SELECT ca.*, p.consent_status
            FROM collection_assignments ca
            JOIN patient_records p ON ca.patient_id = p.patient_id
            WHERE ca.assignment_id = ?
            """,
            (assignment_id,),
        ).fetchone()
        if row is None:
            raise KeyError(f"Collection assignment '{assignment_id}' not found.")
        if row["collector_user_id"] != collector["user_id"]:
            raise PermissionError("Unauthorized: you can verify only patients assigned to you.")
        if row["consent_status"] != "RECORDED":
            raise ValueError("Patient consent is not recorded. Consent must be recorded before collection.")
        if row["status"] == "IDENTITY_VERIFIED":
            return dict(row)
        _validate_transition(row["status"], "IDENTITY_VERIFIED")
        conn.execute(
            """
            UPDATE collection_assignments
            SET status = 'IDENTITY_VERIFIED',
                identity_verified = 1,
                identity_verified_method = ?,
                identity_verified_at = ?,
                consent_verified_by_collector = 1,
                consent_verified_at = ?,
                updated_at = ?
            WHERE assignment_id = ?
            """,
            (identity_method.strip(), now, now, now, assignment_id),
        )
        _append_custody_event(
            conn,
            sample_id=None,
            assignment_id=assignment_id,
            event_type="IDENTITY_AND_CONSENT_VERIFIED",
            actor_user_id=collector["user_id"],
            actor_role=collector["role"],
            from_status=row["status"],
            to_status="IDENTITY_VERIFIED",
            notes=f"Method: {identity_method.strip()} · Consent verified",
        )
        updated = conn.execute("SELECT * FROM collection_assignments WHERE assignment_id = ?", (assignment_id,)).fetchone()
        conn.commit()
    log_audit(
        action="collector_verify_identity_consent",
        result="success",
        user_id=collector["user_id"],
        user_role=collector["role"],
        target_type="assignment",
        target_id=assignment_id,
        after_obj={"status": "IDENTITY_VERIFIED", "identity_method": identity_method.strip()},
    )
    return dict(updated)


def create_sample_collection(
    *,
    assignment_id: str,
    collector: dict[str, Any],
    collection_timestamp: str,
    collection_location: str,
    sample_type: str,
    volume_ml: float | None,
    sample_condition: str,
    collector_notes: str | None,
    identity_verification_method: str,
    requested_sample_id: str | None = None,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    init_collector_db()
    cond = sample_condition.strip().upper()
    if cond not in VALID_CONDITIONS:
        raise ValueError(f"sample_condition must be one of {sorted(VALID_CONDITIONS)}.")
    if not collection_location.strip() or not collection_timestamp.strip():
        raise ValueError("collection_timestamp and collection_location are required.")
    now = _utc_now()

    with _col_lock, _connect() as conn:
        # Idempotency replay prevention
        if idempotency_key and idempotency_key.strip():
            idem_existing = conn.execute(
                "SELECT * FROM sample_collections WHERE idempotency_key = ?",
                (idempotency_key.strip(),),
            ).fetchone()
            if idem_existing is not None:
                if idem_existing["collector_user_id"] != collector["user_id"]:
                    raise PermissionError("Unauthorized duplicate submission key.")
                return {**dict(idem_existing), "duplicate_prevented": True}

        row = conn.execute(
            """
            SELECT ca.*, p.consent_status, p.village
            FROM collection_assignments ca
            JOIN patient_records p ON ca.patient_id = p.patient_id
            WHERE ca.assignment_id = ?
            """,
            (assignment_id,),
        ).fetchone()
        if row is None:
            raise KeyError(f"Collection assignment '{assignment_id}' not found.")
        if row["collector_user_id"] != collector["user_id"]:
            raise PermissionError("Unauthorized: you can collect samples only for assigned patients.")
        if row["consent_status"] != "RECORDED":
            raise ValueError("Cannot collect sample without recorded consent.")

        existing_for_assignment = conn.execute(
            "SELECT * FROM sample_collections WHERE assignment_id = ?",
            (assignment_id,),
        ).fetchone()
        if existing_for_assignment is not None:
            raise ValueError(
                f"Duplicate collection prevented: assignment '{assignment_id}' already has sample '{existing_for_assignment['sample_id']}'."
            )

        # Validate explicit transition (if ASSIGNED and collector verified in guided wizard, verify first or enforce step)
        if row["status"] == "ASSIGNED":
            raise ValueError("Verify patient identity and consent before recording collection.")
        _validate_transition(row["status"], "COLLECTED")

        if requested_sample_id and requested_sample_id.strip():
            sid = requested_sample_id.strip().upper()
            if not SAMPLE_ID_PATTERN.match(sid):
                raise ValueError("Sample ID must follow format MSC-SMP-XXXXXXXX (8 uppercase hex chars).")
            if sid == row["patient_id"]:
                raise ValueError("Sample ID and Patient ID must be different.")
            collision = conn.execute("SELECT 1 FROM sample_collections WHERE sample_id = ?", (sid,)).fetchone()
            if collision is not None:
                raise ValueError(f"Sample ID '{sid}' already exists.")
        else:
            sid = _generate_unique_sample_id(conn, row["patient_id"])

        qr_token = generate_secure_qr_token(sid, collection_timestamp.strip())

        conn.execute(
            """
            INSERT INTO sample_collections (
                sample_id, idempotency_key, assignment_id, patient_id, collector_user_id,
                phc_id, collection_timestamp, collection_location, sample_type,
                volume_ml, sample_condition, collector_notes,
                consent_verification_status, identity_verification_method,
                qr_token, qr_generated_at, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED', ?, ?, ?, 'COLLECTED', ?, ?)
            """,
            (
                sid,
                idempotency_key.strip() if idempotency_key and idempotency_key.strip() else None,
                assignment_id,
                row["patient_id"],
                collector["user_id"],
                row["phc_id"],
                collection_timestamp.strip(),
                collection_location.strip(),
                sample_type.strip() or "Peripheral Venous Blood (EDTA)",
                volume_ml,
                cond,
                collector_notes.strip() if collector_notes else None,
                identity_verification_method.strip() or row["identity_verified_method"] or "Demographic match",
                qr_token,
                now,
                now,
                now,
            ),
        )
        conn.execute(
            "UPDATE collection_assignments SET status = 'COLLECTED', updated_at = ? WHERE assignment_id = ?",
            (now, assignment_id),
        )
        conn.execute(
            "UPDATE patient_records SET care_status = 'SAMPLE_COLLECTED', updated_at = ? WHERE patient_id = ?",
            (now, row["patient_id"]),
        )
        _append_custody_event(
            conn,
            sample_id=sid,
            assignment_id=assignment_id,
            event_type="SAMPLE_COLLECTED",
            actor_user_id=collector["user_id"],
            actor_role=collector["role"],
            from_status="IDENTITY_VERIFIED",
            to_status="COLLECTED",
            notes=f"Condition: {cond} · Location: {collection_location.strip()}",
        )
        _append_custody_event(
            conn,
            sample_id=sid,
            assignment_id=assignment_id,
            event_type="QR_LABEL_GENERATED",
            actor_user_id=collector["user_id"],
            actor_role=collector["role"],
            from_status="COLLECTED",
            to_status="COLLECTED",
            notes="Non-PII opaque QR sample reference generated",
        )
        created = conn.execute("SELECT * FROM sample_collections WHERE sample_id = ?", (sid,)).fetchone()
        conn.commit()
    log_audit(
        action="collector_sample_collect",
        result="success",
        user_id=collector["user_id"],
        user_role=collector["role"],
        target_type="sample",
        target_id=sid,
        after_obj={"assignment_id": assignment_id, "patient_id": row["patient_id"], "condition": cond},
    )
    return {**dict(created), "duplicate_prevented": False}


def get_collector_sample_detail(sample_id: str, collector_user_id: str) -> dict[str, Any]:
    init_collector_db()
    with _col_lock, _connect() as conn:
        row = conn.execute(
            """
            SELECT
                sc.*,
                u.staff_id AS collector_staff_id,
                u.full_name AS collector_name,
                p.village,
                pf.phc_name,
                lab.lab_name,
                st.transfer_id,
                st.transfer_status,
                st.receiving_technician_user_id,
                st.receiving_technician_name,
                st.transferred_at,
                st.handover_notes,
                st.receipt_acknowledged,
                st.receipt_acknowledged_at,
                st.lab_decision,
                st.lab_decision_reason
            FROM sample_collections sc
            JOIN users u ON sc.collector_user_id = u.user_id
            JOIN patient_records p ON sc.patient_id = p.patient_id
            JOIN phc_facilities pf ON sc.phc_id = pf.phc_id
            LEFT JOIN laboratories lab ON sc.laboratory_id = lab.lab_id
            LEFT JOIN sample_transfers st ON sc.sample_id = st.sample_id
            WHERE sc.sample_id = ?
            """,
            (sample_id,),
        ).fetchone()
        if row is None:
            raise KeyError(f"Sample '{sample_id}' not found.")
        if row["collector_user_id"] != collector_user_id:
            raise PermissionError("Unauthorized: sample belongs to another collector.")
        events = [
            dict(e)
            for e in conn.execute(
                "SELECT * FROM custody_events WHERE sample_id = ? OR assignment_id = ? ORDER BY created_at ASC",
                (sample_id, row["assignment_id"]),
            ).fetchall()
        ]
    return {**dict(row), "custody_events": events}


def transfer_collector_sample(
    *,
    sample_id: str,
    collector: dict[str, Any],
    laboratory_id: str,
    receiving_technician_user_id: str,
    transferred_at: str,
    handover_notes: str | None,
) -> dict[str, Any]:
    init_collector_db()
    if not transferred_at.strip():
        raise ValueError("transferred_at timestamp is required.")
    now = _utc_now()
    tid = f"TRF-{uuid.uuid4().hex[:8].upper()}"

    with _col_lock, _connect() as conn:
        sample = conn.execute("SELECT * FROM sample_collections WHERE sample_id = ?", (sample_id,)).fetchone()
        if sample is None:
            raise KeyError(f"Sample '{sample_id}' not found.")
        if sample["collector_user_id"] != collector["user_id"]:
            raise PermissionError("Unauthorized: you can transfer only your own collected samples.")
        _validate_transition(sample["status"], "TRANSFERRED")

        lab = conn.execute("SELECT * FROM laboratories WHERE lab_id = ?", (laboratory_id,)).fetchone()
        if lab is None:
            raise KeyError(f"Laboratory '{laboratory_id}' not found.")
        tech = conn.execute(
            "SELECT * FROM users WHERE user_id = ? AND role = 'lab' AND is_active = 1",
            (receiving_technician_user_id,),
        ).fetchone()
        if tech is None:
            raise KeyError(f"Authorized laboratory technician '{receiving_technician_user_id}' not found.")

        existing_transfer = conn.execute("SELECT 1 FROM sample_transfers WHERE sample_id = ?", (sample_id,)).fetchone()
        if existing_transfer is not None:
            raise ValueError(f"Sample '{sample_id}' already has a recorded handover.")

        conn.execute(
            """
            INSERT INTO sample_transfers (
                transfer_id, sample_id, collector_user_id, laboratory_id,
                receiving_technician_user_id, receiving_technician_name,
                transferred_at, handover_notes, transfer_status,
                receipt_acknowledged, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_RECEIPT', 0, ?, ?)
            """,
            (
                tid,
                sample_id,
                collector["user_id"],
                laboratory_id,
                tech["user_id"],
                tech["full_name"],
                transferred_at.strip(),
                handover_notes.strip() if handover_notes else None,
                now,
                now,
            ),
        )
        conn.execute(
            "UPDATE sample_collections SET status = 'TRANSFERRED', laboratory_id = ?, updated_at = ? WHERE sample_id = ?",
            (laboratory_id, now, sample_id),
        )
        conn.execute(
            "UPDATE collection_assignments SET status = 'TRANSFERRED', updated_at = ? WHERE assignment_id = ?",
            (now, sample["assignment_id"]),
        )
        _append_custody_event(
            conn,
            sample_id=sample_id,
            assignment_id=sample["assignment_id"],
            event_type="SAMPLE_TRANSFERRED",
            actor_user_id=collector["user_id"],
            actor_role=collector["role"],
            from_status="COLLECTED",
            to_status="TRANSFERRED",
            notes=f"Handed over to {lab['lab_name']} (Tech: {tech['full_name']}) · Awaiting receipt acknowledgement",
        )
        _notify(
            conn,
            recipient_user_id=tech["user_id"],
            title="Incoming sample handover awaiting receipt",
            message=f"Sample {sample_id} transferred by {collector['full_name']} to {lab['lab_name']}.",
            related_sample_id=sample_id,
            related_assignment_id=sample["assignment_id"],
            severity="info",
        )
        transfer_row = conn.execute("SELECT * FROM sample_transfers WHERE transfer_id = ?", (tid,)).fetchone()
        conn.commit()
    log_audit(
        action="collector_sample_transfer",
        result="success",
        user_id=collector["user_id"],
        user_role=collector["role"],
        target_type="transfer",
        target_id=tid,
        after_obj={"sample_id": sample_id, "laboratory_id": laboratory_id, "receiving_technician": tech["user_id"]},
    )
    return dict(transfer_row)


def list_collector_history(
    collector_user_id: str,
    *,
    q: str | None = None,
    status: str | None = None,
    village: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    page: int = 1,
    page_size: int = 10,
) -> dict[str, Any]:
    init_collector_db()
    clauses = ["sc.collector_user_id = ?"]
    params: list[Any] = [collector_user_id]
    if status and status != "ALL":
        clauses.append("sc.status = ?")
        params.append(status)
    if village and village != "ALL":
        clauses.append("LOWER(p.village) = ?")
        params.append(village.strip().lower())
    if date_from:
        clauses.append("substr(sc.collection_timestamp, 1, 10) >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("substr(sc.collection_timestamp, 1, 10) <= ?")
        params.append(date_to)
    if q and q.strip():
        like = f"%{q.strip().lower()}%"
        clauses.append("(LOWER(sc.sample_id) LIKE ? OR LOWER(sc.patient_id) LIKE ? OR LOWER(p.village) LIKE ?)")
        params.extend([like, like, like])

    where = "WHERE " + " AND ".join(clauses)
    safe_size = min(max(page_size, 1), 50)
    safe_page = max(page, 1)
    offset = (safe_page - 1) * safe_size

    with _col_lock, _connect() as conn:
        total = conn.execute(
            f"""
            SELECT COUNT(*)
            FROM sample_collections sc
            JOIN patient_records p ON sc.patient_id = p.patient_id
            {where}
            """,
            params,
        ).fetchone()[0]
        rows = conn.execute(
            f"""
            SELECT
                sc.sample_id, sc.patient_id, sc.assignment_id,
                sc.collection_timestamp, sc.collection_location,
                sc.sample_type, sc.volume_ml, sc.sample_condition,
                sc.qr_token, sc.status AS current_status,
                p.village, pf.phc_name,
                u.staff_id AS collector_staff_id,
                lab.lab_name,
                st.transfer_id, st.transfer_status, st.receiving_technician_name,
                st.transferred_at, st.receipt_acknowledged, st.receipt_acknowledged_at,
                st.lab_decision, st.lab_decision_reason
            FROM sample_collections sc
            JOIN patient_records p ON sc.patient_id = p.patient_id
            JOIN phc_facilities pf ON sc.phc_id = pf.phc_id
            JOIN users u ON sc.collector_user_id = u.user_id
            LEFT JOIN laboratories lab ON sc.laboratory_id = lab.lab_id
            LEFT JOIN sample_transfers st ON sc.sample_id = st.sample_id
            {where}
            ORDER BY sc.created_at DESC
            LIMIT ? OFFSET ?
            """,
            [*params, safe_size, offset],
        ).fetchall()
    return {
        "items": [dict(r) for r in rows],
        "total": int(total),
        "page": safe_page,
        "page_size": safe_size,
        "total_pages": max(1, (int(total) + safe_size - 1) // safe_size),
    }


def list_collector_notifications(collector_user_id: str) -> list[dict[str, Any]]:
    init_collector_db()
    with _col_lock, _connect() as conn:
        rows = conn.execute(
            """
            SELECT * FROM collector_notifications
            WHERE recipient_user_id = ?
            ORDER BY created_at DESC
            LIMIT 100
            """,
            (collector_user_id,),
        ).fetchall()
    return [dict(r) for r in rows]


def mark_collector_notification_read(notification_id: str, collector_user_id: str) -> dict[str, Any]:
    init_collector_db()
    now = _utc_now()
    with _col_lock, _connect() as conn:
        row = conn.execute(
            "SELECT * FROM collector_notifications WHERE notification_id = ?",
            (notification_id,),
        ).fetchone()
        if row is None:
            raise KeyError("Notification not found.")
        if row["recipient_user_id"] != collector_user_id:
            raise PermissionError("Unauthorized: cannot modify another user's notification.")
        conn.execute(
            "UPDATE collector_notifications SET is_read = 1, read_at = ? WHERE notification_id = ?",
            (now, notification_id),
        )
        updated = conn.execute(
            "SELECT * FROM collector_notifications WHERE notification_id = ?",
            (notification_id,),
        ).fetchone()
        conn.commit()
    return dict(updated)


def get_collector_profile(user: dict[str, Any]) -> dict[str, Any]:
    init_collector_db()
    with _col_lock, _connect() as conn:
        prof = conn.execute(
            """
            SELECT cp.*, pf.phc_name, pf.mandal, pf.district
            FROM collector_profiles cp
            LEFT JOIN phc_facilities pf ON cp.phc_id = pf.phc_id
            WHERE cp.user_id = ?
            """,
            (user["user_id"],),
        ).fetchone()
    extra = dict(prof) if prof else {}
    return {
        "user_id": user["user_id"],
        "username": user["username"],
        "full_name": user["full_name"],
        "staff_id": user.get("staff_id") or extra.get("staff_id"),
        "role": user["role"],
        "phc_id": extra.get("phc_id"),
        "phc_name": extra.get("phc_name"),
        "mandal": extra.get("mandal"),
        "district": extra.get("district"),
        "phone": extra.get("phone"),
        "zone": extra.get("zone"),
    }


# ==========================================
# Laboratory Technician Receipt & Lifecycle Transitions
# ==========================================

def list_lab_incoming_samples(lab_user_id: str | None = None) -> list[dict[str, Any]]:
    init_collector_db()
    with _col_lock, _connect() as conn:
        rows = conn.execute(
            """
            SELECT
                sc.sample_id, sc.patient_id, sc.assignment_id, sc.collector_user_id,
                sc.collection_timestamp, sc.collection_location, sc.sample_type,
                sc.volume_ml, sc.sample_condition, sc.qr_token, sc.status AS sample_status,
                p.village, pf.phc_name,
                cu.full_name AS collector_name, cu.staff_id AS collector_staff_id,
                lab.lab_name,
                st.transfer_id, st.receiving_technician_user_id, st.receiving_technician_name,
                st.transferred_at, st.handover_notes, st.transfer_status,
                st.receipt_acknowledged, st.receipt_acknowledged_at,
                st.lab_decision, st.lab_decision_reason, st.lab_decision_at
            FROM sample_transfers st
            JOIN sample_collections sc ON st.sample_id = sc.sample_id
            JOIN patient_records p ON sc.patient_id = p.patient_id
            JOIN phc_facilities pf ON sc.phc_id = pf.phc_id
            JOIN users cu ON sc.collector_user_id = cu.user_id
            JOIN laboratories lab ON st.laboratory_id = lab.lab_id
            ORDER BY st.transferred_at DESC
            """
        ).fetchall()
    return [dict(r) for r in rows]


def acknowledge_lab_sample_receipt(sample_id: str, actor: dict[str, Any], notes: str | None = None) -> dict[str, Any]:
    init_collector_db()
    if actor["role"] != "lab":
        raise PermissionError("Only an authorized laboratory technician can acknowledge sample receipt.")
    now = _utc_now()
    with _col_lock, _connect() as conn:
        sample = conn.execute("SELECT * FROM sample_collections WHERE sample_id = ?", (sample_id,)).fetchone()
        if sample is None:
            raise KeyError(f"Sample '{sample_id}' not found.")
        _validate_transition(sample["status"], "RECEIVED_BY_LAB")
        transfer = conn.execute("SELECT * FROM sample_transfers WHERE sample_id = ?", (sample_id,)).fetchone()
        if transfer is None:
            raise ValueError(f"No transfer handover recorded for sample '{sample_id}'.")

        conn.execute(
            """
            UPDATE sample_transfers
            SET transfer_status = 'ACKNOWLEDGED',
                receipt_acknowledged = 1,
                receipt_acknowledged_at = ?,
                receipt_acknowledged_by_user_id = ?,
                updated_at = ?
            WHERE sample_id = ?
            """,
            (now, actor["user_id"], now, sample_id),
        )
        conn.execute(
            "UPDATE sample_collections SET status = 'RECEIVED_BY_LAB', updated_at = ? WHERE sample_id = ?",
            (now, sample_id),
        )
        conn.execute(
            "UPDATE collection_assignments SET status = 'RECEIVED_BY_LAB', updated_at = ? WHERE assignment_id = ?",
            (now, sample["assignment_id"]),
        )
        _append_custody_event(
            conn,
            sample_id=sample_id,
            assignment_id=sample["assignment_id"],
            event_type="LAB_RECEIPT_ACKNOWLEDGED",
            actor_user_id=actor["user_id"],
            actor_role=actor["role"],
            from_status="TRANSFERRED",
            to_status="RECEIVED_BY_LAB",
            notes=notes or f"Receipt acknowledged by {actor['full_name']}",
        )
        _notify(
            conn,
            recipient_user_id=sample["collector_user_id"],
            title="Laboratory acknowledged sample receipt",
            message=f"Sample {sample_id} received by {actor['full_name']}.",
            related_sample_id=sample_id,
            related_assignment_id=sample["assignment_id"],
            severity="info",
        )
        conn.commit()
    log_audit(
        action="lab_acknowledge_receipt",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="sample",
        target_id=sample_id,
        after_obj={"status": "RECEIVED_BY_LAB"},
    )
    return {"sample_id": sample_id, "status": "RECEIVED_BY_LAB", "receipt_acknowledged": True, "acknowledged_at": now}


def record_lab_sample_decision(
    sample_id: str,
    *,
    decision: str,
    reason: str | None,
    actor: dict[str, Any],
) -> dict[str, Any]:
    init_collector_db()
    if actor["role"] != "lab":
        raise PermissionError("Only a laboratory technician can accept or reject transferred samples.")
    dec = decision.strip().upper()
    if dec not in {"ACCEPT", "REJECT"}:
        raise ValueError("Decision must be ACCEPT or REJECT.")
    if dec == "REJECT" and not (reason and reason.strip()):
        raise ValueError("A rejection reason is required when rejecting a sample.")
    target_status = "ACCEPTED_BY_LAB" if dec == "ACCEPT" else "REJECTED_BY_LAB"
    transfer_status = "ACCEPTED" if dec == "ACCEPT" else "REJECTED"
    now = _utc_now()

    with _col_lock, _connect() as conn:
        sample = conn.execute("SELECT * FROM sample_collections WHERE sample_id = ?", (sample_id,)).fetchone()
        if sample is None:
            raise KeyError(f"Sample '{sample_id}' not found.")
        _validate_transition(sample["status"], target_status)
        conn.execute(
            """
            UPDATE sample_transfers
            SET transfer_status = ?, lab_decision = ?, lab_decision_reason = ?, lab_decision_at = ?, updated_at = ?
            WHERE sample_id = ?
            """,
            (transfer_status, transfer_status, reason.strip() if reason else None, now, now, sample_id),
        )
        conn.execute(
            "UPDATE sample_collections SET status = ?, updated_at = ? WHERE sample_id = ?",
            (target_status, now, sample_id),
        )
        conn.execute(
            "UPDATE collection_assignments SET status = ?, updated_at = ? WHERE assignment_id = ?",
            (target_status, now, sample["assignment_id"]),
        )
        _append_custody_event(
            conn,
            sample_id=sample_id,
            assignment_id=sample["assignment_id"],
            event_type="LAB_SAMPLE_ACCEPTED" if dec == "ACCEPT" else "LAB_SAMPLE_REJECTED",
            actor_user_id=actor["user_id"],
            actor_role=actor["role"],
            from_status="RECEIVED_BY_LAB",
            to_status=target_status,
            notes=reason.strip() if reason else f"Sample {transfer_status.lower()} for laboratory analysis",
        )
        _notify(
            conn,
            recipient_user_id=sample["collector_user_id"],
            title=f"Sample {sample_id} {transfer_status.lower()} by laboratory",
            message=(reason.strip() if reason else f"Sample {sample_id} accepted for laboratory processing."),
            related_sample_id=sample_id,
            related_assignment_id=sample["assignment_id"],
            severity="error" if dec == "REJECT" else "success",
        )
        conn.commit()
    log_audit(
        action="lab_sample_decision",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="sample",
        target_id=sample_id,
        after_obj={"status": target_status, "reason": reason},
    )
    return {"sample_id": sample_id, "status": target_status, "transfer_status": transfer_status, "reason": reason}


def start_lab_sample_processing(sample_id: str, actor: dict[str, Any]) -> dict[str, Any]:
    init_collector_db()
    if actor["role"] != "lab":
        raise PermissionError("Only a laboratory technician can begin sample processing.")
    now = _utc_now()
    with _col_lock, _connect() as conn:
        sample = conn.execute("SELECT * FROM sample_collections WHERE sample_id = ?", (sample_id,)).fetchone()
        if sample is None:
            raise KeyError(f"Sample '{sample_id}' not found.")
        _validate_transition(sample["status"], "IN_PROCESSING")
        conn.execute(
            "UPDATE sample_collections SET status = 'IN_PROCESSING', updated_at = ? WHERE sample_id = ?",
            (now, sample_id),
        )
        conn.execute(
            "UPDATE collection_assignments SET status = 'IN_PROCESSING', updated_at = ? WHERE assignment_id = ?",
            (now, sample["assignment_id"]),
        )
        conn.execute(
            "UPDATE patient_records SET care_status = 'LAB_PROCESSING', updated_at = ? WHERE patient_id = ?",
            (now, sample["patient_id"]),
        )
        _append_custody_event(
            conn,
            sample_id=sample_id,
            assignment_id=sample["assignment_id"],
            event_type="LAB_PROCESSING_STARTED",
            actor_user_id=actor["user_id"],
            actor_role=actor["role"],
            from_status="ACCEPTED_BY_LAB",
            to_status="IN_PROCESSING",
            notes="Laboratory blood smear / screening processing started",
        )
        conn.commit()
    log_audit(
        action="lab_start_processing",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="sample",
        target_id=sample_id,
        after_obj={"status": "IN_PROCESSING"},
    )
    return {"sample_id": sample_id, "status": "IN_PROCESSING"}
