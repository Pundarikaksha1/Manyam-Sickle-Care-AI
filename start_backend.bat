@echo off
cd /d "%~dp0backend"
if not exist ".venv\Scripts\python.exe" (
  echo Virtual environment not found at backend\.venv\Scripts\python.exe
  pause
  exit /b 1
)
echo Starting Manyam Sickle Care AI FastAPI backend on http://127.0.0.1:8000 ...
".venv\Scripts\python.exe" -m uvicorn main:app --host 127.0.0.1 --port 8000
