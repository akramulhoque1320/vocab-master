@echo off
rem Opens Vocab Master to phones on the same Wi-Fi. Anyone on this Wi-Fi can open it, so use it on your home network only.
cd /d "%~dp0"
set VM_HOST=0.0.0.0
start "" chrome "http://localhost:5000"
.venv\Scripts\python.exe app.py
pause
