param([string]$Python = 'python')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Test-Path '.venv/Scripts/python.exe')) {
    & $Python -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el entorno. Instala Python 3.11+ o usa -Python con su ruta.' }
}
& ./.venv/Scripts/python.exe -m ensurepip --upgrade
if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar pip.' }
& ./.venv/Scripts/python.exe -m pip install -r backend/requirements.lock
if ($LASTEXITCODE -ne 0) { throw 'Error instalando las dependencias de Python.' }
Push-Location frontend
try {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw 'Error instalando el frontend.' }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Error compilando el frontend.' }
} finally { Pop-Location }
Write-Host 'Instalación lista. Ejecuta .\start.ps1'
