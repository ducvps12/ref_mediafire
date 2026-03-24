@echo off
title Buff Ref Pro - Admin Panel
color 0A
echo =============================================
echo    Buff Ref Pro — Admin Panel
echo    Starting server...
echo =============================================
echo.

cd /d "%~dp0"

:: Check if node is available
where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js not found! Please install Node.js first.
    pause
    exit /b 1
)

:: Install dependencies if needed
if not exist "node_modules" (
    echo [INFO] Installing dependencies...
    npm install
    echo.
)

:: Kill existing process on port 3000
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :3000 ^| findstr LISTENING') do (
    echo [INFO] Killing existing process on port 3000 (PID: %%a)
    taskkill /f /pid %%a >nul 2>&1
)

echo [OK] Starting server on http://localhost:3000
echo [OK] Press Ctrl+C to stop
echo.

:: Start server
node server.js

pause
