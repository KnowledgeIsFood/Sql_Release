@echo off
cd /d "%~dp0"

set "ELECTRON_MIRROR=https://cdn.npmmirror.com/binaries/electron/"
set "npm_config_electron_mirror=https://cdn.npmmirror.com/binaries/electron/"
set "ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/"

where npm >nul 2>nul
if errorlevel 1 (
  echo npm not found. Please install Node.js first.
  pause
  exit /b 1
)

if exist "node_modules\electron\dist\electron.exe" goto start

echo Cleaning incomplete install...
if exist node_modules (
  rmdir /s /q node_modules 2>nul
)
if exist node_modules (
  echo Could not delete node_modules. Close Cursor/antivirus, delete that folder, then run this again.
  pause
  exit /b 1
)

echo Installing dependencies from China mirrors...
call npm install
if errorlevel 1 (
  echo Install failed. Check your network and try again.
  pause
  exit /b 1
)

:start
echo Starting SQL Release...
call npm run dev
