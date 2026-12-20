# Windows Local Deployment Guide

## 1. Start Backend (PowerShell)
```powershell
cd Manyam-sickle-care-AI-main\backend
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

## 2. Start Frontend (PowerShell)
```powershell
cd Manyam-sickle-care-AI-main
npm.cmd run dev -- --port 5173 --host 127.0.0.1
```

Or double-click `start_all.bat` in `Manyam-sickle-care-AI-main\`.

## 3. Verify Health & Access
- Backend Health: `http://127.0.0.1:8000/api/v1/health`
- Swagger API Docs: `http://127.0.0.1:8000/docs`
- Frontend App: `http://127.0.0.1:5173/`
