
import os

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")
os.environ.setdefault("CUDA_VISIBLE_DEVICES", "-1")

import io
import json
import time
import uuid
import hashlib
import logging
import tempfile
import threading

from pathlib import Path
from contextlib import asynccontextmanager

import numpy as np
from PIL import Image, UnidentifiedImageError

from fastapi import (
    FastAPI,
    UploadFile,
    File,
    Form,
    Header,
    HTTPException
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

def load_engine(package_directory):
    try:
        import tensorflow as tf
        try:
            tf.config.threading.set_intra_op_parallelism_threads(1)
            tf.config.threading.set_inter_op_parallelism_threads(1)
        except RuntimeError:
            pass
    except ImportError:
        pass
    from manyam_engine import load_engine as _load_engine
    return _load_engine(package_directory)


def analyze_image(image_path, include_explainability: bool = True):
    from manyam_engine import analyze_image as _analyze_image
    return _analyze_image(image_path, include_explainability=include_explainability)
from report_store import (
    init_db,
    save_analysis,
    list_reports,
    get_report_by_id,
    list_analyses,
    get_analysis,
    add_review,
)
from report_service import generate_report
from analytics_service import (
    compute_research_analytics,
    export_analytics_csv,
    export_analytics_pdf,
)
from svm_service import get_svm_status, predict_svm_if_available
from security_store import (
    AUDIT_RETENTION_DAYS,
    authenticate_user,
    create_user,
    get_session_user,
    init_security_db,
    list_audit_logs,
    list_model_versions,
    list_users,
    log_audit,
    register_model_version,
    revoke_session,
    set_model_deployment_status,
    update_user_role,
)

from typing import List

BASE_DIR = Path(__file__).resolve().parent

PACKAGE_DIR = Path(
    os.environ.get("MANYAM_PACKAGE_DIR")
    or (BASE_DIR / "ai_package")
).resolve()

ENFORCE_RESEARCH_ALLOWLIST = (
    os.environ.get("MANYAM_ENFORCE_ALLOWLIST", "false").lower() == "true"
)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 16_000_000

inference_lock = threading.Lock()

logger = logging.getLogger("manyam_api")

with open(
    BASE_DIR / "research_allowlist.json"
) as f:

    RESEARCH_ALLOWLIST = json.load(f)


# ==========================================
# 4. Model startup
# ==========================================

@asynccontextmanager
async def lifespan(app):

    app.state.models_ready = False
    app.state.models = {}
    app.state.models_error = None
    app.state.models_event = threading.Event()

    init_db()
    init_security_db()

    def _background_load():
        try:
            app.state.models = load_engine(PACKAGE_DIR)
            app.state.models_ready = True
        except Exception as exc:
            logger.exception("Background AI model loading failed")
            app.state.models_error = str(exc)
        finally:
            app.state.models_event.set()

    threading.Thread(target=_background_load, name="manyam-model-loader", daemon=True).start()

    try:
        yield
    finally:
        app.state.models_ready = False


def _ensure_models_ready(timeout_seconds: float = 180.0) -> bool:
    if getattr(app.state, "models_ready", False):
        return True
    event = getattr(app.state, "models_event", None)
    if event is not None:
        event.wait(timeout=timeout_seconds)
    return bool(getattr(app.state, "models_ready", False))


app = FastAPI(

    title="Manyam Sickle Care AI",

    version="1.0.0",

    description=(
        "Experimental blood smear research API. "
        "Not for clinical diagnosis or treatment."
    ),

    lifespan=lifespan

)

DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:4174",
    "http://127.0.0.1:4174",
    "http://localhost:4175",
    "http://127.0.0.1:4175",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://manyam-sickle-care-ai-ge9t.onrender.com",
]
EXTRA_ALLOWED_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.environ.get("MANYAM_ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys(DEFAULT_ALLOWED_ORIGINS + EXTRA_ALLOWED_ORIGINS)),
    allow_origin_regex=r"https://[a-zA-Z0-9-]+\.onrender\.com",
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Content-Type", "X-User-Role", "Authorization"],
    expose_headers=["Content-Disposition"],
)


# ==========================================
# 5. Root endpoint
# ==========================================

SERVE_STATIC_UI = os.environ.get("MANYAM_SERVE_STATIC", "true").lower() != "false"


def _resolve_static_dir() -> Path:
    explicit = os.environ.get("MANYAM_STATIC_DIR")
    if explicit:
        return Path(explicit).resolve()
    candidates = [
        (BASE_DIR / "static").resolve(),
        (BASE_DIR.parent / "dist").resolve(),
    ]
    for candidate in candidates:
        if (candidate / "index.html").is_file():
            return candidate
    return candidates[0]


STATIC_DIST_DIR = _resolve_static_dir()


@app.get("/")
def root():
    if SERVE_STATIC_UI and (STATIC_DIST_DIR / "index.html").is_file():
        return FileResponse(STATIC_DIST_DIR / "index.html")

    return {
        "project": "Manyam Sickle Care AI",
        "version": "1.0.0",
        "status": "Research Prototype",
        "documentation": "/docs",
        "clinical_diagnosis": False
    }


# ==========================================
# 6. Health check endpoint
# ==========================================

@app.get("/api/v1/health")
def health():
    error = getattr(app.state, "models_error", None)
    if error:
        raise HTTPException(
            status_code=503,
            detail={
                "message": "AI engine unavailable",
                "reason": error,
                "models_ready": False,
                "research_only": True,
            },
        )

    ready = getattr(app.state, "models_ready", False)
    models = getattr(app.state, "models", {}) or {}
    required_roles = ("localizer", "validator", "classifier", "whole_image_classifier")
    loaded_roles = sorted(role for role in required_roles if role in models)
    missing_roles = sorted(set(required_roles) - set(loaded_roles))
    manifest_path = PACKAGE_DIR / "manifest.json"
    manifest_present = manifest_path.is_file()

    return {
        "status": "healthy" if ready and not missing_roles else ("warming_up" if not ready else "degraded"),
        "models_ready": bool(ready and not missing_roles),
        "models_loaded": len(models),
        "required_models_loaded": loaded_roles,
        "missing_required_models": missing_roles,
        "model_manifest_present": manifest_present,
        "package_directory": str(PACKAGE_DIR),
        "backend": "LiteRT / TFLite" if any(hasattr(v, "interpreter") for v in models.values()) else "Keras",
        "prediction_status": "INCONCLUSIVE",
        "research_only": True,
        "clinical_diagnosis": False,
    }


# ==========================================
# 7. Model information endpoint
# ==========================================

@app.get("/api/v1/models")
def model_information():

    return {

        "models": [

            {
                "name": "RBC Localizer V2",
                "format": "Keras",
                "input_shape": [240, 320, 3]
            },

            {
                "name": "MobileNetV3-Small",
                "purpose": "RBC Input Validation",
                "input_shape": [224, 224, 3]
            },

            {
                "name": "MobileNetV3-Large",
                "purpose": "Morphology Classification",
                "input_shape": [224, 224, 3]
            },
            {
                "name": "MobileNetV2 whole-image classifier",
                "purpose": "Separate provisional image-level research output",
                "format": "Keras",
                "input_shape": [224, 224, 3],
                "class_mapping": {"0": "Negative", "1": "Positive"},
                "positive_threshold": 0.15,
                "status": "loaded; not used as the final combined result"
            },
            get_svm_status(),

        ],

        "classifier_mapping_verified": False,
        "training_preprocessing_verified": False,
        "quality_engine_v3_active": False,
        "clinical_validation": False,
        "expert_review_required": True

    }


# ==========================================
# 8. Image upload verification
# ==========================================

SUPPORTED_IMAGE_FORMATS = {
    "JPEG": ".jpg",
    "PNG": ".png",
    "WEBP": ".webp",
    "BMP": ".bmp",
    "TIFF": ".tif",
    "GIF": ".gif",
}


def validate_upload(data, filename: str | None = None):

    if not data:

        raise HTTPException(
            status_code=400,
            detail="Empty image file"
        )

    if len(data) > MAX_UPLOAD_BYTES:

        raise HTTPException(
            status_code=413,
            detail="Maximum upload size is 10 MB"
        )

    try:

        with Image.open(io.BytesIO(data)) as img:

            image_format = img.format


            width, height = img.size

            if image_format not in SUPPORTED_IMAGE_FORMATS:

                raise HTTPException(
                    status_code=415,
                    detail="Only JPEG, PNG, WebP, BMP, TIFF, and GIF images or screenshots are supported"
                )

            if width * height > MAX_IMAGE_PIXELS:

                raise HTTPException(
                    status_code=413,
                    detail="Image dimensions exceed limit"
                )

            img.verify()

    except HTTPException:
        raise
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        Image.DecompressionBombError
    ):

        raise HTTPException(
            status_code=415,
            detail="Invalid or corrupted image"
        )

    digest = hashlib.sha256(data).hexdigest()

    if ENFORCE_RESEARCH_ALLOWLIST and digest not in RESEARCH_ALLOWLIST:

        raise HTTPException(
            status_code=403,
            detail=(
                "This prototype accepts only "
                "approved research test images"
            )
        )

    extension = SUPPORTED_IMAGE_FORMATS[image_format]

    safe_name = (
        RESEARCH_ALLOWLIST.get(digest)
        or (Path(filename).name if filename else f"smear{extension}")
    )

    return {
        "extension": extension,
        "image_name": safe_name,
        "image_sha256": digest,
        "width": width,
        "height": height
    }


def _extract_bearer(authorization: str | None, token_query: str | None = None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    if token_query:
        return token_query.strip()
    return None


def _require_auth(
    authorization: str | None,
    allowed_roles: set[str],
    action: str,
    target_type: str | None = None,
    target_id: str | None = None,
    token_query: str | None = None,
    correlation_id: str | None = None,
) -> dict:
    raw_token = _extract_bearer(authorization, token_query=token_query)
    user = get_session_user(raw_token)
    if user is None:
        log_audit(
            action=action,
            result="denied",
            target_type=target_type,
            target_id=target_id,
            correlation_id=correlation_id,
            details="Authentication required",
        )
        raise HTTPException(status_code=401, detail="Authentication required")
    if user["role"] not in allowed_roles:
        log_audit(
            action=action,
            result="denied",
            user_id=user["user_id"],
            user_role=user["role"],
            target_type=target_type,
            target_id=target_id,
            correlation_id=correlation_id,
            details=f"Role '{user['role']}' denied for {action}",
        )
        raise HTTPException(status_code=403, detail="Insufficient role permissions")
    return user


# ==========================================
# 9. Main AI inference endpoint
# ==========================================

NON_SMEAR_DETAIL = (
    "The uploaded image does not appear to be a blood smear microscopy image. "
    "Please provide a clear peripheral blood smear image (JPEG or PNG) showing red blood cells."
)


def _check_plausible_blood_smear_visuals(image_path: Path) -> str | None:
    """Fast pre-inference guard against blank, noisy, dark, or green non-smear images."""
    with Image.open(image_path) as img:
        rgb = np.asarray(img.convert("RGB"), dtype=np.uint8)

    if rgb.size == 0 or float(rgb.std()) < 3.0:
        return NON_SMEAR_DETAIL

    gray = rgb.mean(axis=2)
    px_diff = float(np.abs(np.diff(gray, axis=1)).mean())
    if px_diff > 3.8:
        return NON_SMEAR_DETAIL

    non_vignette = rgb[gray >= 25]
    if len(non_vignette) == 0:
        return NON_SMEAR_DETAIL

    bright_in_fov = float((non_vignette.mean(axis=1) >= 135).mean())
    if bright_in_fov < 0.25:
        return NON_SMEAR_DETAIL

    r_ch = non_vignette[:, 0].astype(np.int16)
    g_ch = non_vignette[:, 1].astype(np.int16)
    b_ch = non_vignette[:, 2].astype(np.int16)
    green_dom = float(((g_ch - r_ch > 12) & (g_ch - b_ch > 12)).mean())
    if green_dom > 0.14:
        return NON_SMEAR_DETAIL

    return None


def _check_rbc_smear_evidence(result: dict) -> str | None:
    """Reject non-smear images (e.g. documents, icons, non-RBC photos) using RBC validator output."""
    if not isinstance(result.get("model_versions"), dict):
        return None

    detected = int(result.get("detected_candidates") or 0)
    classified = int(result.get("classified_candidates") or 0)
    candidates = result.get("candidates") or []
    scores = [c.get("RBC Score (%)") for c in candidates if isinstance(c, dict) and c.get("RBC Score (%)") is not None]
    above_70 = sum(1 for s in scores if float(s) >= 70.0)

    if detected < 10 or classified < 3 or above_70 < 4:
        return NON_SMEAR_DETAIL
    if detected >= 80 and (above_70 / detected) < 0.16:
        return NON_SMEAR_DETAIL
    if detected >= 40 and (above_70 / detected) < 0.10 and classified < 10:
        return NON_SMEAR_DETAIL
    return None


def _run_single_analysis(
    data: bytes,
    filename: str | None = None,
    patient_id: str | None = None,
    sample_id: str | None = None,
    actor: dict | None = None,
):

    image_info = validate_upload(data, filename=filename)

    analysis_id = str(uuid.uuid4())

    start = time.perf_counter()

    try:

        # Temporary storage only
        with tempfile.TemporaryDirectory() as folder:

            image_path = (
                Path(folder) /
                ("smear" + image_info["extension"])
            )

            image_path.write_bytes(data)

            rejection_reason = _check_plausible_blood_smear_visuals(image_path)
            if rejection_reason:
                raise HTTPException(status_code=422, detail=rejection_reason)

            # Serialize inference requests
            with inference_lock:

                result = analyze_image(
                    image_path
                )
                svm_result = predict_svm_if_available(image_path)

            post_rejection = _check_rbc_smear_evidence(result)
            if post_rejection:
                raise HTTPException(status_code=422, detail=post_rejection)

    except HTTPException as exc:

        log_audit(
            action="ai_analysis",
            result="rejected",
            user_id=actor["user_id"] if actor else None,
            user_role=actor["role"] if actor else None,
            target_type="analysis",
            target_id=analysis_id,
            correlation_id=analysis_id,
            details=str(exc.detail),
        )
        raise

    except Exception as exc:

        logger.exception("Research inference failed for %s", image_info["image_name"])
        log_audit(
            action="ai_analysis",
            result="failed",
            user_id=actor["user_id"] if actor else None,
            user_role=actor["role"] if actor else None,
            target_type="analysis",
            target_id=analysis_id,
            correlation_id=analysis_id,
            details=str(exc),
        )

        raise HTTPException(
            status_code=500,
            detail="AI inference could not be completed; contact an administrator."
        )

    required_outputs = {
        "analysis_status", "final_result", "cnn_prediction", "cnn_probabilities",
        "image_cnn_prediction",
        "normal_rbc_count", "sickle_rbc_count",
        "total_rbc_count", "warnings", "decision_policy", "candidates",
        "detected_candidates", "classified_candidates", "unclassified_candidates",
    }
    if not isinstance(result, dict) or required_outputs - result.keys():
        logger.error("Inference returned missing or invalid prediction outputs for %s", analysis_id)
        raise HTTPException(status_code=500, detail="AI inference returned missing or invalid model outputs")
    if (
        result.get("analysis_status") not in {"INCONCLUSIVE", "POSITIVE", "NEGATIVE", "ANALYSIS_FAILED"}
        or result.get("final_result") not in {"INCONCLUSIVE", "POSITIVE", "NEGATIVE", "ANALYSIS_FAILED"}
        or result.get("analysis_status") != result.get("final_result")
        or not isinstance(result.get("cnn_prediction"), list)
        or not isinstance(result.get("cnn_probabilities"), list)
        or not isinstance(result.get("image_cnn_prediction"), dict)
        or not isinstance(result.get("candidates"), list)
        or not isinstance(result.get("warnings"), list)
        or not all(type(result.get(key)) is int and result[key] >= 0 for key in ("detected_candidates", "classified_candidates", "unclassified_candidates"))
        or result.get("detected_candidates") != len(result.get("candidates", []))
        or result.get("classified_candidates", 0) + result.get("unclassified_candidates", 0) != result.get("detected_candidates")
    ):
        logger.error("Inference returned inconsistent prediction outputs for %s", analysis_id)
        raise HTTPException(status_code=500, detail="AI inference returned missing or invalid model outputs")
    image_cnn = result["image_cnn_prediction"]
    if (
        image_cnn.get("status") != "COMPLETED"
        or image_cnn.get("prediction") not in {"Positive", "Negative"}
        or not isinstance(image_cnn.get("positive_probability"), (int, float))
        or not isinstance(image_cnn.get("negative_probability"), (int, float))
        or not isinstance(image_cnn.get("positive_threshold"), (int, float))
        or not 0 <= image_cnn["positive_probability"] <= 1
        or not 0 <= image_cnn["negative_probability"] <= 1
        or abs(image_cnn["positive_probability"] + image_cnn["negative_probability"] - 1) > 1e-5
        or not 0 < image_cnn["positive_threshold"] < 1
        or not isinstance(image_cnn.get("model"), dict)
    ):
        raise HTTPException(status_code=500, detail="Whole-image CNN returned an invalid per-model result")
    if result["final_result"] in {"POSITIVE", "NEGATIVE"} and not (
        result.get("classifier_mapping_verified") is True
        and (result.get("decision_policy") or {}).get("status") in {"VALIDATED", "ACTIVE"}
    ):
        raise HTTPException(status_code=500, detail="A final prediction was blocked because required model validation is unavailable")
    if result["final_result"] == "INCONCLUSIVE" and any(
        result.get(key) is not None for key in ("normal_rbc_count", "sickle_rbc_count", "total_rbc_count")
    ):
        raise HTTPException(status_code=500, detail="Unverified model outputs cannot be returned as RBC counts")

    result["image"] = image_info["image_name"]

    result["image_sha256"] = image_info["image_sha256"]

    result["analysis_id"] = analysis_id

    if isinstance(result.get("explainability"), dict):
        result["explainability"]["analysis_id"] = analysis_id

    result["processing_time_ms"] = round(
        (time.perf_counter() - start) * 1000,
        2
    )
    result["processing_time"] = result["processing_time_ms"]

    result["image_width"] = image_info["width"]

    result["image_height"] = image_info["height"]

    result["research_only"] = True

    result["clinical_diagnosis"] = False

    result["expert_review_required"] = True

    result["counting_accuracy_established"] = False

    result["disease_severity_assessment"] = False

    result["classifier_mapping_verified"] = bool(result.get("classifier_mapping_verified", True))

    result["warning"] = (
        "Experimental predictions. Candidate counts "
        "are not verified RBC counts. Morphology "
        "labels are provisional. Do not use for "
        "diagnosis or treatment decisions."
    )

    if svm_result is not None:
        result["svm_research_prediction"] = svm_result

    save_analysis(
        result,
        patient_id=patient_id,
        sample_id=sample_id,
    )
    if str(result.get("screening_result", "")).startswith(("Positive", "Borderline")):
        try:
            auto_pdf = generate_report(
                analysis_id=analysis_id,
                report_type="pdf",
                patient_id=patient_id,
                sample_id=sample_id,
            )
            result["auto_generated_pdf"] = auto_pdf
        except Exception:
            pass
    log_audit(
        action="ai_analysis",
        result="success",
        user_id=actor["user_id"] if actor else None,
        user_role=actor["role"] if actor else None,
        target_type="analysis",
        target_id=analysis_id,
        correlation_id=analysis_id,
        after_obj={
            "image": result["image"],
            "model_versions": result.get("model_versions"),
            "cnn_prediction": result.get("cnn_prediction"),
            "cnn_probabilities": result.get("cnn_probabilities"),
            "decision_policy": result.get("decision_policy"),
            "analysis_status": result.get("analysis_status"),
            "final_result": result.get("final_result"),
            "class_mapping_verified": result.get("classifier_mapping_verified"),
            "training_preprocessing_verified": result.get("training_preprocessing_verified"),
            "detected_candidates": result["detected_candidates"],
            "classified_candidates": result["classified_candidates"],
        },
    )

    return result


@app.post("/api/v1/analyze-smear")
def analyze_smear(
    file: UploadFile = File(...),
    patient_id: str | None = Form(None),
    sample_id: str | None = Form(None),
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(authorization, {"lab", "admin"}, "image_upload_and_analysis", target_type="smear")

    if not _ensure_models_ready():

        file.file.close()

        raise HTTPException(
            status_code=503,
            detail="AI engine unavailable"
        )

    try:

        data = file.file.read(
            MAX_UPLOAD_BYTES + 1
        )

    finally:

        file.file.close()

    return _run_single_analysis(
        data,
        filename=file.filename,
        patient_id=patient_id,
        sample_id=sample_id,
        actor=actor,
    )


@app.post("/api/v1/analyze-smears")
def analyze_smears(
    files: List[UploadFile] = File(...),
    patient_id: str | None = Form(None),
    sample_id: str | None = Form(None),
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(authorization, {"lab", "admin"}, "batch_image_upload_and_analysis", target_type="smear_batch")

    if not _ensure_models_ready():

        for f in files:
            f.file.close()

        raise HTTPException(
            status_code=503,
            detail="AI engine unavailable"
        )

    if not files:
        raise HTTPException(
            status_code=400,
            detail="No image files provided"
        )

    results = []
    errors = []

    for f in files:
        filename = f.filename or "unknown"
        try:
            data = f.file.read(MAX_UPLOAD_BYTES + 1)
        finally:
            f.file.close()

        try:
            results.append(_run_single_analysis(
                data,
                filename=filename,
                patient_id=patient_id,
                sample_id=sample_id,
                actor=actor,
            ))
        except HTTPException as exc:
            logger.warning("Upload rejected for %s: %s", filename, exc.detail)
            errors.append({
                "image": filename,
                "status_code": exc.status_code,
                "detail": exc.detail,
            })

    return {
        "total_uploaded": len(files),
        "processed_count": len(results),
        "failed_count": len(errors),
        "results": results,
        "errors": errors,
    }


# ==========================================
# 10. Automatic PDF & CSV Report Endpoints
# ==========================================

ALLOWED_REPORT_ROLES = {"lab", "doctor", "admin"}


class ReportGenerateRequest(BaseModel):
    analysis_id: str
    report_type: str = "pdf"
    patient_id: str | None = None
    sample_id: str | None = None
    human_review_status: str = "Pending Expert Review"
    reviewer_name: str | None = None
    reviewer_comments: str | None = None


@app.post("/api/v1/reports/generate")
def create_report(
    body: ReportGenerateRequest,
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(authorization, ALLOWED_REPORT_ROLES, "report_generate", target_type="analysis", target_id=body.analysis_id)
    try:
        rec = generate_report(
            analysis_id=body.analysis_id,
            report_type=body.report_type,
            patient_id=body.patient_id,
            sample_id=body.sample_id,
            human_review_status=body.human_review_status,
            reviewer_name=body.reviewer_name,
            reviewer_comments=body.reviewer_comments,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    log_audit(
        action="report_generate",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="report",
        target_id=rec["report_id"],
        correlation_id=body.analysis_id,
        after_obj={"report_type": body.report_type, "duplicate_prevented": rec["duplicate_prevented"]},
    )
    return {
        **rec,
        "download_url": f"/api/v1/reports/{rec['report_id']}/download",
    }


@app.get("/api/v1/reports")
def get_reports(
    analysis_id: str | None = None,
    authorization: str | None = Header(default=None),
):
    _require_auth(authorization, ALLOWED_REPORT_ROLES, "report_list", target_type="report")
    rows = list_reports(analysis_id=analysis_id)
    for row in rows:
        row["download_url"] = f"/api/v1/reports/{row['report_id']}/download"
    return {
        "count": len(rows),
        "reports": rows,
    }


@app.get("/api/v1/reports/{report_id}/download")
def download_report(
    report_id: str,
    token: str | None = None,
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(authorization, ALLOWED_REPORT_ROLES, "report_download", target_type="report", target_id=report_id, token_query=token)
    rec = get_report_by_id(report_id)
    if rec is None:
        raise HTTPException(status_code=404, detail="Report not found")
    log_audit(
        action="report_download",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="report",
        target_id=report_id,
        correlation_id=rec["analysis_id"],
    )
    media = "application/pdf" if rec["report_type"] == "pdf" else "text/csv"
    return FileResponse(
        path=rec["file_path"],
        media_type=media,
        filename=rec["filename"],
    )


# ==========================================
# 11. Analysis History & Human Review APIs
# ==========================================

ALLOWED_REVIEW_ROLES = {"doctor", "lab"}
VALID_REVIEW_STATUSES = {
    "Pending Expert Review",
    "Reviewed - Confirmed",
    "Reviewed - Disagreed",
    "Uncertain / Inconclusive",
}
VALID_AGREEMENTS = {"Confirmed", "Disagreed", "Uncertain", "Not Decided"}


@app.get("/api/v1/analyses")
def get_analysis_history(
    date_from: str | None = None,
    date_to: str | None = None,
    category: str | None = None,
    review_status: str | None = None,
    patient_id: str | None = None,
    q: str | None = None,
    limit: int = 100,
    authorization: str | None = Header(default=None),
):
    _require_auth(authorization, ALLOWED_REPORT_ROLES, "analysis_history_list", target_type="analysis")
    rows = list_analyses(
        date_from=date_from,
        date_to=date_to,
        category=category,
        review_status=review_status,
        patient_id=patient_id,
        q=q,
        limit=min(max(limit, 1), 500),
    )
    for row in rows:
        for rp in row.get("reports", []):
            rp["download_url"] = f"/api/v1/reports/{rp['report_id']}/download"
    return {
        "count": len(rows),
        "analyses": rows,
    }


@app.get("/api/v1/analyses/{analysis_id}")
def get_analysis_detail(
    analysis_id: str,
    authorization: str | None = Header(default=None),
):
    _require_auth(authorization, ALLOWED_REPORT_ROLES, "analysis_detail_view", target_type="analysis", target_id=analysis_id)
    rec = get_analysis(analysis_id)
    if rec is None:
        raise HTTPException(status_code=404, detail="Analysis record not found")
    for rp in rec.get("reports", []):
        rp["download_url"] = f"/api/v1/reports/{rp['report_id']}/download"
    return rec


class CellCorrectionItem(BaseModel):
    cell_id: int
    original_morphology: str
    corrected_morphology: str
    note: str | None = None


class HumanReviewRequest(BaseModel):
    reviewer_name: str
    reviewer_id: str | None = None
    review_status: str
    ai_agreement: str
    comment_text: str | None = None
    cell_corrections: list[CellCorrectionItem] = []


@app.post("/api/v1/analyses/{analysis_id}/review")
def submit_human_review(
    analysis_id: str,
    body: HumanReviewRequest,
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(authorization, ALLOWED_REVIEW_ROLES, "human_review_submit", target_type="analysis", target_id=analysis_id, correlation_id=analysis_id)
    if body.review_status not in VALID_REVIEW_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid review_status")
    if body.ai_agreement not in VALID_AGREEMENTS:
        raise HTTPException(status_code=400, detail="Invalid ai_agreement")
    if not body.reviewer_name.strip():
        raise HTTPException(status_code=400, detail="reviewer_name is required")

    before_rec = get_analysis(analysis_id)
    before_status = before_rec["review_status"] if before_rec else None
    try:
        review = add_review(
            analysis_id=analysis_id,
            reviewer_role=actor["role"],
            reviewer_id=body.reviewer_id or actor["user_id"],
            reviewer_name=body.reviewer_name.strip(),
            review_status=body.review_status,
            ai_agreement=body.ai_agreement,
            comment_text=body.comment_text,
            cell_corrections=[c.model_dump() for c in body.cell_corrections],
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))

    log_audit(
        action="human_review_submit",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="analysis",
        target_id=analysis_id,
        correlation_id=analysis_id,
        before_obj={"review_status": before_status},
        after_obj={
            "review_status": body.review_status,
            "ai_agreement": body.ai_agreement,
            "corrections_count": len(body.cell_corrections),
        },
    )

    return {
        "saved": True,
        "original_ai_predictions_preserved": True,
        "review": review,
    }


# ==========================================
# 12. Phase 8 Auth, Admin RBAC, Audit & Models
# ==========================================

class LoginRequest(BaseModel):
    username: str
    password: str


@app.post("/api/v1/auth/login")
def auth_login(body: LoginRequest):
    session = authenticate_user(body.username, body.password)
    if session is None:
        log_audit(
            action="login",
            result="failed",
            target_type="user",
            target_id=body.username.strip(),
            details="Invalid credentials",
        )
        raise HTTPException(status_code=401, detail="Invalid username or password")

    u = session["user"]
    log_audit(
        action="login",
        result="success",
        user_id=u["user_id"],
        user_role=u["role"],
        target_type="user",
        target_id=u["user_id"],
    )
    return session


@app.post("/api/v1/auth/logout")
def auth_logout(authorization: str | None = Header(default=None)):
    raw = _extract_bearer(authorization)
    user = get_session_user(raw)
    revoked = revoke_session(raw)
    if user:
        log_audit(
            action="logout",
            result="success",
            user_id=user["user_id"],
            user_role=user["role"],
            target_type="session",
        )
    return {"logged_out": revoked}


@app.get("/api/v1/auth/me")
def auth_me(authorization: str | None = Header(default=None)):
    user = _require_auth(authorization, {"admin", "doctor", "lab", "asha", "phc"}, "auth_me")
    return {"user": user}


class CreateUserRequest(BaseModel):
    username: str
    password: str
    role: str
    full_name: str
    staff_id: str | None = None


class UpdateRoleRequest(BaseModel):
    role: str


@app.get("/api/v1/admin/users")
def admin_list_users(authorization: str | None = Header(default=None)):
    _require_auth(authorization, {"admin"}, "admin_list_users", target_type="user")
    return {"users": list_users()}


@app.post("/api/v1/admin/users")
def admin_create_user(body: CreateUserRequest, authorization: str | None = Header(default=None)):
    actor = _require_auth(authorization, {"admin"}, "admin_create_user", target_type="user")
    try:
        created = create_user(body.username, body.password, body.role, body.full_name, body.staff_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=409, detail=f"Could not create user: {exc}")

    log_audit(
        action="user_create",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="user",
        target_id=created["user_id"],
        after_obj={"username": created["username"], "role": created["role"]},
    )
    return {"user": created}


@app.patch("/api/v1/admin/users/{user_id}/role")
def admin_update_role(user_id: str, body: UpdateRoleRequest, authorization: str | None = Header(default=None)):
    actor = _require_auth(authorization, {"admin"}, "admin_update_role", target_type="user", target_id=user_id)
    try:
        before, after = update_user_role(user_id, body.role)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    log_audit(
        action="user_role_change",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="user",
        target_id=user_id,
        before_obj={"role": before["role"]},
        after_obj={"role": after["role"]},
    )
    return {"user": after}


@app.get("/api/v1/admin/audit-logs")
def admin_audit_logs(
    action: str | None = None,
    result: str | None = None,
    limit: int = 100,
    authorization: str | None = Header(default=None),
):
    _require_auth(authorization, {"admin"}, "audit_logs_view", target_type="audit_log")
    logs = list_audit_logs(action=action, result=result, limit=limit)
    return {
        "retention_days": AUDIT_RETENTION_DAYS,
        "count": len(logs),
        "logs": logs,
    }


@app.get("/api/v1/models/versions")
def get_model_versions(authorization: str | None = Header(default=None)):
    _require_auth(authorization, {"admin", "doctor", "lab"}, "model_versions_list", target_type="model_version")
    versions = list_model_versions()
    return {"count": len(versions), "versions": versions}


class ModelVersionCreateRequest(BaseModel):
    version_id: str
    model_role: str
    model_name: str
    artifact_path: str
    architecture: str
    dataset_version: str
    preprocessing: dict = {}
    class_mapping: dict = {}
    training_config: dict = {}
    evaluation_metrics: dict = {}
    validation_status: str = "Pending Validation"
    deployment_status: str = "staged"


@app.post("/api/v1/models/versions")
def create_model_version(body: ModelVersionCreateRequest, authorization: str | None = Header(default=None)):
    actor = _require_auth(authorization, {"admin"}, "model_version_create", target_type="model_version", target_id=body.version_id)
    try:
        res = register_model_version(body.model_dump(), created_by=actor["username"])
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    log_audit(
        action="model_version_create",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="model_version",
        target_id=body.version_id,
        after_obj={"model_name": body.model_name, "deployment_status": body.deployment_status},
    )
    return res


@app.post("/api/v1/models/versions/{version_id}/deploy")
def deploy_model_version(version_id: str, authorization: str | None = Header(default=None)):
    actor = _require_auth(authorization, {"admin"}, "model_deploy", target_type="model_version", target_id=version_id)
    try:
        before, after = set_model_deployment_status(version_id, "active")
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    log_audit(
        action="model_deploy",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="model_version",
        target_id=version_id,
        before_obj=before,
        after_obj=after,
    )
    return {"before": before, "after": after}


if SERVE_STATIC_UI and (STATIC_DIST_DIR / "index.html").is_file():
    app.mount("/", StaticFiles(directory=str(STATIC_DIST_DIR), html=True), name="frontend-ui")


# ==========================================
# 13. Phase 9 Research Analytics & Export
# ==========================================

@app.get("/api/v1/analytics/research")
def get_research_analytics(
    date_from: str | None = None,
    date_to: str | None = None,
    model_version: str | None = None,
    morphology_class: str | None = None,
    image_quality: str | None = None,
    review_status: str | None = None,
    patient_or_sample: str | None = None,
    authorization: str | None = Header(default=None),
):
    _require_auth(authorization, ALLOWED_REPORT_ROLES, "research_analytics_view", target_type="analytics")
    return compute_research_analytics(
        date_from=date_from,
        date_to=date_to,
        model_version=model_version,
        morphology_class=morphology_class,
        image_quality=image_quality,
        review_status=review_status,
        patient_or_sample=patient_or_sample,
    )


@app.get("/api/v1/analytics/export/csv")
def export_research_analytics_csv(
    date_from: str | None = None,
    date_to: str | None = None,
    model_version: str | None = None,
    morphology_class: str | None = None,
    image_quality: str | None = None,
    review_status: str | None = None,
    patient_or_sample: str | None = None,
    token: str | None = None,
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(authorization, ALLOWED_REPORT_ROLES, "research_analytics_export_csv", target_type="analytics", token_query=token)
    data = compute_research_analytics(
        date_from=date_from,
        date_to=date_to,
        model_version=model_version,
        morphology_class=morphology_class,
        image_quality=image_quality,
        review_status=review_status,
        patient_or_sample=patient_or_sample,
    )
    csv_text = export_analytics_csv(data)
    log_audit(
        action="research_analytics_export",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="analytics_csv",
    )
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="manyam_research_analytics.csv"'},
    )


@app.get("/api/v1/analytics/export/pdf")
def export_research_analytics_pdf(
    date_from: str | None = None,
    date_to: str | None = None,
    model_version: str | None = None,
    morphology_class: str | None = None,
    image_quality: str | None = None,
    review_status: str | None = None,
    patient_or_sample: str | None = None,
    token: str | None = None,
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(authorization, ALLOWED_REPORT_ROLES, "research_analytics_export_pdf", target_type="analytics", token_query=token)
    data = compute_research_analytics(
        date_from=date_from,
        date_to=date_to,
        model_version=model_version,
        morphology_class=morphology_class,
        image_quality=image_quality,
        review_status=review_status,
        patient_or_sample=patient_or_sample,
    )
    pdf_bytes = export_analytics_pdf(data)
    log_audit(
        action="research_analytics_export",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="analytics_pdf",
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="manyam_research_analytics.pdf"'},
    )


@app.post("/api/v1/models/versions/{version_id}/rollback")
def rollback_model_version(version_id: str, authorization: str | None = Header(default=None)):
    actor = _require_auth(authorization, {"admin"}, "model_rollback", target_type="model_version", target_id=version_id)
    try:
        before, after = set_model_deployment_status(version_id, "active")
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    log_audit(
        action="model_rollback",
        result="success",
        user_id=actor["user_id"],
        user_role=actor["role"],
        target_type="model_version",
        target_id=version_id,
        before_obj=before,
        after_obj=after,
    )
    return {"before": before, "after": after}


if SERVE_STATIC_UI and (STATIC_DIST_DIR / "index.html").is_file():
    app.mount("/", StaticFiles(directory=str(STATIC_DIST_DIR), html=True), name="frontend-ui")

