
# Manyam Sickle Care AI Backend

Version: 1.0.0
Development status: Research prototype
Source Python version: 3.13.18

## Included

- FastAPI backend
- Standalone Python inference engine
- Three trained Keras models
- Model configurations
- Research validation results
- Approved research test images

## Windows PowerShell setup

python -m venv .venv

.\.venv\Scripts\python.exe -m pip install -r requirements.txt

$env:MANYAM_PACKAGE_DIR = (Resolve-Path ".\ai_package").Path

.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000

## Local API

http://127.0.0.1:8000

http://127.0.0.1:8000/docs

http://127.0.0.1:8000/api/v1/health

## Approved research images

The inference API accepts images only when their exact file bytes are listed in `research_allowlist.json`. To add de-identified, approved research test images, place JPEG or PNG files in `research_test_images` and run:

```powershell
.\.venv\Scripts\python.exe .\refresh_research_allowlist.py
```

This rebuilds the allowlist from that folder. Do not put patient images or identifiable data there. Training images are not automatically approved for inference; use only approved research test images.

## Pending integration

- Existing frontend
- Supabase database
- Authentication
- Role-based permissions
- End-to-end testing

## Safety

Research use only.
Clinical diagnosis is disabled.
Only approved research images are accepted.
Expert verification is required.

Do not upload real patient data.
Do not publish research images without checking dataset permissions.

The exported dependency versions were recorded in
Colab and require compatibility testing on Windows.
