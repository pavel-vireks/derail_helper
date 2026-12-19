@echo off
cd /d "%~dp0"
set PYTHONIOENCODING=utf8
if not exist build mkdir build
for %%s in (extract_tracks extract_world extract_locos build_data) do (
  echo == %%s
  .venv\Scripts\python.exe tools\%%s.py > build\%%s.log || (echo Oshibka, smotri build\%%s.log & pause & exit /b 1)
)
echo Gotovo. Obnovi stranicu v brauzere.
if not "%1"=="nopause" pause
