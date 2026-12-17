
import io
import os
import json
import pandas as pd

from pathlib import Path
from PIL import Image
from fastapi.testclient import TestClient
from main import app

images = json.loads(os.environ["MANYAM_TEST_IMAGES"])
reference_dir = Path(os.environ["MANYAM_REFERENCE_DIR"])
records = []

with TestClient(app) as client:

    assert client.get("/").status_code == 200
    print("Root Endpoint: PASSED")

    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["models_loaded"] == 3
    print("Health Endpoint: PASSED")
    print("Three AI Models Loaded: PASSED")

    response = client.get("/api/v1/models")
    assert response.status_code == 200
    assert len(response.json()["models"]) == 3
    print("Model Information: PASSED")

    assert client.get("/docs").status_code == 200
    print("Swagger Documentation: PASSED")

    for image_path in images:

        path = Path(image_path)

        with open(path, "rb") as f:
            response = client.post(
                "/api/v1/analyze-smear",
                files={"file": (path.name, f, "image/jpeg")}
            )

        assert response.status_code == 200, response.text

        result = response.json()

        assert result["clinical_diagnosis"] is False
        assert result["expert_review_required"] is True

        assert result["detected_candidates"] == (
            result["classified_candidates"] +
            result["unclassified_candidates"]
        )

        assert result["detected_candidates"] == len(
            result["candidates"]
        )

        with open(
            reference_dir / f"{path.stem}_analysis.json"
        ) as f:
            reference = json.load(f)

        pd.testing.assert_frame_equal(
            pd.DataFrame(reference["candidates"]),
            pd.DataFrame(result["candidates"]),
            check_dtype=False,
            check_exact=False,
            rtol=0.0001,
            atol=0.0001
        )

        records.append({
            "image": path.name,
            "detected_candidates": result["detected_candidates"],
            "prediction_parity": True
        })

        with open(
            Path(__file__).parent / f"{path.stem}_api_result.json",
            "w"
        ) as f:
            json.dump(result, f, indent=4, allow_nan=False)

        print("Image:", path.name)
        print("Detected Candidates:", result["detected_candidates"])
        print("Prediction Parity: PASSED")

    def upload(name, data):
        return client.post(
            "/api/v1/analyze-smear",
            files={"file": (name, data, "image/jpeg")}
        )

    assert upload("invalid.jpg", b"invalid").status_code == 415
    print("Invalid Image Rejection: PASSED")

    assert upload("empty.jpg", b"").status_code == 400
    print("Empty Image Rejection: PASSED")

    buffer = io.BytesIO()
    Image.new("RGB", (32, 32), "white").save(
        buffer, format="PNG"
    )

    assert upload(
        "unapproved.png", buffer.getvalue()
    ).status_code == 403
    print("Unapproved Image Rejection: PASSED")

    assert client.post(
        "/api/v1/analyze-smear"
    ).status_code == 422
    print("Missing File Validation: PASSED")

    assert upload(
        "large.jpg", b"x" * (10 * 1024 * 1024 + 1)
    ).status_code == 413
    print("Oversized File Rejection: PASSED")

with open(
    Path(__file__).parent / "api_test_summary.json",
    "w"
) as f:
    json.dump({
        "api_tests_passed": True,
        "images_tested": len(records),
        "prediction_parity": True,
        "results": records,
        "clinical_validation": False,
        "clinical_diagnosis": False
    }, f, indent=4)

print("ALL BACKEND API TESTS PASSED!")
