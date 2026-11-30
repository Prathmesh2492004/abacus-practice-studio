@echo off
REM Starts Abacus Practice Studio on http://localhost:5517 (needed for the microphone / voice answers)
cd /d "%~dp0"
start "" http://localhost:5517
python -m http.server 5517
