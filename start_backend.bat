@echo off
cd /d "%~dp0backend"
if not exist ".venv\Scripts\python.exe" (
  echo Virtual environment not found at backend\.venv\Scripts\python.exe
  pause
  exit /b 1
)
set "MANYAM_PACKAGE_DIR=%~dp0backend\ai_package"
set "TF_CPP_MIN_LOG_LEVEL=2"
set "TF_ENABLE_ONEDNN_OPTS=0"
set "CUDA_VISIBLE_DEVICES=-1"
echo Starting Manyam Sickle Care AI FastAPI backend on http://127.0.0.1:8000 ...
echo Using model package: %MANYAM_PACKAGE_DIR%
".venv\Scripts\python.exe" -m uvicorn main:app --host 127.0.0.1 --port 8000
