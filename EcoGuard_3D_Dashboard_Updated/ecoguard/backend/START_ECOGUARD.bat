@echo off
cd /d "%~dp0"
echo Starting EcoGuard Gmail OTP server...
if not exist node_modules (
  echo Installing project packages first...
  call npm install
  if errorlevel 1 pause & exit /b 1
)
start "EcoGuard Server" cmd /k "cd /d ""%~dp0"" && set PORT=3002 && npm start"
timeout /t 3 /nobreak >nul
start "" http://localhost:3002
