@echo off
setlocal
cd /d "%~dp0"
echo.
echo WinVirt build setup
echo This downloads the Electron runtimes and uses the bundled QEMU installers.
echo It builds Windows 10+ and Windows 7+ x64 portable ZIPs in the dist folder.
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-all.ps1"
if errorlevel 1 (
  echo.
  echo Build failed. Read the error above, then press any key to close.
  pause >nul
  exit /b 1
)
echo.
echo Build complete. Open the dist folder beside this batch file.
pause
endlocal
