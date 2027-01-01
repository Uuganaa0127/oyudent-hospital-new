@echo off
setlocal
cd /d "%~dp0"
if not exist "%~dp0Oyudent-Hospital.exe" (
  echo Extract the Hospital package and open Start-Phone-Test.cmd beside Oyudent-Hospital.exe.
  pause
  exit /b 1
)
rem The sample is stored in the same preview directory used by the Windows test.
for %%I in ("%~dp0..\preview-local") do set "LOCALAPPDATA=%%~fI"
start "" "%~dp0Oyudent-Hospital.exe" --tour
exit /b %errorlevel%
