"""RBAC users/sessions, append-only audit logs, and CNN model version registry."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "manyam_reports.db"
AUDIT_RETENTION_DAYS = int(os.environ.get("MANYAM_AUDIT_RETENTION_DAYS", "90"))
SESSION_TTL_HOURS = int(os.environ.get("MANYAM_SESSION_TTL_HOURS", "8"))

VALID_ROLES = {"admin", "doctor", "lab", "asha", "phc", "collector"}

_sec_lock = threading.Lock()


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_iso(dt: datetime | None = None) -> str:
    return (dt or _utc_now()).isoformat()


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def hash_password(password: str, salt_hex: str | None = None) -> str:
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 310_000)
    return f"pbkdf2_sha256${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, salt_hex, expected_hex = stored_hash.split("$", 2)
        if algo != "pbkdf2_sha256":
            return False
        candidate = hash_password(password, salt_hex=salt_hex)
        return hmac.compare_digest(candidate, stored_hash)
    except Exception:
        return False


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def init_security_db() -> None:
    with _sec_lock, _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                user_id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL,
                full_name TEXT NOT NULL,
                staff_id TEXT,
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                session_id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                token_sha256 TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                revoked INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS audit_logs (
                audit_id TEXT PRIMARY KEY,
                user_id TEXT,
                user_role TEXT,
                action TEXT NOT NULL,
                target_type TEXT,
                target_id TEXT,
                timestamp_utc TEXT NOT NULL,
                result TEXT NOT NULL,
                correlation_id TEXT,
                before_json TEXT,
                after_json TEXT,
                details TEXT
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_logs(timestamp_utc DESC)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id)")

        # Enforce append-only immutability at the SQLite engine level
        conn.execute(
            """
            CREATE TRIGGER IF NOT EXISTS trg_audit_no_update
            BEFORE UPDATE ON audit_logs
            BEGIN
                SELECT RAISE(ABORT, 'audit_logs is append-only');
            END;
            """
        )
        conn.execute(
            """
            CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete
            BEFORE DELETE ON audit_logs
            BEGIN
                SELECT RAISE(ABORT, 'audit_logs is append-only');
            END;
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS model_versions (
                version_id TEXT PRIMARY KEY,
                model_role TEXT NOT NULL,
                model_name TEXT NOT NULL,
                artifact_path TEXT NOT NULL,
                sha256 TEXT NOT NULL,
                architecture TEXT NOT NULL,
                dataset_version TEXT NOT NULL,
                preprocessing_json TEXT NOT NULL,
                class_mapping_json TEXT NOT NULL,
                training_config_json TEXT NOT NULL,
                evaluation_metrics_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                created_by TEXT NOT NULL,
                validation_status TEXT NOT NULL,
                deployment_status TEXT NOT NULL
            )
            """
        )

        # Seed existing application accounts idempotently
        now = _utc_iso()
        # Migrate legacy collector seed credentials idempotently if still set to collector@ytc
        legacy_coll = conn.execute(
            "SELECT 1 FROM users WHERE user_id = 'USR-COLL-001' AND username = 'collector@ytc'"
        ).fetchone()
        if legacy_coll:
            conn.execute(
                """
                UPDATE users
                SET username = 'sample@ytc', password_hash = ?, updated_at = ?
                WHERE user_id = 'USR-COLL-001' AND username = 'collector@ytc'
                """,
                (hash_password("Sample@ytc"), now),
            )
            conn.execute("UPDATE sessions SET revoked = 1 WHERE user_id = 'USR-COLL-001'")

        seed_accounts = [
            ("USR-ADMIN-001", "admin@ytc", "Admin@ytc", "admin", "Administrator", "ADM-001"),
            ("USR-DOC-001", "doctor@ytc", "Doctor@ytc", "doctor", "Doctor", "DOC-001"),
            ("USR-LAB-001", "laboratory@ytc", "Laboratoy@ytc", "lab", "Lab Technician", "LAB-001"),
            ("USR-ASHA-001", "ashaworker@ytc", "Ashaworker@ytc", "asha", "ASHA Worker", "ASHA-001"),
            ("USR-PHC-001", "phcmedicalofficer@ytc", "Phcmedicalofficer@ytc", "phc", "PHC Medical Officer", "PHC-001"),
            ("USR-COLL-001", "sample@ytc", "Sample@ytc", "collector", "Ramesh Naik", "COL-001"),
            ("USR-COLL-002", "collector2@ytc", "Collector2@ytc", "collector", "Sita Devi", "COL-002"),
        ]
        for uid, uname, pwd, role, full_name, staff_id in seed_accounts:
            existing = conn.execute("SELECT 1 FROM users WHERE username = ? OR user_id = ?", (uname, uid)).fetchone()
            if not existing:
                conn.execute(
                    """
                    INSERT INTO users (user_id, username, password_hash, role, full_name, staff_id, is_active, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
                    """,
                    (uid, uname, hash_password(pwd), role, full_name, staff_id, now, now),
                )

        conn.commit()
    seed_model_versions()


def _file_sha256(path: Path) -> str:
    if not path.is_file():
        return "missing"
    return hashlib.sha256(path.read_bytes()).hexdigest()


def seed_model_versions() -> None:
    """Register existing production models and Phase 4 experimental models with real SHA-256 hashes."""
    pkg = BASE_DIR / "ai_package"
    models_root = BASE_DIR / "models"
    now = _utc_iso()

    def _read_json(p: Path, default: Any) -> Any:
        try:
            return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else default
        except Exception:
            return default

    class_map = _read_json(pkg / "configs" / "class_mapping.json", {})
    loc_cfg = _read_json(pkg / "configs" / "localization_config.json", {})
    safety_cfg = _read_json(pkg / "configs" / "safety_config.json", {})
    eval_p4 = _read_json(models_root / "evaluation_metrics.json", {})

    entries = [
        {
            "version_id": "rbc-input-validator-v1",
            "model_role": "input_validator",
            "model_name": "rbc_input_validator.keras",
            "artifact_path": str(pkg / "models" / "rbc_input_validator.keras"),
            "architecture": "MobileNetV3-Small Binary Classifier (224x224x3 -> 1 sigmoid)",
            "dataset_version": "manyam_rbc_crops_v1",
            "preprocessing": {"input_shape": [224, 224, 3], "color": "RGB", "range": "[0, 255] float32"},
            "class_mapping": class_map.get("input_validator", {"0": "Non-RBC", "1": "RBC"}),
            "training_config": {"gate_threshold": safety_cfg.get("input_validator_threshold", 0.95)},
            "evaluation_metrics": {"structural_smoke_test": "passed"},
            "validation_status": "Research Validated",
            "deployment_status": "active",
        },
        {
            "version_id": "rbc-localizer-v2",
            "model_role": "localizer",
            "model_name": "rbc_localizer_v2.keras",
            "artifact_path": str(pkg / "models" / "rbc_localizer_v2.keras"),
            "architecture": "MobileNetV3 Heatmap Localizer V2 (240x320x3 -> 240x320x1)",
            "dataset_version": "manyam_smear_centers_v2",
            "preprocessing": {"input_shape": [240, 320, 3], "color": "RGB", "gaussian_sigma": loc_cfg.get("gaussian_sigma", 1.5)},
            "class_mapping": {"heatmap": "RBC Center Probability"},
            "training_config": {"peak_threshold": loc_cfg.get("peak_threshold", 0.4), "min_distance": loc_cfg.get("min_distance", 8)},
            "evaluation_metrics": {"validation_recall": loc_cfg.get("validation_recall", 90.93)},
            "validation_status": "Research Validated",
            "deployment_status": "active",
        },
        {
            "version_id": "rbc-morphology-classifier-v1",
            "model_role": "morphology_classifier",
            "model_name": "rbc_morphology_classifier.keras",
            "artifact_path": str(pkg / "models" / "rbc_morphology_classifier.keras"),
            "architecture": "MobileNetV3-Large 3-Class Classifier (224x224x3 -> 3 softmax)",
            "dataset_version": "manyam_rbc_morphology_v1",
            "preprocessing": {"input_shape": [224, 224, 3], "color": "RGB", "range": "[0, 255] float32"},
            "class_mapping": class_map.get("classifier", {"0": "Circular", "1": "Elongated", "2": "Other"}),
            "training_config": {"circular_threshold": 0.85, "elongated_threshold": 0.1},
            "evaluation_metrics": {"prediction_replay_passed": True, "kaggle_proxy_auc_85": 0.8757},
            "validation_status": "Research Validated",
            "deployment_status": "active",
        },
        {
            "version_id": "smear-custom-cnn-baseline-v1",
            "model_role": "smear_screener",
            "model_name": "custom_cnn_baseline.keras",
            "artifact_path": str(models_root / "baseline" / "custom_cnn_baseline.keras"),
            "architecture": "3-Block Custom CNN (224x224x3 -> 1 sigmoid)",
            "dataset_version": "kaggle_sickle_smear_v1_dedup",
            "preprocessing": {"input_shape": [224, 224, 3], "rescale": "1/255"},
            "class_mapping": {"0": "Negative", "1": "Positive"},
            "training_config": {"epochs": 12, "optimizer": "Adam(1e-3)", "batch_size": 32},
            "evaluation_metrics": {k: v for k, v in (eval_p4.get("Baseline_Custom_CNN") or {}).items() if k not in {"y_true", "y_prob"}},
            "validation_status": "Baseline Benchmark",
            "deployment_status": "archived",
        },
        {
            "version_id": "smear-improved-cnn-v2",
            "model_role": "smear_screener",
            "model_name": "improved_custom_cnn.keras",
            "artifact_path": str(models_root / "improved" / "improved_custom_cnn.keras"),
            "architecture": "4-Block Custom CNN + BatchNorm + GAP + Dropout (224x224x3 -> 1 sigmoid)",
            "dataset_version": "kaggle_sickle_smear_v1_dedup",
            "preprocessing": {"input_shape": [224, 224, 3], "rescale": "1/255", "augmentation": "medical_flip_rot_zoom_contrast"},
            "class_mapping": {"0": "Negative", "1": "Positive"},
            "training_config": {"epochs": 25, "optimizer": "Adam(1e-3)", "class_weight": True},
            "evaluation_metrics": {k: v for k, v in (eval_p4.get("Improved_Custom_CNN") or {}).items() if k not in {"y_true", "y_prob"}},
            "validation_status": "Evaluated (Underfit on 397 imgs)",
            "deployment_status": "archived",
        },
        {
            "version_id": "smear-mobilenetv2-transfer-v2",
            "model_role": "smear_screener",
            "model_name": "mobilenetv2_smear_classifier.keras",
            "artifact_path": str(models_root / "best_model" / "mobilenetv2_smear_classifier.keras"),
            "architecture": "MobileNetV2 Transfer Learning + Fine-Tuning (224x224x3 -> 1 sigmoid)",
            "dataset_version": "kaggle_sickle_smear_v1_dedup",
            "preprocessing": {"input_shape": [224, 224, 3], "rescale": "[-1, 1]", "augmentation": "medical_flip_rot_zoom_contrast"},
            "class_mapping": {"0": "Negative", "1": "Positive"},
            "training_config": {"warmup_epochs": 8, "finetune_epochs": 15, "val_tuned_threshold": 0.15},
            "evaluation_metrics": {k: v for k, v in (eval_p4.get("MobileNetV2_Transfer_Learning") or {}).items() if k not in {"y_true", "y_prob"}},
            "validation_status": "Best Phase 4 Candidate (AUC 0.9792)",
            "deployment_status": "staged",
        },
    ]

    with _sec_lock, _connect() as conn:
        for e in entries:
            exists = conn.execute("SELECT 1 FROM model_versions WHERE version_id = ?", (e["version_id"],)).fetchone()
            if exists:
                continue
            p = Path(e["artifact_path"])
            if not p.is_file():
                continue
            conn.execute(
                """
                INSERT INTO model_versions (
                    version_id, model_role, model_name, artifact_path, sha256,
                    architecture, dataset_version, preprocessing_json, class_mapping_json,
                    training_config_json, evaluation_metrics_json, created_at, created_by,
                    validation_status, deployment_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    e["version_id"],
                    e["model_role"],
                    e["model_name"],
                    str(p),
                    _file_sha256(p),
                    e["architecture"],
                    e["dataset_version"],
                    json.dumps(e["preprocessing"]),
                    json.dumps(e["class_mapping"]),
                    json.dumps(e["training_config"]),
                    json.dumps(e["evaluation_metrics"]),
                    now,
                    "system-seed",
                    e["validation_status"],
                    e["deployment_status"],
                ),
            )
        conn.commit()


def authenticate_user(username: str, password: str) -> dict[str, Any] | None:
    init_security_db()
    with _sec_lock, _connect() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE username = ?",
            (username.strip(),),
        ).fetchone()
        if row is None or not int(row["is_active"]):
            return None
        if not verify_password(password, row["password_hash"]):
            return None

        raw_token = secrets.token_urlsafe(32)
        now = _utc_now()
        exp = now + timedelta(hours=SESSION_TTL_HOURS)
        conn.execute(
            """
            INSERT INTO sessions (session_id, user_id, token_sha256, created_at, expires_at, revoked)
            VALUES (?, ?, ?, ?, ?, 0)
            """,
            (str(uuid.uuid4()), row["user_id"], _hash_token(raw_token), _utc_iso(now), _utc_iso(exp)),
        )
        conn.commit()
        return {
            "token": raw_token,
            "expires_at": _utc_iso(exp),
            "user": {
                "user_id": row["user_id"],
                "username": row["username"],
                "role": row["role"],
                "full_name": row["full_name"],
                "staff_id": row["staff_id"],
            },
        }


def get_session_user(raw_token: str | None) -> dict[str, Any] | None:
    if not raw_token:
        return None
    init_security_db()
    tok_hash = _hash_token(raw_token)
    with _sec_lock, _connect() as conn:
        row = conn.execute(
            """
            SELECT u.user_id, u.username, u.role, u.full_name, u.staff_id, u.is_active,
                   s.expires_at, s.revoked
            FROM sessions s
            JOIN users u ON s.user_id = u.user_id
            WHERE s.token_sha256 = ?
            """,
            (tok_hash,),
        ).fetchone()
    if row is None or int(row["revoked"]) != 0 or int(row["is_active"]) != 1:
        return None
    if row["expires_at"] <= _utc_iso():
        return None
    return {
        "user_id": row["user_id"],
        "username": row["username"],
        "role": row["role"],
        "full_name": row["full_name"],
        "staff_id": row["staff_id"],
    }


def revoke_session(raw_token: str | None) -> bool:
    if not raw_token:
        return False
    init_security_db()
    with _sec_lock, _connect() as conn:
        cur = conn.execute(
            "UPDATE sessions SET revoked = 1 WHERE token_sha256 = ?",
            (_hash_token(raw_token),),
        )
        conn.commit()
        return cur.rowcount > 0


def list_users() -> list[dict[str, Any]]:
    init_security_db()
    with _sec_lock, _connect() as conn:
        rows = conn.execute(
            "SELECT user_id, username, role, full_name, staff_id, is_active, created_at, updated_at FROM users ORDER BY created_at ASC"
        ).fetchall()
    return [dict(r) for r in rows]


def create_user(username: str, password: str, role: str, full_name: str, staff_id: str | None = None) -> dict[str, Any]:
    init_security_db()
    if role not in VALID_ROLES:
        raise ValueError(f"Invalid role: {role}")
    uid = f"USR-{uuid.uuid4().hex[:8].upper()}"
    now = _utc_iso()
    with _sec_lock, _connect() as conn:
        conn.execute(
            """
            INSERT INTO users (user_id, username, password_hash, role, full_name, staff_id, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (uid, username.strip(), hash_password(password), role, full_name.strip(), staff_id, now, now),
        )
        conn.commit()
    return {"user_id": uid, "username": username.strip(), "role": role, "full_name": full_name.strip(), "staff_id": staff_id, "is_active": 1, "created_at": now}


def update_user_role(user_id: str, new_role: str) -> tuple[dict[str, Any], dict[str, Any]]:
    init_security_db()
    if new_role not in VALID_ROLES:
        raise ValueError(f"Invalid role: {new_role}")
    now = _utc_iso()
    with _sec_lock, _connect() as conn:
        row = conn.execute(
            "SELECT user_id, username, role, full_name, staff_id, is_active FROM users WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        if row is None:
            raise KeyError(f"User '{user_id}' not found")
        before = dict(row)
        conn.execute("UPDATE users SET role = ?, updated_at = ? WHERE user_id = ?", (new_role, now, user_id))
        conn.commit()
        after = {**before, "role": new_role}
    return before, after


def log_audit(
    action: str,
    result: str,
    user_id: str | None = None,
    user_role: str | None = None,
    target_type: str | None = None,
    target_id: str | None = None,
    correlation_id: str | None = None,
    before_obj: Any = None,
    after_obj: Any = None,
    details: str | None = None,
) -> str:
    init_security_db()
    aid = str(uuid.uuid4())
    with _sec_lock, _connect() as conn:
        conn.execute(
            """
            INSERT INTO audit_logs (
                audit_id, user_id, user_role, action, target_type, target_id,
                timestamp_utc, result, correlation_id, before_json, after_json, details
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                aid,
                user_id,
                user_role,
                action,
                target_type,
                target_id,
                _utc_iso(),
                result,
                correlation_id,
                json.dumps(before_obj) if before_obj is not None else None,
                json.dumps(after_obj) if after_obj is not None else None,
                details,
            ),
        )
        conn.commit()
    return aid


def list_audit_logs(action: str | None = None, result: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
    init_security_db()
    clauses, params = [], []
    if action and action != "All":
        clauses.append("action = ?")
        params.append(action)
    if result and result != "All":
        clauses.append("result = ?")
        params.append(result)
    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    params.append(min(max(limit, 1), 500))
    with _sec_lock, _connect() as conn:
        rows = conn.execute(
            f"SELECT * FROM audit_logs {where} ORDER BY timestamp_utc DESC LIMIT ?",
            params,
        ).fetchall()
    return [dict(r) for r in rows]


def list_model_versions() -> list[dict[str, Any]]:
    init_security_db()
    with _sec_lock, _connect() as conn:
        rows = conn.execute("SELECT * FROM model_versions ORDER BY model_role ASC, created_at DESC").fetchall()
    out = []
    for r in rows:
        d = dict(r)
        for k in ("preprocessing", "class_mapping", "training_config", "evaluation_metrics"):
            d[k] = json.loads(d.pop(f"{k}_json"))
        out.append(d)
    return out


def register_model_version(payload: dict[str, Any], created_by: str) -> dict[str, Any]:
    init_security_db()
    vid = payload["version_id"]
    p = Path(payload["artifact_path"])
    sha = _file_sha256(p) if p.is_file() else payload.get("sha256", "unverified")
    now = _utc_iso()
    with _sec_lock, _connect() as conn:
        conn.execute(
            """
            INSERT INTO model_versions (
                version_id, model_role, model_name, artifact_path, sha256,
                architecture, dataset_version, preprocessing_json, class_mapping_json,
                training_config_json, evaluation_metrics_json, created_at, created_by,
                validation_status, deployment_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                vid,
                payload["model_role"],
                payload["model_name"],
                payload["artifact_path"],
                sha,
                payload["architecture"],
                payload["dataset_version"],
                json.dumps(payload.get("preprocessing", {})),
                json.dumps(payload.get("class_mapping", {})),
                json.dumps(payload.get("training_config", {})),
                json.dumps(payload.get("evaluation_metrics", {})),
                now,
                created_by,
                payload.get("validation_status", "Pending Validation"),
                payload.get("deployment_status", "staged"),
            ),
        )
        conn.commit()
    return {"version_id": vid, "sha256": sha, "created_at": now}


def set_model_deployment_status(version_id: str, target_status: str) -> tuple[dict[str, Any], dict[str, Any]]:
    init_security_db()
    if target_status not in {"active", "staged", "archived", "rolled_back"}:
        raise ValueError(f"Invalid deployment_status: {target_status}")
    with _sec_lock, _connect() as conn:
        row = conn.execute("SELECT * FROM model_versions WHERE version_id = ?", (version_id,)).fetchone()
        if row is None:
            raise KeyError(f"Model version '{version_id}' not found")
        before = {"version_id": row["version_id"], "model_role": row["model_role"], "deployment_status": row["deployment_status"]}
        if target_status == "active":
            conn.execute(
                "UPDATE model_versions SET deployment_status = 'rolled_back' WHERE model_role = ? AND deployment_status = 'active' AND version_id != ?",
                (row["model_role"], version_id),
            )
        conn.execute(
            "UPDATE model_versions SET deployment_status = ? WHERE version_id = ?",
            (target_status, version_id),
        )
        conn.commit()
        after = {**before, "deployment_status": target_status}
    return before, after
