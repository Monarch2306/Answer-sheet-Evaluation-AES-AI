@echo off
setlocal
title AES-QA Local Launcher
cd /d "%~dp0"

echo ======================================================================
echo      Starting AES-QA Smart Answer Evaluation System (Local Mode)
echo ======================================================================

:: 1. AI Service
echo [1/3] Launching Python AI ^& Computer Vision Service on port 8001...
if not exist "ai-service\.venv\Scripts\python.exe" (
    echo Setting up Python virtual environment in ai-service\.venv...
    python -m venv ai-service\.venv
    call ai-service\.venv\Scripts\activate.bat
    pip install -r ai-service\requirements.txt
)
start "AES AI Service (Port 8001)" cmd /k "cd /d "%~dp0ai-service" && .venv\Scripts\python -m uvicorn app.main:app --host 0.0.0.0 --port 8001"

:: 2. Java Spring Boot Backend
echo [2/3] Launching Spring Boot Backend on port 8080 (H2 database)...
start "AES Backend (Port 8080)" cmd /k "cd /d "%~dp0backend" && mvn spring-boot:run"

:: 3. React Frontend
echo [3/3] Launching React Frontend on port 5173...
if not exist "frontend\node_modules" (
    echo Setting up Frontend dependencies...
    start "AES Frontend Install" /wait cmd /c "cd /d "%~dp0frontend" && call npm.cmd ci"
)
start "AES Frontend (Port 5173)" cmd /k "cd /d "%~dp0frontend" && call npm.cmd run dev"

echo.
echo All 3 microservices have been launched in separate console windows:
echo   - AI Service:   http://localhost:8001
echo   - Backend API:  http://localhost:8080
echo   - Frontend:     http://localhost:5173
echo.
echo Opening browser in 6 seconds...
ping 127.0.0.1 -n 7 > nul
start http://localhost:5173
