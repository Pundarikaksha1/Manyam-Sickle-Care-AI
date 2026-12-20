"""SQLite persistence for analysis history, normalized records, human reviews, and reports."""

from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "manyam_reports.db"
REPORTS_STORAGE_DIR = (BASE_DIR / "generated_reports").resolve()
REPORTS_STORAGE_DIR.mkdir(parents=True, exist_ok=True)

_db_lock = threading.Lock()


def _is_stored_report_path(path: Path) -> bool:
    """Return whether a resolved path is contained by the report directory."""
    try:
        path.resolve().relative_to(REPORTS_STORAGE_DIR)
        return True
    except ValueError:
        return False


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _derive_prediction_category(payload: dict[str, Any]) -> str:
    final_result = payload.get("final_result")
    if final_result not in {"INCONCLUSIVE", "ANALYSIS_FAILED", "POSITIVE", "NEGATIVE"}:
        return "Legacy output (unvalidated)"
    if final_result in {"INCONCLUSIVE", "ANALYSIS_FAILED"}:
        return final_result.replace("_", " ").title()
    if final_result in {"POSITIVE", "NEGATIVE"}:
        return final_result.title()
    detected = int(payload.get("detected_candidates") or 0)
    classified = int(payload.get("classified_candidates") or 0)
    if detected == 0 or classified == 0:
        return "No Classified Cells"
    counts = payload.get("morphology_counts") or {}
    if int(counts.get("Elongated") or 0) > 0:
        return "Elongated Present"
    if int(counts.get("Circular") or 0) >= int(counts.get("Other") or 0):
        return "Circular Dominant"
    return "Other Dominant"


def _derive_quality_status(payload: dict[str, Any]) -> str:
    candidates = payload.get("candidates") or []
    if not candidates:
        return "No RBC candidates detected"
    passed = sum(1 for c in candidates if c.get("Issues") == "None")
    if passed == len(candidates):
        return "Quality Passed"
    return f"Quality Review ({len(candidates) - passed}/{len(candidates)} flagged)"


def init_db() -> None:
    with _db_lock, _connect() as conn:
        # Legacy tables preserved for backward compatibility
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS analyses (
                analysis_id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                patient_id TEXT,
                sample_id TEXT,
                image_name TEXT NOT NULL,
                image_sha256 TEXT,
                image_width INTEGER,
                image_height INTEGER,
                detected_candidates INTEGER NOT NULL,
                classified_candidates INTEGER NOT NULL,
                unclassified_candidates INTEGER NOT NULL,
                model_version TEXT NOT NULL,
                human_review_status TEXT NOT NULL,
                reviewer_name TEXT,
                reviewer_comments TEXT,
                payload_json TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS reports (
                report_id TEXT PRIMARY KEY,
                analysis_id TEXT NOT NULL,
                report_type TEXT NOT NULL,
                filename TEXT NOT NULL,
                file_path TEXT NOT NULL,
                generated_at TEXT NOT NULL,
                model_version TEXT NOT NULL,
                human_review_status TEXT NOT NULL,
                reviewer_name TEXT,
                reviewer_comments TEXT,
                UNIQUE(analysis_id, report_type),
                FOREIGN KEY(analysis_id) REFERENCES analyses(analysis_id)
            )
            """
        )

        # Normalized Phase 7 tables
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS analysis_records (
                analysis_id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                patient_id TEXT,
                sample_id TEXT,
                model_name TEXT NOT NULL,
                model_version TEXT NOT NULL,
                prediction_category TEXT NOT NULL,
                detected_candidates INTEGER NOT NULL,
                classified_candidates INTEGER NOT NULL,
                unclassified_candidates INTEGER NOT NULL,
                image_quality_status TEXT NOT NULL,
                review_status TEXT NOT NULL DEFAULT 'Pending Expert Review',
                payload_json TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS analysis_images (
                image_id TEXT PRIMARY KEY,
                analysis_id TEXT NOT NULL UNIQUE,
                image_name TEXT NOT NULL,
                image_sha256 TEXT,
                image_width INTEGER,
                image_height INTEGER,
                original_preview_b64 TEXT,
                gradcam_heatmap_b64 TEXT,
                gradcam_overlay_b64 TEXT,
                gradcam_target_layer TEXT,
                FOREIGN KEY(analysis_id) REFERENCES analysis_records(analysis_id) ON DELETE CASCADE
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS model_predictions (
                prediction_id TEXT PRIMARY KEY,
                analysis_id TEXT NOT NULL,
                cell_id INTEGER NOT NULL,
                x INTEGER,
                y INTEGER,
                crop_size INTEGER,
                localization_score REAL,
                rbc_score_pct REAL,
                original_morphology TEXT NOT NULL,
                original_confidence_pct REAL,
                safety_result TEXT,
                quality_issues TEXT,
                UNIQUE(analysis_id, cell_id),
                FOREIGN KEY(analysis_id) REFERENCES analysis_records(analysis_id) ON DELETE CASCADE
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS review_records (
                review_id TEXT PRIMARY KEY,
                analysis_id TEXT NOT NULL,
                reviewer_role TEXT NOT NULL,
                reviewer_id TEXT,
                reviewer_name TEXT NOT NULL,
                review_status TEXT NOT NULL,
                ai_agreement TEXT NOT NULL,
                cell_corrections_json TEXT NOT NULL DEFAULT '[]',
                reviewed_at TEXT NOT NULL,
                FOREIGN KEY(analysis_id) REFERENCES analysis_records(analysis_id) ON DELETE CASCADE
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS review_comments (
                comment_id TEXT PRIMARY KEY,
                analysis_id TEXT NOT NULL,
                review_id TEXT,
                author_role TEXT NOT NULL,
                author_name TEXT NOT NULL,
                comment_text TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(analysis_id) REFERENCES analysis_records(analysis_id) ON DELETE CASCADE,
                FOREIGN KEY(review_id) REFERENCES review_records(review_id) ON DELETE SET NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS report_records (
                report_id TEXT PRIMARY KEY,
                analysis_id TEXT NOT NULL,
                report_type TEXT NOT NULL,
                filename TEXT NOT NULL,
                file_path TEXT NOT NULL,
                generated_at TEXT NOT NULL,
                model_version TEXT NOT NULL,
                human_review_status TEXT NOT NULL,
                reviewer_name TEXT,
                reviewer_comments TEXT,
                UNIQUE(analysis_id, report_type),
                FOREIGN KEY(analysis_id) REFERENCES analysis_records(analysis_id) ON DELETE CASCADE
            )
            """
        )

        # Indexes for fast filtering & joins
        conn.execute("CREATE INDEX IF NOT EXISTS idx_ar_created_at ON analysis_records(created_at DESC)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_ar_patient_id ON analysis_records(patient_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_ar_category ON analysis_records(prediction_category)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_ar_review_status ON analysis_records(review_status)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_mp_analysis_id ON model_predictions(analysis_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_rr_analysis_id ON review_records(analysis_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_rc_analysis_id ON review_comments(analysis_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_rep_analysis_id ON report_records(analysis_id)")

        # Backfill any existing rows from legacy tables without deleting history
        legacy_analyses = conn.execute("SELECT * FROM analyses").fetchall()
        for la in legacy_analyses:
            exists = conn.execute(
                "SELECT 1 FROM analysis_records WHERE analysis_id = ?",
                (la["analysis_id"],),
            ).fetchone()
            if not exists:
                payload = json.loads(la["payload_json"])
                _insert_normalized_analysis(
                    conn,
                    result=payload,
                    created_at=la["created_at"],
                    patient_id=la["patient_id"],
                    sample_id=la["sample_id"],
                    model_version=la["model_version"],
                    review_status=la["human_review_status"],
                )

        legacy_reports = conn.execute("SELECT * FROM reports").fetchall()
        for lr in legacy_reports:
            conn.execute(
                """
                INSERT OR IGNORE INTO report_records (
                    report_id, analysis_id, report_type, filename, file_path,
                    generated_at, model_version, human_review_status,
                    reviewer_name, reviewer_comments
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    lr["report_id"], lr["analysis_id"], lr["report_type"],
                    lr["filename"], lr["file_path"], lr["generated_at"],
                    lr["model_version"], lr["human_review_status"],
                    lr["reviewer_name"], lr["reviewer_comments"],
                ),
            )
        conn.commit()


def _insert_normalized_analysis(
    conn: sqlite3.Connection,
    result: dict[str, Any],
    created_at: str,
    patient_id: str | None,
    sample_id: str | None,
    model_version: str,
    review_status: str = "Pending Expert Review",
) -> None:
    aid = result["analysis_id"]
    category = _derive_prediction_category(result)
    q_status = _derive_quality_status(result)
    conn.execute(
        """
        INSERT OR REPLACE INTO analysis_records (
            analysis_id, created_at, patient_id, sample_id,
            model_name, model_version, prediction_category,
            detected_candidates, classified_candidates, unclassified_candidates,
            image_quality_status, review_status, payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            aid,
            created_at,
            patient_id or None,
            sample_id or None,
            "RBC Localizer V2 + MobileNetV3 Validator & Morphology Classifier",
            model_version,
            category,
            int(result.get("detected_candidates", 0)),
            int(result.get("classified_candidates", 0)),
            int(result.get("unclassified_candidates", 0)),
            q_status,
            review_status,
            json.dumps(result, allow_nan=False),
        ),
    )

    exp = result.get("explainability") or {}
    conn.execute(
        """
        INSERT OR REPLACE INTO analysis_images (
            image_id, analysis_id, image_name, image_sha256,
            image_width, image_height, original_preview_b64,
            gradcam_heatmap_b64, gradcam_overlay_b64, gradcam_target_layer
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            str(uuid.uuid4()),
            aid,
            result.get("image", "unknown"),
            result.get("image_sha256"),
            result.get("image_width"),
            result.get("image_height"),
            exp.get("original_image"),
            exp.get("heatmap_image"),
            exp.get("overlay_image"),
            exp.get("target_layer"),
        ),
    )

    for c in result.get("candidates") or []:
        conn.execute(
            """
            INSERT OR REPLACE INTO model_predictions (
                prediction_id, analysis_id, cell_id, x, y, crop_size,
                localization_score, rbc_score_pct, original_morphology,
                original_confidence_pct, safety_result, quality_issues
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                aid,
                int(c.get("Cell ID", 0)),
                c.get("X"),
                c.get("Y"),
                c.get("Crop Size"),
                c.get("Localization Score"),
                c.get("RBC Score (%)"),
                c.get("Morphology", "Not Classified"),
                c.get("Morphology Score (%)"),
                c.get("Safety Result"),
                c.get("Issues"),
            ),
        )


def save_analysis(
    result: dict[str, Any],
    patient_id: str | None = None,
    sample_id: str | None = None,
    model_version: str = "v1.0.0 (LocalizerV2 + MobileNetV3)",
) -> None:
    init_db()
    now = _utc_now()
    with _db_lock, _connect() as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO analyses (
                analysis_id, created_at, patient_id, sample_id,
                image_name, image_sha256, image_width, image_height,
                detected_candidates, classified_candidates, unclassified_candidates,
                model_version, human_review_status, reviewer_name, reviewer_comments,
                payload_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                result["analysis_id"],
                now,
                patient_id or None,
                sample_id or None,
                result.get("image", "unknown"),
                result.get("image_sha256"),
                result.get("image_width"),
                result.get("image_height"),
                int(result.get("detected_candidates", 0)),
                int(result.get("classified_candidates", 0)),
                int(result.get("unclassified_candidates", 0)),
                model_version,
                "Pending Expert Review",
                None,
                None,
                json.dumps(result, allow_nan=False),
            ),
        )
        _insert_normalized_analysis(
            conn,
            result=result,
            created_at=now,
            patient_id=patient_id,
            sample_id=sample_id,
            model_version=model_version,
        )
        conn.commit()


def get_analysis(analysis_id: str) -> dict[str, Any] | None:
    init_db()
    with _db_lock, _connect() as conn:
        row = conn.execute(
            """
            SELECT ar.*, ai.image_name, ai.image_sha256, ai.image_width, ai.image_height,
                   ai.original_preview_b64, ai.gradcam_heatmap_b64, ai.gradcam_overlay_b64,
                   ai.gradcam_target_layer
            FROM analysis_records ar
            LEFT JOIN analysis_images ai ON ar.analysis_id = ai.analysis_id
            WHERE ar.analysis_id = ?
            """,
            (analysis_id,),
        ).fetchone()
        if row is None:
            return None
        record = dict(row)
        record["payload"] = json.loads(record.pop("payload_json"))
        record["human_review_status"] = record["review_status"]

        preds = conn.execute(
            "SELECT * FROM model_predictions WHERE analysis_id = ? ORDER BY cell_id ASC",
            (analysis_id,),
        ).fetchall()
        record["model_predictions"] = [dict(p) for p in preds]

        reviews = conn.execute(
            "SELECT * FROM review_records WHERE analysis_id = ? ORDER BY reviewed_at DESC",
            (analysis_id,),
        ).fetchall()
        parsed_reviews = []
        for rv in reviews:
            d = dict(rv)
            d["cell_corrections"] = json.loads(d.pop("cell_corrections_json") or "[]")
            parsed_reviews.append(d)
        record["reviews"] = parsed_reviews

        comments = conn.execute(
            "SELECT * FROM review_comments WHERE analysis_id = ? ORDER BY created_at DESC",
            (analysis_id,),
        ).fetchall()
        record["comments"] = [dict(c) for c in comments]

        reps = conn.execute(
            "SELECT report_id, analysis_id, report_type, filename, generated_at, model_version, human_review_status, reviewer_name FROM report_records WHERE analysis_id = ? ORDER BY generated_at DESC",
            (analysis_id,),
        ).fetchall()
        record["reports"] = [dict(r) for r in reps]
    return record


def list_analyses(
    date_from: str | None = None,
    date_to: str | None = None,
    category: str | None = None,
    review_status: str | None = None,
    patient_id: str | None = None,
    q: str | None = None,
    limit: int = 100,
) -> list[dict[str, Any]]:
    init_db()
    clauses = []
    params: list[Any] = []
    if date_from:
        clauses.append("substr(ar.created_at, 1, 10) >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("substr(ar.created_at, 1, 10) <= ?")
        params.append(date_to)
    if category and category != "All":
        clauses.append("ar.prediction_category = ?")
        params.append(category)
    if review_status and review_status != "All":
        clauses.append("ar.review_status = ?")
        params.append(review_status)
    if patient_id:
        clauses.append("LOWER(COALESCE(ar.patient_id, '')) LIKE ?")
        params.append(f"%{patient_id.strip().lower()}%")
    if q:
        like = f"%{q.strip().lower()}%"
        clauses.append("(LOWER(ar.analysis_id) LIKE ? OR LOWER(COALESCE(ar.patient_id, '')) LIKE ? OR LOWER(ai.image_name) LIKE ?)")
        params.extend([like, like, like])

    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    sql = f"""
        SELECT ar.analysis_id, ar.created_at, ar.patient_id, ar.sample_id,
               ar.model_name, ar.model_version, ar.prediction_category,
               ar.detected_candidates, ar.classified_candidates, ar.unclassified_candidates,
               ar.image_quality_status, ar.review_status,
               ai.image_name, ai.image_width, ai.image_height
        FROM analysis_records ar
        LEFT JOIN analysis_images ai ON ar.analysis_id = ai.analysis_id
        {where}
        ORDER BY ar.created_at DESC
        LIMIT ?
    """
    params.append(limit)
    with _db_lock, _connect() as conn:
        rows = [dict(r) for r in conn.execute(sql, params).fetchall()]
        for row in rows:
            reps = conn.execute(
                "SELECT report_id, report_type, filename, generated_at FROM report_records WHERE analysis_id = ?",
                (row["analysis_id"],),
            ).fetchall()
            row["reports"] = [dict(rp) for rp in reps]
            rv_cnt = conn.execute(
                "SELECT COUNT(*) FROM review_records WHERE analysis_id = ?",
                (row["analysis_id"],),
            ).fetchone()[0]
            row["review_count"] = int(rv_cnt)
    return rows


def add_review(
    analysis_id: str,
    reviewer_role: str,
    reviewer_name: str,
    review_status: str,
    ai_agreement: str,
    reviewer_id: str | None = None,
    comment_text: str | None = None,
    cell_corrections: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    init_db()
    review_id = str(uuid.uuid4())
    now = _utc_now()
    corrections = cell_corrections or []

    with _db_lock, _connect() as conn:
        exists = conn.execute(
            "SELECT 1 FROM analysis_records WHERE analysis_id = ?",
            (analysis_id,),
        ).fetchone()
        if not exists:
            raise KeyError(f"Analysis ID '{analysis_id}' not found")

        conn.execute(
            """
            INSERT INTO review_records (
                review_id, analysis_id, reviewer_role, reviewer_id,
                reviewer_name, review_status, ai_agreement,
                cell_corrections_json, reviewed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                review_id,
                analysis_id,
                reviewer_role,
                reviewer_id,
                reviewer_name,
                review_status,
                ai_agreement,
                json.dumps(corrections),
                now,
            ),
        )
        if comment_text and comment_text.strip():
            conn.execute(
                """
                INSERT INTO review_comments (
                    comment_id, analysis_id, review_id,
                    author_role, author_name, comment_text, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    analysis_id,
                    review_id,
                    reviewer_role,
                    reviewer_name,
                    comment_text.strip(),
                    now,
                ),
            )
        # Update only review_status (never overwrite original AI predictions!)
        conn.execute(
            "UPDATE analysis_records SET review_status = ? WHERE analysis_id = ?",
            (review_status, analysis_id),
        )
        conn.execute(
            "UPDATE analyses SET human_review_status = ?, reviewer_name = ? WHERE analysis_id = ?",
            (review_status, reviewer_name, analysis_id),
        )
        conn.commit()

    return {
        "review_id": review_id,
        "analysis_id": analysis_id,
        "reviewer_role": reviewer_role,
        "reviewer_id": reviewer_id,
        "reviewer_name": reviewer_name,
        "review_status": review_status,
        "ai_agreement": ai_agreement,
        "cell_corrections": corrections,
        "comment_text": comment_text.strip() if comment_text else None,
        "reviewed_at": now,
    }


def get_existing_report(analysis_id: str, report_type: str) -> dict[str, Any] | None:
    init_db()
    with _db_lock, _connect() as conn:
        row = conn.execute(
            "SELECT * FROM report_records WHERE analysis_id = ? AND report_type = ?",
            (analysis_id, report_type),
        ).fetchone()
    if row is None:
        return None
    rec = dict(row)
    if not Path(rec["file_path"]).is_file():
        return None
    return rec


def save_report_metadata(
    analysis_id: str,
    report_type: str,
    filename: str,
    file_path: Path,
    model_version: str,
    human_review_status: str,
    reviewer_name: str | None = None,
    reviewer_comments: str | None = None,
) -> dict[str, Any]:
    init_db()
    report_id = str(uuid.uuid4())
    generated_at = _utc_now()
    resolved = file_path.resolve()
    if not _is_stored_report_path(resolved):
        raise ValueError("Report path must stay inside generated_reports directory")

    with _db_lock, _connect() as conn:
        for table in ("report_records", "reports"):
            conn.execute(
                f"""
                INSERT INTO {table} (
                    report_id, analysis_id, report_type, filename, file_path,
                    generated_at, model_version, human_review_status,
                    reviewer_name, reviewer_comments
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    report_id, analysis_id, report_type, filename, str(resolved),
                    generated_at, model_version, human_review_status,
                    reviewer_name or None, reviewer_comments or None,
                ),
            )
        conn.commit()

    return {
        "report_id": report_id,
        "analysis_id": analysis_id,
        "report_type": report_type,
        "filename": filename,
        "file_path": str(resolved),
        "generated_at": generated_at,
        "model_version": model_version,
        "human_review_status": human_review_status,
        "reviewer_name": reviewer_name or None,
        "reviewer_comments": reviewer_comments or None,
    }


def list_reports(analysis_id: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
    init_db()
    with _db_lock, _connect() as conn:
        if analysis_id:
            rows = conn.execute(
                """
                SELECT r.report_id, r.analysis_id, r.report_type, r.filename,
                       r.generated_at, r.model_version, r.human_review_status,
                       r.reviewer_name, r.reviewer_comments,
                       ar.patient_id, ar.sample_id, ai.image_name,
                       ar.detected_candidates, ar.classified_candidates
                FROM report_records r
                JOIN analysis_records ar ON r.analysis_id = ar.analysis_id
                LEFT JOIN analysis_images ai ON ar.analysis_id = ai.analysis_id
                WHERE r.analysis_id = ?
                ORDER BY r.generated_at DESC
                LIMIT ?
                """,
                (analysis_id, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT r.report_id, r.analysis_id, r.report_type, r.filename,
                       r.generated_at, r.model_version, r.human_review_status,
                       r.reviewer_name, r.reviewer_comments,
                       ar.patient_id, ar.sample_id, ai.image_name,
                       ar.detected_candidates, ar.classified_candidates
                FROM report_records r
                JOIN analysis_records ar ON r.analysis_id = ar.analysis_id
                LEFT JOIN analysis_images ai ON ar.analysis_id = ai.analysis_id
                ORDER BY r.generated_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
    return [dict(r) for r in rows]


def get_report_by_id(report_id: str) -> dict[str, Any] | None:
    init_db()
    with _db_lock, _connect() as conn:
        row = conn.execute(
            "SELECT * FROM report_records WHERE report_id = ?",
            (report_id,),
        ).fetchone()
    if row is None:
        return None
    rec = dict(row)
    resolved = Path(rec["file_path"]).resolve()
    if not _is_stored_report_path(resolved) or not resolved.is_file():
        return None
    return rec
