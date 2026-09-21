# Stop the local app and Postgres.
$ErrorActionPreference = 'SilentlyContinue'

Write-Host '--> Stopping app'
Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2

Write-Host '--> Stopping Postgres'
& (Join-Path $PSScriptRoot 'stop-local-db.ps1')

Write-Host 'Stopped.'
