@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-backup.ps1"
if errorlevel 1 (echo La copia ha fallado. Revisa data\backup-last-run.log.) else (echo Copia creada y verificada.)
pause
