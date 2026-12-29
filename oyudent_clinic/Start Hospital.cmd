@echo off
setlocal
cd /d "%~dp0"
title Oyudent Hospital - local preview
if exist "..\tooth-ai\runtime\python.exe" (
  "..\tooth-ai\runtime\python.exe" -B "server\preview.py"
) else (
  python -B "server\preview.py"
)
if errorlevel 1 (
  echo The preview needs Python 3.10 or newer and a completed Flutter web build.
  pause
  exit /b 1
)
