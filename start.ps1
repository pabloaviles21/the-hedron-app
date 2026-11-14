$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Test-Path '.venv/Scripts/python.exe') -or -not (Test-Path 'frontend/dist/index.html')) {
    throw 'Ejecuta primero .\install.ps1'
}
Write-Host 'The Hedron: http://127.0.0.1:8000 (Ctrl+C para cerrar)'
& ./.venv/Scripts/python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --workers 1
