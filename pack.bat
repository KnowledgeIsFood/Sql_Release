@echo off
cd /d "%~dp0"

set "ELECTRON_MIRROR=https://cdn.npmmirror.com/binaries/electron/"
set "npm_config_electron_mirror=https://cdn.npmmirror.com/binaries/electron/"
set "ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/"
set "CSC_IDENTITY_AUTO_DISCOVERY=false"

where npm >nul 2>nul
if errorlevel 1 (
  echo npm not found. Please install Node.js first.
  pause
  exit /b 1
)

if not exist "node_modules\electron\dist\electron.exe" (
  echo Electron is not installed yet. Run start.bat first.
  pause
  exit /b 1
)

echo Building Windows installer and portable exe...
call npm run dist
if errorlevel 1 (
  echo Pack failed.
  pause
  exit /b 1
)

echo.
echo Done. Share these files from the dist folder:
echo   SQL上线簿-安装包-1.0.0.exe
echo   SQL上线簿-便携版-1.0.0.exe
explorer dist
pause
