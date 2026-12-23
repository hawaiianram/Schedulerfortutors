@echo off
title Build Yearly Scheduler Desktop App
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo Node.js is not installed.
    echo Please install Node.js LTS from https://nodejs.org and run this script again.
    pause
    exit /b 1
)

echo [1/2] Installing dependencies...
call npm install
if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    exit /b 1
)

echo [2/2] Building Windows installer and portable app...
call npm run electron:build:win
if errorlevel 1 (
    echo Build failed. See the error messages above.
    pause
    exit /b 1
)

echo.
echo Done! Opening the dist-electron folder...
start "" "%~dp0dist-electron"
pause
