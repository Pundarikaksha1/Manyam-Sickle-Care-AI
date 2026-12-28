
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
    HTTPException,
    Request,
)
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from manyam_engine import (
    get_engine_status,
    resolve_package_dir,
    unload_engine,
)

def load_engine(package_directory):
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
from rbc_detector_service import (
    build_detections_from_localizer_candidates,
    detect_rbcs_standalone,
    get_yolo_detector_status,
)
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
from collector_store import (
    acknowledge_lab_sample_receipt,
    assign_collection_task,
    create_sample_collection,
    get_collector_dashboard_summary,
    get_collector_profile,
    get_collector_sample_detail,
    init_collector_db,
    list_collector_assigned_patients,
    list_collector_history,
    list_collector_notifications,
    list_lab_incoming_samples,
    list_reference_data,
    list_workflow_patients,
    mark_collector_notification_read,
    record_lab_sample_decision,
    record_patient_consent,
    register_patient_record,
    start_lab_sample_processing,
    transfer_collector_sample,
    verify_collector_assignment,
)

from typing import List

BASE_DIR = Path(__file__).resolve().parent

PACKAGE_DIR = resolve_package_dir(os.environ.get("MANYAM_PACKAGE_DIR"))

ENFORCE_RESEARCH_ALLOWLIST = (
    os.environ.get("MANYAM_ENFORCE_ALLOWLIST", "false").lower() == "true"
)
ASYNC_MODEL_LOAD = (
    os.environ.get("MANYAM_ASYNC_MODEL_LOAD", "false").lower() == "true"
)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 16_000_000
MAX_BATCH_FILES = 10

inference_lock = threading.Lock()
_model_load_lock = threading.Lock()

if not logging.getLogger().handlers:
    logging.basicConfig(
        level=os.environ.get("MANYAM_LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )
logger = logging.getLogger("manyam_api")

with open(
    BASE_DIR / "research_allowlist.json",
    encoding="utf-8",
) as f:

    RESEARCH_ALLOWLIST = json.load(f)


# ==========================================
# 4. Model startup & shutdown
# ==========================================

def _load_models_once(app) -> None:
    with _model_load_lock:
        if getattr(app.state, "models_ready", False):
            return
        app.state.models_state = "loading"
        app.state.models_error = None
        try:
            logger.info("Initializing AI engine from package directory: %s", PACKAGE_DIR)
            loaded = load_engine(PACKAGE_DIR)
            app.state.models = loaded
            app.state.models_ready = True
            app.state.models_state = "ready"
            app.state.models_error = None
            status = get_engine_status()
            logger.info(
                "AI engine ready: %d/%d models loaded (%s).",
                status["models_loaded"],
                status["expected_models"],
                status["runtime"],
            )
        except Exception as exc:
            err_msg = f"{type(exc).__name__}: {exc}"
            app.state.models = {}
            app.state.models_ready = False
            app.state.models_state = "failed"
            app.state.models_error = err_msg
            logger.exception("AI model loading failed during startup: %s", err_msg)
        finally:
            app.state.models_event.set()


@asynccontextmanager
async def lifespan(app):

    app.state.models_ready = False
    app.state.models_state = "loading"
    app.state.models = {}
    app.state.models_error = None
    app.state.models_event = threading.Event()
    app.state.started_at = time.time()

    init_db()
    init_security_db()
    init_collector_db()

    if ASYNC_MODEL_LOAD:
        logger.info("Starting AI model loader in background thread (MANYAM_ASYNC_MODEL_LOAD=true).")
        threading.Thread(
            target=_load_models_once,
            args=(app,),
            name="manyam-model-loader",
            daemon=True,
        ).start()
    else:
        _load_models_once(app)

    try:
        yield
    finally:
        logger.info("Shutting down Manyam Sickle Care AI API; releasing model references.")
        unload_engine()
        app.state.models = {}
        app.state.models_ready = False
        app.state.models_state = "stopped"
        app.state.models_event.clear()


def _ensure_models_ready(timeout_seconds: float = 180.0) -> bool:
    if getattr(app.state, "models_ready", False):
        return True
    if getattr(app.state, "models_state", None) == "failed":
        return False
    event = getattr(app.state, "models_event", None)
    if event is not None and getattr(app.state, "models_state", None) == "loading":
        event.wait(timeout=timeout_seconds)
    return bool(getattr(app.state, "models_ready", False))


def _model_unavailable_detail() -> str:
    err = getattr(app.state, "models_error", None)
    state = getattr(app.state, "models_state", "not_loaded")
    if err:
        return f"AI engine unavailable (model load failed): {err}"
    if state == "loading":
        return "AI models are still loading. Please retry in a few seconds."
    return f"AI engine unavailable (state: {state})."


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
    "http://localhost:5174",
    "http://127.0.0.1:5174",
    "http://localhost:5175",
    "http://127.0.0.1:5175",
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
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Content-Type", "X-User-Role", "Authorization"],
    expose_headers=["Content-Disposition", "X-Request-ID"],
)


@app.middleware("http")
async def request_context_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    request.state.request_id = request_id
    t0 = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
    response.headers["X-Request-ID"] = request_id
    if not request.url.path.startswith("/assets/"):
        logger.info("%s %s -> %s (%.1f ms) [%s]", request.method, request.url.path, response.status_code, elapsed_ms, request_id[:8])
    return response


@app.exception_handler(HTTPException)
async def structured_http_exception_handler(request: Request, exc: HTTPException):
    request_id = getattr(request.state, "request_id", None)
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "detail": exc.detail,
            "error_code": f"http_{exc.status_code}",
            "status_code": exc.status_code,
            "request_id": request_id,
        },
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    request_id = getattr(request.state, "request_id", None)
    logger.warning("Request validation error on %s: %s", request.url.path, exc.errors())
    return JSONResponse(
        status_code=422,
        content={
            "detail": "Invalid request payload or missing required form fields.",
            "error_code": "validation_error",
            "status_code": 422,
            "errors": exc.errors(),
            "request_id": request_id,
        },
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    request_id = getattr(request.state, "request_id", None)
    logger.exception("Unhandled server error on %s [%s]", request.url.path, request_id)
    return JSONResponse(
        status_code=500,
        content={
            "detail": "Internal server error while processing the request.",
            "error_code": "internal_server_error",
            "status_code": 500,
            "request_id": request_id,
        },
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
# 6. Health & model status endpoints
# ==========================================

def _build_health_payload() -> dict:
    engine = get_engine_status()
    error = getattr(app.state, "models_error", None) or engine.get("error")
    ready = bool(getattr(app.state, "models_ready", False) and engine.get("ready", False))
    state = getattr(app.state, "models_state", engine.get("state", "not_loaded"))
    if ready:
        status = "healthy"
    elif error or state == "failed":
        status = "degraded"
    else:
        status = "warming_up"
    started_at = getattr(app.state, "started_at", None)
    return {
        "status": status,
        "backend_up": True,
        "models_ready": ready,
        "models_state": "ready" if ready else ("failed" if (error or state == "failed") else state),
        "models_loaded": engine["models_loaded"],
        "expected_models": engine["expected_models"],
        "backend": engine["runtime"] or "unavailable",
        "runtime": engine["runtime"],
        "models_error": error,
        "package_dir": str(PACKAGE_DIR),
        "load_count": engine["load_count"],
        "uptime_seconds": round(time.time() - started_at, 1) if started_at else 0.0,
        "prediction_policy_status": "ACTIVE" if ready else "UNAVAILABLE",
        "research_only": True,
        "clinical_diagnosis": False,
    }


@app.get("/health")
def root_health():
    """Liveness + AI readiness summary (always 200 while FastAPI is alive)."""
    return _build_health_payload()


@app.get("/model-status")
def model_status():
    """Detailed live AI model loading inventory and error diagnostics."""
    engine = get_engine_status()
    error = getattr(app.state, "models_error", None) or engine.get("error")
    ready = bool(getattr(app.state, "models_ready", False) and engine.get("ready", False))
    state = "ready" if ready else ("failed" if error else getattr(app.state, "models_state", engine.get("state", "not_loaded")))
    return {
        **engine,
        "ready": ready,
        "state": state,
        "error": error,
        "package_dir": str(PACKAGE_DIR),
        "svm": get_svm_status(),
        "rbc_detector": get_yolo_detector_status(),
        "research_only": True,
        "clinical_diagnosis": False,
    }


@app.get("/api/v1/health")
def health():
    payload = _build_health_payload()
    if payload["models_state"] == "failed":
        raise HTTPException(
            status_code=503,
            detail=f"AI engine unavailable: {payload['models_error']}",
        )
    return payload


# ==========================================
# 7. Model information endpoint
# ==========================================

@app.get("/api/v1/models")
def model_information():
    engine = get_engine_status()
    by_role = {m["role"]: m for m in engine["models"]}

    def _entry(role: str, name: str, purpose: str, default_input: list[int], extra: dict | None = None) -> dict:
        m = by_role.get(role) or {}
        item = {
            "name": name,
            "role": role,
            "purpose": purpose,
            "format": m.get("runtime") or engine.get("runtime") or "unloaded",
            "loaded": bool(m.get("loaded", False)),
            "artifact": m.get("artifact"),
            "sha256": m.get("sha256"),
            "input_shape": m.get("input_shape", [None, *default_input])[1:] if isinstance(m.get("input_shape"), list) and len(m.get("input_shape", [])) == 4 else default_input,
            "output_shape": m.get("output_shape"),
            "status": "loaded" if m.get("loaded") else ("failed" if engine.get("error") else "not loaded"),
        }
        if extra:
            item.update(extra)
        return item

    return {
        "state": engine["state"],
        "ready": engine["ready"],
        "runtime": engine["runtime"],
        "error": getattr(app.state, "models_error", None) or engine.get("error"),
        "models": [
            _entry("localizer", "RBC Localizer V2", "RBC candidate center localization", [240, 320, 3]),
            _entry("validator", "MobileNetV3-Small", "RBC Input Validation", [224, 224, 3]),
            _entry("classifier", "MobileNetV3-Large", "Morphology Classification", [224, 224, 3], {
                "class_mapping": {"0": "Circular", "1": "Elongated", "2": "Other"},
            }),
            _entry("whole_image_classifier", "MobileNetV2 whole-image classifier", "Image-level screening research output", [224, 224, 3], {
                "class_mapping": {"0": "Negative", "1": "Positive"},
                "positive_threshold": 0.15,
            }),
            get_svm_status(),
            get_yolo_detector_status(),
        ],
        "classifier_mapping_verified": engine["config_class_mapping_independently_verified"],
        "training_preprocessing_verified": engine["config_training_preprocessing_verified"],
        "quality_engine_v3_active": False,
        "clinical_validation": False,
        "expert_review_required": True,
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
    """Fast pre-inference guard against blank, pure noise, pitch-black, or green non-smear images."""
    with Image.open(image_path) as img:
        rgb = np.asarray(img.convert("RGB"), dtype=np.uint8)

    if rgb.size == 0 or float(rgb.std()) < 3.0:
        return NON_SMEAR_DETAIL

    gray = rgb.mean(axis=2)
    # Random noise has px_diff ~85; sharp downsampled blood smear screenshots can exceed 3.8 (up to ~15).
    px_diff = float(np.abs(np.diff(gray, axis=1)).mean())
    if px_diff > 25.0:
        return NON_SMEAR_DETAIL

    non_vignette = rgb[gray >= 25]
    if len(non_vignette) == 0:
        return NON_SMEAR_DETAIL

    # Accept dimmer microscope exposures (e.g. erythrocytesIDB2 mean ~110) while blocking pitch-black frames.
    mean_in_fov = float(non_vignette.mean())
    if mean_in_fov < 55.0:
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

    if detected < 8 or classified < 3 or above_70 < 4:
        return NON_SMEAR_DETAIL
    if detected >= 80 and (above_70 / detected) < 0.16:
        return NON_SMEAR_DETAIL
    if detected >= 40 and (above_70 / detected) < 0.12:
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

    if "image_dimensions" not in result:
        result["image_dimensions"] = {
            "width": image_info["width"],
            "height": image_info["height"],
        }

    if "detections" not in result:
        fallback_detections = build_detections_from_localizer_candidates(
            result.get("candidates") or [],
            image_info["width"],
            image_info["height"],
        )
        result["detections"] = fallback_detections
        result["detection_count"] = len(fallback_detections)
        result["detection_status"] = "provisional_localizer_fallback" if fallback_detections else "no_detections"
        result.setdefault(
            "detector_version",
            "RBC Localizer V2 (provisional crop boxes; YOLOv8n awaiting verified annotations)",
        )
        result.setdefault("detector_warnings", [])
        result.setdefault("detector_errors", [])
    else:
        result.setdefault("detection_count", len(result.get("detections") or []))
        result.setdefault(
            "detection_status",
            "provisional_localizer_fallback" if result.get("detections") else "no_detections",
        )
        result.setdefault(
            "detector_version",
            "RBC Localizer V2 (provisional crop boxes; YOLOv8n awaiting verified annotations)",
        )
        result.setdefault("detector_warnings", [])
        result.setdefault("detector_errors", [])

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
        except Exception as exc:
            logger.exception("Auto PDF generation failed for analysis %s", analysis_id)
            result["auto_generated_pdf_error"] = str(exc)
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
            detail=_model_unavailable_detail(),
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


@app.post("/api/v1/detect-rbc")
def detect_rbc(
    file: UploadFile = File(...),
    conf_threshold: float = Form(0.25),
    nms_iou: float = Form(0.45),
    allow_localizer_fallback: bool = Form(True),
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(authorization, {"lab", "admin"}, "rbc_object_detection", target_type="smear")

    yolo_status = get_yolo_detector_status()
    if allow_localizer_fallback and not yolo_status.get("loaded") and not _ensure_models_ready():
        file.file.close()
        raise HTTPException(
            status_code=503,
            detail=_model_unavailable_detail(),
        )

    try:
        data = file.file.read(MAX_UPLOAD_BYTES + 1)
    finally:
        file.file.close()

    image_info = validate_upload(data, filename=file.filename)
    det_id = str(uuid.uuid4())

    with tempfile.TemporaryDirectory() as folder:
        image_path = Path(folder) / ("smear" + image_info["extension"])
        image_path.write_bytes(data)

        with inference_lock:
            payload = detect_rbcs_standalone(
                image_path,
                conf_threshold=conf_threshold,
                nms_iou=nms_iou,
                allow_localizer_fallback=allow_localizer_fallback,
                analyzer_fn=lambda p: analyze_image(p, include_explainability=False),
            )

    payload.update({
        "detection_id": det_id,
        "image": image_info["image_name"],
        "image_sha256": image_info["image_sha256"],
        "expert_review_required": True,
        "yolo_detector_status": yolo_status,
    })

    log_audit(
        action="rbc_object_detection",
        result=payload.get("detection_status", "unknown"),
        user_id=actor["user_id"] if actor else None,
        user_role=actor["role"] if actor else None,
        target_type="smear",
        target_id=det_id,
        correlation_id=det_id,
        after_obj={
            "image": image_info["image_name"],
            "detection_count": payload.get("detection_count", 0),
            "model_version": payload.get("model_version"),
        },
    )
    return payload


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
            detail=_model_unavailable_detail(),
        )

    if not files:
        raise HTTPException(
            status_code=400,
            detail="No image files provided"
        )

    if len(files) > MAX_BATCH_FILES:
        for f in files:
            f.file.close()
        raise HTTPException(
            status_code=400,
            detail=f"Maximum {MAX_BATCH_FILES} images may be submitted in a single batch."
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
        except Exception as exc:
            logger.exception("Unexpected batch analysis error for %s", filename)
            errors.append({
                "image": filename,
                "status_code": 500,
                "detail": f"Unexpected inference error: {exc}",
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
    user = _require_auth(authorization, {"admin", "doctor", "lab", "asha", "phc", "collector"}, "auth_me")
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


# ==========================================
# 13. Phase 3 Sample Collector & Chain-of-Custody Workflow
# ==========================================

class WorkflowPatientRequest(BaseModel):
    patient_id: str
    full_name: str
    age: int | None = None
    gender: str | None = None
    village: str
    mandal: str | None = None
    district: str | None = None
    phc_id: str = "PHC-ARK-01"
    consent_status: str = "RECORDED"


class WorkflowAssignmentRequest(BaseModel):
    patient_id: str
    collector_user_id: str
    phc_id: str | None = None
    priority: str = "ROUTINE"
    notes: str | None = None


class VerifyAssignmentRequest(BaseModel):
    identity_method: str


class CreateSampleCollectionRequest(BaseModel):
    assignment_id: str
    collection_timestamp: str
    collection_location: str
    sample_type: str = "Peripheral Venous Blood (EDTA)"
    volume_ml: float | None = 2.0
    sample_condition: str = "GOOD"
    collector_notes: str | None = None
    identity_verification_method: str = "In-person demographic verification"
    requested_sample_id: str | None = None
    idempotency_key: str | None = None


class SampleTransferRequest(BaseModel):
    sample_id: str
    laboratory_id: str
    receiving_technician_user_id: str
    transferred_at: str
    handover_notes: str | None = None


class LabAcknowledgeRequest(BaseModel):
    notes: str | None = None


class LabDecisionRequest(BaseModel):
    decision: str
    reason: str | None = None


@app.get("/api/v1/workflow/references")
def workflow_references(authorization: str | None = Header(default=None)):
    _require_auth(
        authorization,
        {"asha", "phc", "collector", "lab", "doctor", "admin"},
        "workflow_references_view",
        target_type="workflow",
    )
    return list_reference_data()


@app.get("/api/v1/workflow/patients")
def workflow_list_patients(phc_id: str | None = None, authorization: str | None = Header(default=None)):
    _require_auth(authorization, {"asha", "phc", "admin"}, "workflow_patients_list", target_type="patient")
    return {"patients": list_workflow_patients(phc_id=phc_id)}


@app.post("/api/v1/workflow/patients")
def workflow_register_patient(body: WorkflowPatientRequest, authorization: str | None = Header(default=None)):
    actor = _require_auth(
        authorization,
        {"asha", "phc", "admin"},
        "workflow_patient_register",
        target_type="patient",
        target_id=body.patient_id,
    )
    try:
        patient = register_patient_record(
            patient_id=body.patient_id,
            full_name=body.full_name,
            age=body.age,
            gender=body.gender,
            village=body.village,
            mandal=body.mandal,
            district=body.district,
            phc_id=body.phc_id,
            consent_status=body.consent_status,
            actor=actor,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"patient": patient}


@app.post("/api/v1/workflow/patients/{patient_id}/consent")
def workflow_record_consent(patient_id: str, authorization: str | None = Header(default=None)):
    actor = _require_auth(
        authorization,
        {"asha", "phc", "admin"},
        "workflow_patient_consent",
        target_type="patient",
        target_id=patient_id,
    )
    try:
        patient = record_patient_consent(patient_id, actor=actor)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    return {"patient": patient}


@app.post("/api/v1/workflow/assignments")
def workflow_assign_collection(body: WorkflowAssignmentRequest, authorization: str | None = Header(default=None)):
    actor = _require_auth(
        authorization,
        {"asha", "phc", "admin"},
        "workflow_assignment_create",
        target_type="assignment",
        target_id=body.patient_id,
    )
    try:
        assignment = assign_collection_task(
            patient_id=body.patient_id,
            collector_user_id=body.collector_user_id,
            phc_id=body.phc_id,
            priority=body.priority,
            notes=body.notes,
            actor=actor,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    return {"assignment": assignment}


@app.get("/api/v1/collector/dashboard")
def collector_dashboard(authorization: str | None = Header(default=None)):
    actor = _require_auth(authorization, {"collector"}, "collector_dashboard_view", target_type="collector_dashboard")
    return get_collector_dashboard_summary(actor["user_id"])


@app.get("/api/v1/collector/assigned-patients")
def collector_assigned_patients(
    q: str | None = None,
    status: str | None = None,
    priority: str | None = None,
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(authorization, {"collector"}, "collector_assigned_patients_view", target_type="assignment")
    rows = list_collector_assigned_patients(actor["user_id"], q=q, status=status, priority=priority)
    return {"count": len(rows), "patients": rows}


@app.post("/api/v1/collector/assignments/{assignment_id}/verify")
def collector_verify_assignment(
    assignment_id: str,
    body: VerifyAssignmentRequest,
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(
        authorization,
        {"collector"},
        "collector_verify_assignment",
        target_type="assignment",
        target_id=assignment_id,
    )
    try:
        assignment = verify_collector_assignment(assignment_id, collector=actor, identity_method=body.identity_method)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PermissionError as exc:
        log_audit(
            action="collector_verify_assignment",
            result="denied",
            user_id=actor["user_id"],
            user_role=actor["role"],
            target_type="assignment",
            target_id=assignment_id,
            details=str(exc),
        )
        raise HTTPException(status_code=403, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    return {"assignment": assignment}


@app.post("/api/v1/collector/collections")
def collector_create_collection(
    body: CreateSampleCollectionRequest,
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(
        authorization,
        {"collector"},
        "collector_sample_create",
        target_type="assignment",
        target_id=body.assignment_id,
    )
    try:
        sample = create_sample_collection(
            assignment_id=body.assignment_id,
            collector=actor,
            collection_timestamp=body.collection_timestamp,
            collection_location=body.collection_location,
            sample_type=body.sample_type,
            volume_ml=body.volume_ml,
            sample_condition=body.sample_condition,
            collector_notes=body.collector_notes,
            identity_verification_method=body.identity_verification_method,
            requested_sample_id=body.requested_sample_id,
            idempotency_key=body.idempotency_key,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PermissionError as exc:
        log_audit(
            action="collector_sample_create",
            result="denied",
            user_id=actor["user_id"],
            user_role=actor["role"],
            target_type="assignment",
            target_id=body.assignment_id,
            details=str(exc),
        )
        raise HTTPException(status_code=403, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    return {"sample": sample}


@app.get("/api/v1/collector/samples/{sample_id}")
def collector_sample_detail(sample_id: str, authorization: str | None = Header(default=None)):
    actor = _require_auth(
        authorization,
        {"collector"},
        "collector_sample_detail",
        target_type="sample",
        target_id=sample_id,
    )
    try:
        detail = get_collector_sample_detail(sample_id, collector_user_id=actor["user_id"])
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PermissionError as exc:
        log_audit(
            action="collector_sample_detail",
            result="denied",
            user_id=actor["user_id"],
            user_role=actor["role"],
            target_type="sample",
            target_id=sample_id,
            details=str(exc),
        )
        raise HTTPException(status_code=403, detail=str(exc))
    return detail


@app.post("/api/v1/collector/transfers")
def collector_transfer_sample(body: SampleTransferRequest, authorization: str | None = Header(default=None)):
    actor = _require_auth(
        authorization,
        {"collector"},
        "collector_sample_transfer",
        target_type="sample",
        target_id=body.sample_id,
    )
    try:
        transfer = transfer_collector_sample(
            sample_id=body.sample_id,
            collector=actor,
            laboratory_id=body.laboratory_id,
            receiving_technician_user_id=body.receiving_technician_user_id,
            transferred_at=body.transferred_at,
            handover_notes=body.handover_notes,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PermissionError as exc:
        log_audit(
            action="collector_sample_transfer",
            result="denied",
            user_id=actor["user_id"],
            user_role=actor["role"],
            target_type="sample",
            target_id=body.sample_id,
            details=str(exc),
        )
        raise HTTPException(status_code=403, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    return {"transfer": transfer}


@app.get("/api/v1/collector/history")
def collector_history(
    q: str | None = None,
    status: str | None = None,
    village: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    page: int = 1,
    page_size: int = 10,
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(authorization, {"collector"}, "collector_history_view", target_type="sample")
    return list_collector_history(
        actor["user_id"],
        q=q,
        status=status,
        village=village,
        date_from=date_from,
        date_to=date_to,
        page=page,
        page_size=page_size,
    )


@app.get("/api/v1/collector/notifications")
def collector_notifications(authorization: str | None = Header(default=None)):
    actor = _require_auth(authorization, {"collector"}, "collector_notifications_view", target_type="notification")
    items = list_collector_notifications(actor["user_id"])
    return {"notifications": items, "unread_count": sum(1 for item in items if not item["is_read"])}


@app.post("/api/v1/collector/notifications/{notification_id}/read")
def collector_read_notification(notification_id: str, authorization: str | None = Header(default=None)):
    actor = _require_auth(
        authorization,
        {"collector"},
        "collector_notification_read",
        target_type="notification",
        target_id=notification_id,
    )
    try:
        item = mark_collector_notification_read(notification_id, collector_user_id=actor["user_id"])
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    return {"notification": item}


@app.get("/api/v1/collector/profile")
def collector_profile(authorization: str | None = Header(default=None)):
    actor = _require_auth(authorization, {"collector"}, "collector_profile_view", target_type="user")
    return {"profile": get_collector_profile(actor)}


@app.get("/api/v1/lab/incoming-samples")
def lab_incoming_samples(authorization: str | None = Header(default=None)):
    actor = _require_auth(authorization, {"lab"}, "lab_incoming_samples_view", target_type="sample")
    return {"samples": list_lab_incoming_samples(actor["user_id"])}


@app.post("/api/v1/lab/samples/{sample_id}/acknowledge-receipt")
def lab_acknowledge_receipt(
    sample_id: str,
    body: LabAcknowledgeRequest,
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(
        authorization,
        {"lab"},
        "lab_acknowledge_receipt",
        target_type="sample",
        target_id=sample_id,
    )
    try:
        return acknowledge_lab_sample_receipt(sample_id, actor=actor, notes=body.notes)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@app.post("/api/v1/lab/samples/{sample_id}/decision")
def lab_sample_decision(
    sample_id: str,
    body: LabDecisionRequest,
    authorization: str | None = Header(default=None),
):
    actor = _require_auth(
        authorization,
        {"lab"},
        "lab_sample_decision",
        target_type="sample",
        target_id=sample_id,
    )
    try:
        return record_lab_sample_decision(sample_id, decision=body.decision, reason=body.reason, actor=actor)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400 if "reason" in str(exc).lower() or "decision" in str(exc).lower() else 409, detail=str(exc))


@app.post("/api/v1/lab/samples/{sample_id}/start-processing")
def lab_start_processing(sample_id: str, authorization: str | None = Header(default=None)):
    actor = _require_auth(
        authorization,
        {"lab"},
        "lab_start_processing",
        target_type="sample",
        target_id=sample_id,
    )
    try:
        return start_lab_sample_processing(sample_id, actor=actor)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


if SERVE_STATIC_UI and (STATIC_DIST_DIR / "index.html").is_file():
    app.mount("/", StaticFiles(directory=str(STATIC_DIST_DIR), html=True), name="frontend-ui")

