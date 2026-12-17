@echo off
cd /d "%~dp0"
start "" chrome "http://localhost:5000"
.venv\Scripts\python.exe app.py
