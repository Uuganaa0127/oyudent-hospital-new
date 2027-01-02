@echo off
setlocal
cd /d "%~dp0"
if not exist "%~dp0Oyudent-Hospital.exe" (
  echo Extract the entire Hospital package first.
  pause
  exit /b 1
)
for %%I in ("%~dp0..\preview-local") do set "LOCALAPPDATA=%%~fI"
start "" "%~dp0Oyudent-Hospital.exe" --handover
exit /b %errorlevel%
