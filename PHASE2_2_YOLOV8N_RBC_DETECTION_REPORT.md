# PHASE 2.2 — YOLOv8n Individual RBC Object Detection Report

> **Medical Safety Notice:** All machine learning outputs described in this report are **experimental research-screening aids only** and are **not** a clinical diagnostic system. Single-class `RBC` localization does not diagnose sickle cell disease, and provisional morphology classifications require qualified medical review and confirmatory testing (e.g., HPLC or haemoglobin electrophoresis).

---

## 1. Existing Repository & Environment Audit Summary

### 1.1 Existing Models Preserved
All existing runtime models and API contracts were audited and preserved without overwriting weights or breaking legacy schemas:
- **RBC Localizer V2** (`rbc_localizer_v2`): TFLite candidate center localizer (`240 × 320 × 3` input, `320 × 240` peak heatmap output; config records `validation_recall: 90.93`, `matched_centers: 2907`, `clinical_validation: false`).
- **MobileNetV3-Small Validator** (`rbc_input_validator`): Individual crop RBC validator (`224 × 224 × 3`).
- **MobileNetV3-Large Morphology Classifier** (`rbc_morphology_classifier`): Experimental 3-class crop classifier (`0: Circular`, `1: Elongated`, `2: Other`).
- **Whole-Image CNN Classifier** (`whole_image_classifier`): Binary smear research classifier (`Negative` / `Positive`).

### 1.2 ML Runtime Package Status
Audited installed Python environments (`backend/.venv`, `ml/.venv`, and system Python 3.13):
- Installed: `cv2 5.1.0`, `scipy 1.16.3`, `PyYAML 6.0.5`, `lxml 6.2.1`, `tensorflow-cpu` (LiteRT/TFLite runtime in backend).
- **Not installed:** `ultralytics`, `torch`, `torchvision`, `pycocotools`.

---

## 2. Dataset & Annotation Validation (`ml/phase2_2_yolov8n/audit_rbc_dataset.py`)

Machine-verifiable audit results saved to `ml/phase2_2_yolov8n/audit_summary.json`:

| Dataset Subset | Images / Folders | Dimensions | Annotation Format Present | Findings & Blockers |
|---|---|---|---|---|
| `archive (1)` | 569 JPEG (567 unique SHA-256, 2 internal duplicates) | Top: `1000x1000` (26), `1000x1004` (18), varied ~1000 px | **None (0 files)** — `Negatives` (147), `Positives` (422) folder labels only | Image-level classification labels only; no bounding boxes or masks. |
| `archive (2)` | 569 JPEG (567 unique SHA-256, 2 internal duplicates) | Same distribution | **None (0 files)** — `Negatives` (147), `Positives` (422) folder labels only | `567` exact SHA-256 overlap (`100%` duplicate) with `archive (1)`. |
| `erythrocytesIDB1` | 196 full smears (`sources/`), 626 cell crops (`202` circular, `211` elongated, `213` other) | Full smears: `3264x2448`; crops: `80x80` (625 JPEG), `567x567` (1 PNG) | **None (0 files)** — crop folder labels only | Crops lack source coordinate box metadata on the full smears. |
| `erythrocytesIDB2` | 50 sample directories | `source.jpg`: `3136x2352`; masks: `784x588` | Semantic foreground masks (`mask.jpg`, `mask-circular.jpg`, `mask-elongated.jpg`, `mask-other.jpg`); **0 YOLO/COCO/VOC files** | `2` incomplete folders (`24erythrocytesIDB2` missing `mask-circular/elongated/other.jpg`; `37erythrocytesIDB2` missing `mask-circular.jpg`). Connected components (`>= 80 px`): `1,899`, tiny noise (`< 80 px`): `38`, median area `23,248.0 px^2`, **26 suspected merged touching-cell blobs** (`> 1.75x` median). Peripheral border RBCs visible in `source.jpg` are omitted from `mask.jpg`. |
| `erythrocytesIDB3` | 30 sample directories | `267x200` (29 valid) | Semantic foreground masks; **0 YOLO/COCO/VOC files** | `2` incomplete folders (`08erythrocytesIDB3` missing `mask.jpg`; `11erythrocytesIDB3` missing `source.jpg`). `397` components (`>= 80 px`), median area `624.0 px^2`, **17 suspected merged blobs**, `9` edge-touching components. |

### Duplicate & Leakage Checks
- `archive (1)` vs `archive (2)` exact SHA-256 overlap: `567`
- `erythrocytesIDB1` vs `erythrocytesIDB2` near-duplicates (`dHash <= 4`): `0`
- `erythrocytesIDB2` internal near-duplicates (`dHash <= 4`): `0`
- `erythrocytesIDB2` vs `erythrocytesIDB3` near-duplicates (`dHash <= 4`): `0`

### Training Gate Decision
Per strict Phase 2.2 integrity rules, **YOLOv8n training was intentionally halted** (`training_action: "STOPPED_PENDING_VERIFIED_BOUNDING_BOX_ANNOTATIONS"`) because:
1. Zero native object-detection files (`.txt` YOLO, `.json` COCO, `.xml` Pascal VOC) exist in `dataset/`.
2. Mask-derived boxes from `erythrocytesIDB2`/`IDB3` contain fused touching cells (`43` total suspected merged blobs across both subsets) and omit border RBCs that would teach false negatives during YOLO box regression.
3. `ultralytics` and `torch` are not installed in the workspace Python environments.

---

## 3. Dataset Annotation Preparation Plan & YOLOv8n Configuration

Prepared reproducible tooling under `ml/phase2_2_yolov8n/`:
- `audit_rbc_dataset.py`: Full recursive audit checking SHA-256/dHash duplicates, completeness, image formats, connected-component merge diagnostics, and annotation presence.
- `prepare_annotations.py`: Generates **human-review-only draft** YOLO labels (`0 xc yc w h`) from complete `erythrocytesIDB2`/`IDB3` folders into `ml/phase2_2_yolov8n/prepared_draft/`:
  - Deterministic field-grouped splits (`train: 54`, `val: 12`, `test: 12`, `skipped: 2` incomplete IDB3 folders).
  - Total draft boxes exported for CVAT/Label Studio correction: `2,296` single-class `RBC` boxes, with `38` merged blobs explicitly flagged (`SUSPECTED_MERGED_CELLS_REQUIRES_SPLIT`).
  - Manifest sets `"human_verified": false` and `"review_status": "DRAFT_REQUIRES_HUMAN_ANNOTATION_REVIEW"`.
- `data.yaml`: Single-class schema (`nc: 1`, `names: {0: RBC}`).
- `train_yolov8n.py`: YOLOv8n trainer (`imgsz=640`, `batch=16`, `epochs=80`, `iou=0.45`, `conf=0.25`, `single_cls=True`, `seed=42`) guarded by `validate_training_readiness(...)`, which aborts unless both `ultralytics`/`torch` AND a `verified_manifest.json` with `human_verified == True` exist.

### Model Evaluation Results
- **Training & Test Evaluation Status:** `NOT_RUN` (blocked by missing verified bounding-box annotations and missing `ultralytics`/`torch`).
- **Reported Precision / Recall / F1 / mAP50 / mAP50-95 / IoU:** None fabricated or reported until human-reviewed annotations are used for training.

---

## 4. Backend FastAPI Integration

### 4.1 Modules & Endpoints Updated
- Created `backend/rbc_detector_service.py`: Pluggable single-class `RBC` detector adapter supporting:
  - Genuine Ultralytics YOLOv8n inference (`MANYAM_YOLOV8N_MODEL_PATH` or `backend/models/yolov8n_rbc.pt`) when weights and runtime are present.
  - Honest `awaiting_verified_annotations` status reporting via `get_yolo_detector_status()`.
  - Measured `RBC Localizer V2` provisional bounding-box builder (`build_detections_from_localizer_candidates`) mapping `[ox, oy, Crop Size]` to clamped `[x1, y1, x2, y2]` and `[x, y, width, height]` pixel coordinates, with pairwise IoU overlap flags (`annotate_overlap_metadata`) and image blur/resolution/contrast warnings (`assess_image_quality_warnings`).
- Updated `backend/manyam_engine.py`: Adds `"bbox"`, `"bbox_xyxy"`, and `"bbox_xywh"` onto candidate records and emits additive top-level fields (`image_dimensions`, `detection_status`, `detections`, `detection_count`, `detector_version`, `detector_warnings`, `detector_errors`) on `analyze_image(...)`.
- Updated `backend/main.py`:
  - `GET /api/v1/models` and `GET /model-status` expose `rbc_object_detector` status (`loaded: false`, `classes: ["RBC"]`, `status: "awaiting_verified_annotations"`).
  - `POST /api/v1/analyze-smear` preserves all existing fields while adding verified `image_dimensions`, `detection_status`, `detections`, `detection_count`, `detector_version`, `detector_warnings`, and `detector_errors`.
  - Added `POST /api/v1/detect-rbc` (requires `lab` or `admin` auth; accepts `file`, optional `conf_threshold`, `nms_iou`, and `allow_localizer_fallback`).

### 4.2 `POST /api/v1/detect-rbc` Example Response Schema
```json
{
  "detection_id": "uuid",
  "image": "38.jpg",
  "image_sha256": "...",
  "image_dimensions": { "width": 640, "height": 480 },
  "detection_status": "provisional_localizer_fallback",
  "detection_count": 107,
  "model_version": "RBC Localizer V2 (provisional boxes; YOLOv8n awaiting verified annotations)",
  "processing_time_ms": "<float>",
  "warnings": ["..."],
  "errors": [],
  "detections": [
    {
      "cell_id": 1,
      "class_label": "RBC",
      "bbox": [48, 380, 96, 428],
      "bbox_xyxy": [48, 380, 96, 428],
      "bbox_xywh": [48, 380, 48, 48],
      "confidence": 0.642,
      "confidence_percent": 64.2,
      "center": [72, 404],
      "partially_visible": false,
      "overlapping_cell": false,
      "overlaps": [],
      "source": "rbc_localizer_v2_provisional"
    }
  ],
  "research_only": true,
  "clinical_diagnosis": false,
  "expert_review_required": true
}
```
> Note: Every box carries `"class_label": "RBC"`. Morphology predictions remain separated inside `provisional_morphology` / `analyze-smear` morphology summaries.

---

## 5. Frontend Integration (`src/LabWorkspace.jsx` & `src/lab-workspace.css`)

Upgraded `CandidateResultImage` inside the Laboratory Technician `Analysis` findings view:
- **Aligned Original Image + SVG Overlay:** Renders the original smear image inside an aspect-ratio locked container (`aspectRatio: "${imgW} / ${imgH}"`) paired with `<svg viewBox="0 0 ${imgW} ${imgH}" preserveAspectRatio="none">` so pixel boxes map 1:1 across desktop and mobile viewports.
- **Interactive Controls:**
  - `Show boxes` / `Hide boxes` toggle (`data-testid="toggle-bboxes-btn"`).
  - Zoom (`100%`–`300%`), pointer drag-to-pan when zoomed, and `Reset` view control.
  - Interactive bounding-box selection displaying `#cell_id · RBC`, confidence `%`, pixel `[x1, y1, x2, y2]` box coordinates, overlap badge if intersecting (`Overlapping RBC`), and separated experimental morphology note.
- **Safe Empty & Failure States:** Displays `Detected RBCs`, `detection_status`, warnings, and errors cleanly. Renders **0 bounding boxes** on empty detections (`no_detections`), model unavailability (`model_unavailable`), or HTTP errors (`503` / network unreachable).

---

## 6. Verification & Test Results

### 6.1 Backend Unit & API Suite (`backend/test_rbc_detection.py`, `test_prediction_integrity.py`, `test_smear_rejection.py`)
Executed after final backend edits: **`Ran 23 tests in 15.194s — OK` (0 failures, 0 skipped)**:
- `test_training_gate_stops_without_verified_annotations`: Passed — confirms YOLOv8n training aborts safely without human-verified boxes.
- `test_models_endpoint_reports_honest_yolov8n_status`: Passed — confirms `/api/v1/models` reports `classes: ["RBC"]`, `loaded: false`, `status: "awaiting_verified_annotations"`.
- `test_single_rbc_image_detection`: Passed — isolates 1 real RBC on `38.jpg` smear background (`640x480`), returns `detection_count == 1`, `class_label == "RBC"`, valid `[x1, y1, x2, y2]`, confidence in `[0, 1]`.
- `test_multiple_rbc_smear_and_analyze_contract`: Passed — runs live inference on `backend/research_test_images/38.jpg`, verifying `> 10` unique sequential cell IDs, all `RBC` class, valid timing, `errors == []`, and full backward compatibility on `/api/v1/analyze-smear`.
- `test_no_rbc_blank_field_returns_zero_boxes`: Passed — returns `detection_status == "no_detections"`, `detection_count == 0`, `detections == []`.
- `test_low_quality_image_emits_warnings_without_fabricating_boxes`: Passed — blurry `200x150` field emits sharpness/resolution warnings and `detection_count == 0`.
- `test_overlapping_cells_metadata_and_iou`: Passed — verifies exact IoU (`1225 / 3775`) and `overlapping_cell == True` flagging.
- `test_invalid_image_upload_returns_client_error`: Passed — rejects corrupt bytes (`415`) and empty upload (`400`).
- `test_strict_yolov8n_only_mode_reports_unavailable_cleanly`: Passed — returns `model_unavailable` with `detections == []` and explicit error.
- Existing regressions (`test_prediction_integrity`: 6 tests; `test_smear_rejection`: 8 tests): All 14 passed.

### 6.2 Frontend Build & Playwright Suite (`tests/lab-bbox-viewer.spec.js`, `auth.spec.js`, `awareness.spec.js`)
Rebuilt production static bundle (`npx.cmd vite build --outDir backend/static --emptyOutDir`), restarted live unified server on `http://127.0.0.1:8000`, and executed Playwright (`1 worker`, headless Chrome): **`10 passed (14.8s)` (0 failures, 0 skipped)**:
- `tests/lab-bbox-viewer.spec.js` (`3/3` passed):
  - Live backend login & `38.jpg` smear inference rendering aligned SVG bounding boxes (`> 10` boxes), Cell ID & confidence inspection, Show/Hide toggle, Zoom `150%`, and Reset `100%`.
  - Mathematical SVG box-to-image coordinate alignment verified within `< 2.5px` tolerance at both `1280x800` desktop and `390x844` mobile viewports.
  - Empty detection (`no_detections`), detector error (`failed`), and backend `503` unavailable responses verified with `0` rendered `.rbc-bbox-rect` elements.
- `tests/auth.spec.js` (`5/5` passed) and `tests/awareness.spec.js` (`2/2` passed).

---

## 7. Known Limitations & Next Steps
1. **Current Detector Provenance:** While the YOLOv8n adapter, API contract, and SVG viewer are production-wired, live runtime detections currently execute via `RBC Localizer V2` provisional center-crop boxes because no human-verified YOLO/COCO/VOC box labels exist in the repository yet.
2. **Provisional Box Geometry:** Localizer V2 estimates square crops around detected cell centers rather than tight oriented bounds around elongated cells.
3. **Recommended Next Steps:**
   1. Run `python ml/phase2_2_yolov8n/prepare_annotations.py --copy-images` to stage `prepared_draft/images` + `labels_draft` (`2,296` boxes across `78` complete IDB2/IDB3 fields).
   2. Open the draft dataset in CVAT / Label Studio / Roboflow to split the `38` merged multi-cell blobs and annotate omitted peripheral RBCs, saving verified labels and setting `"human_verified": true` in `prepared_verified/verified_manifest.json`.
   3. Install `ultralytics` and `torch` in `ml/.venv` and run `python ml/phase2_2_yolov8n/train_yolov8n.py` to train single-class `RBC` YOLOv8n and compute genuine held-out test metrics (`Precision`, `Recall`, `F1`, `mAP50`, `mAP50-95`, `IoU`).
   4. Deploy resulting `best.pt` to `backend/models/yolov8n_rbc.pt` (automatically picked up by `rbc_detector_service.py`).
