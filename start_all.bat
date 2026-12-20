@echo off
cd /d "%~dp0"
start "Manyam Backend (8000)" cmd /k "%~dp0start_backend.bat"
start "Manyam Frontend (5173)" cmd /k "%~dp0start_frontend.bat"
echo Both servers launched in separate windows:
echo   Frontend: http://127.0.0.1:5173/
echo   Backend:  http://127.0.0.1:8000/docs
