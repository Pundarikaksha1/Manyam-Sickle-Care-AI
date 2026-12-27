# Phase 1 backend and AI audit

Status: source audit and limited safety/readiness repairs committed to `phase1/backend-ai-audit-repair`.
Runtime verification: NOT RUN in this environment. Do not treat this document as proof that the backend starts or predictions are correct.

## Confirmed repository findings

- The package manifest records structural smoke tests, but `clinical_validation`, `clinical_deployment_ready`, and `backend_integration_completed` are false.
- `configs/class_mapping.json` maps morphology classes to Circular, Elongated, and Other. It explicitly says class mapping and original preprocessing are not independently verified.
- The morphology validation summary reports 88 images, 9,722 detected candidates, 667 classified candidates (6.86% coverage), 9,055 unclassified candidates, and zero Elongated predictions. It also says expert verification and clinical validation are absent.
- The localization summary reports 88 images, 3,418 annotated centres, 10,085 detected centres, 3,117 matched centres, 301 missed annotations, and 6,968 unmatched detections. This is centre-localization evidence, not bounding-box validation.
- The engine also loads a separate MobileNetV2 whole-image classifier from `backend/models`; it is not part of the three-model AI package manifest.
- The engine's localizer configuration previously contained a Colab-only absolute path. The runtime actually resolves the packaged model from the configured package directory.
- Backend setup documentation says authentication, Supabase integration, and end-to-end testing remain pending. The report database currently uses SQLite.

## Changes in this branch

1. Added startup model-contract checks for the required localizer, validator, and morphology classifier input/output shapes for both TFLite and Keras loading paths.
2. Corrected engine response metadata so it no longer claims classifier mapping or preprocessing are verified when the package says they are not.
3. Gated the engine's combined output to `INCONCLUSIVE` while retaining a separately named provisional research prediction. Unvalidated morphology outputs are no longer returned as clinical normal/sickle/total RBC counts.
4. Changed the health endpoint to enumerate required model components, missing roles, package manifest presence, and degraded readiness.
5. Preserved the existing plain-text `detail` shape for health failures for frontend compatibility.
6. Removed the stale Colab-only localizer path from the engine's default configuration.

## Known remaining issues

- Model weights and package hashes have not been checked by executing the model loader in the target Windows/Colab environments.
- The whole-image model's reported test metrics are from a small dataset and a low threshold; they are not independent clinical validation. The stored calibration summary reports test accuracy 91.76%, sensitivity/recall 93.75%, specificity 85.71%, with 4 false negatives and 3 false positives in 85 test images. A 20-image stress test reports recall 70% for the original and several transformed conditions.
- Cell localization is centre/heatmap based. It does not provide validated individual-cell bounding boxes.
- The current class labels are morphology labels, not a validated sickle-cell disease classifier.
- No Supabase migration, production authentication audit, or full workflow integration is included in this branch.
- Dependency compatibility (especially the pinned TensorFlow/Keras/NumPy/OpenCV versions) must be tested on Windows and the target deployment runtime.
- The frontend must be checked against the new always-inconclusive research result before merge; this branch deliberately avoids making a medical claim.

## Required verification before merge

1. Create a clean Windows virtual environment and install `backend/requirements.txt`.
2. Run a Python syntax/import check for all backend modules.
3. Start Uvicorn and confirm health progresses from warming_up to healthy; simulate missing/corrupt model artifacts and confirm a clear degraded/503 response.
4. Verify all loaded model input/output tensor shapes and hashes for both Keras and TFLite paths.
5. Run approved, de-identified research fixtures only; test corrupt images, empty images, oversized images, non-smear images, and valid smear images.
6. Confirm the API returns `INCONCLUSIVE` for model-derived screening status and does not publish normal/sickle counts as validated clinical values.
7. Run frontend tests and review result rendering for the inconclusive research state.
8. Obtain expert-reviewed annotations and an independent held-out evaluation before proposing any clinical positive/negative classification.

Research use only. No clinical diagnosis, treatment, or patient-care decision should rely on these outputs.
