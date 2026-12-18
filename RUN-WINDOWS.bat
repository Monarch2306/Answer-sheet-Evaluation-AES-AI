@echo off
setlocal
cd /d "%~dp0"

echo Checking Docker daemon status...
docker info >nul 2>nul
if %errorlevel%==0 (
  echo Starting AI Smart Answer Evaluation System with Docker...
  if not exist .env copy .env.example .env >nul
  docker compose up --build
  exit /b %errorlevel%
)

echo.
echo Docker engine is not currently running or reachable.
echo Automatically switching to Local Native Mode (Python + Java + React)...
echo.
call "%~dp0RUN-LOCAL.bat"

