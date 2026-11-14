param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
$url = 'http://127.0.0.1:8000'
$launchLock = $null
$ownsLock = $false
try {
    if (-not (Test-Path -LiteralPath $python) -or -not (Test-Path -LiteralPath 'frontend\dist\index.html')) {
        throw 'Ejecuta install.ps1 antes de abrir The Hedron.'
    }
    $dataPath = & $python -c 'from backend.database import DATA; print(DATA)'
    if ($LASTEXITCODE -ne 0) { throw 'No se puede localizar el directorio de datos.' }
    $hasher = [Security.Cryptography.SHA256]::Create()
    try { $suffix = [BitConverter]::ToString($hasher.ComputeHash([Text.Encoding]::UTF8.GetBytes($PSScriptRoot.ToLowerInvariant()))).Replace('-', '').Substring(0, 12) }
    finally { $hasher.Dispose() }
    $launchLock = New-Object Threading.Mutex($false, "Local\TheHedron-Launch-$suffix")
    try { $ownsLock = $launchLock.WaitOne(60000) }
    catch [Threading.AbandonedMutexException] { $ownsLock = $true }
    if (-not $ownsLock) { throw 'Otro inicio de The Hedron sigue en curso. Espera unos segundos.' }
    function Get-HedronHealth {
        try { return Invoke-RestMethod -Uri "$url/api/health" -TimeoutSec 2 }
        catch { return $null }
    }
    $health = Get-HedronHealth
    if ($health -and $health.data_directory -ne $dataPath) {
        throw 'El puerto 8000 está ocupado por otra instancia con datos distintos.'
    }
    if (-not $health) {
        if ($CheckOnly) { throw 'The Hedron no está abierto.' }
        $server = Start-Process -FilePath $python -ArgumentList '-m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --workers 1' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $dataPath 'server-stdout.log') -RedirectStandardError (Join-Path $dataPath 'server-stderr.log') -PassThru
        $deadline = (Get-Date).AddSeconds(45)
        do {
            Start-Sleep -Milliseconds 500
            $health = Get-HedronHealth
            if ($server.HasExited -and -not $health) {
                throw "No se ha podido iniciar el servidor. Revisa $dataPath\server-stderr.log"
            }
        } until ($health -or (Get-Date) -gt $deadline)
        if (-not $health) { throw "El servidor tarda demasiado en responder. Revisa $dataPath\server-stderr.log" }
        if ($health.data_directory -ne $dataPath) { throw 'Hay otro servidor usando el puerto 8000 con datos distintos.' }
    }
    if ($CheckOnly) { Write-Output "The Hedron disponible: $url" }
    else { Start-Process $url }
} catch {
    if ($CheckOnly) { Write-Error $_; exit 1 }
    Add-Type -AssemblyName System.Windows.Forms
    [Windows.Forms.MessageBox]::Show($_.Exception.Message, 'The Hedron', 'OK', 'Error') | Out-Null
    exit 1
} finally {
    if ($ownsLock) { $launchLock.ReleaseMutex() }
    if ($launchLock) { $launchLock.Dispose() }
}
