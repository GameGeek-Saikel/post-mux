@echo off
setlocal
cd /d "%~dp0"
if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 (
    echo Install dependencies first using npm ci.
    pause
    exit /b 1
  )
)
node --experimental-strip-types scripts\serve.mjs --open
if errorlevel 1 pause
