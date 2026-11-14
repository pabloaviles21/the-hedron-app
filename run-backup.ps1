$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
$dataPath = & $python -c 'from backend.database import DATA; print(DATA)'
if ($LASTEXITCODE -ne 0) { exit 1 }
$logPath = Join-Path $dataPath 'backup-last-run.log'
& $python -m backend.backup *> $logPath
exit $LASTEXITCODE
