$ErrorActionPreference = 'Stop'
$desktopPath = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktopPath 'The Hedron.lnk'
$icon = Join-Path $PSScriptRoot 'assets\hedron.ico'
if (-not (Test-Path -LiteralPath $icon)) { throw 'No se encuentra el icono de The Hedron.' }
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$shortcut.Arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + (Join-Path $PSScriptRoot 'launch.ps1') + '"'
$shortcut.WorkingDirectory = $PSScriptRoot
$shortcut.IconLocation = "$icon,0"
$shortcut.Description = 'The Hedron — Un archivo entre planos'
$shortcut.WindowStyle = 7
$shortcut.Save()
Write-Host "Acceso directo creado: $shortcutPath"
