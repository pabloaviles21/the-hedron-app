param(
    [Parameter(Mandatory = $true)][string]$Destination,
    [string]$DailyAt = '20:00'
)
$ErrorActionPreference = 'Stop'
$scheduledTime = [datetime]::ParseExact($DailyAt, 'HH:mm', [Globalization.CultureInfo]::InvariantCulture)
Set-Location -LiteralPath $PSScriptRoot
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python)) { throw 'Ejecuta primero install.ps1' }
if (-not (Test-Path -LiteralPath $Destination -PathType Container)) {
    throw 'Crea primero la carpeta en Google Drive y proporciona su ruta existente.'
}
$resolvedDestination = (Resolve-Path -LiteralPath $Destination).Path
# Verify the destination and database before registering any recurring action.
& $python -m backend.backup --destination $resolvedDestination
if ($LASTEXITCODE -ne 0) { throw 'La primera copia ha fallado; no se configura la tarea.' }
$dataPath = & $python -c 'from backend.database import DATA; print(DATA)'
if ($LASTEXITCODE -ne 0) { throw 'No se puede localizar el directorio de datos.' }
@{ destination = $resolvedDestination } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $dataPath 'backup-settings.json') -Encoding UTF8
$arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + (Join-Path $PSScriptRoot 'run-backup.ps1') + '"'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -Daily -At $scheduledTime
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 1)
$taskSuffix = & $python -c 'import hashlib; from pathlib import Path; print(hashlib.sha256(str(Path.cwd()).lower().encode()).hexdigest()[:8])'
Register-ScheduledTask -TaskName "TheHedron-Backup-$taskSuffix" -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Copia SQLite verificada de The Hedron a la carpeta sincronizada de Google Drive.' -Force | Out-Null
Write-Host "Copia diaria configurada a las $DailyAt. Drive debe estar conectado y tu sesión de Windows abierta."
Write-Host 'Comprueba en Google Drive que la primera copia termina de sincronizarse.'
