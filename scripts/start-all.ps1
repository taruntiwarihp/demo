# Start everything needed to browse Wandergrid locally.
#
#   .\scripts\start-all.ps1
#
# Starts Postgres (native binaries — Docker Desktop is broken on this host),
# then the production build of the app. Safe to re-run: both steps detect an
# already-running instance.

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

Write-Host '--> Postgres' -ForegroundColor Cyan
& (Join-Path $PSScriptRoot 'start-local-db.ps1')

Write-Host ''
Write-Host '--> App' -ForegroundColor Cyan

$alreadyUp = $false
try {
  Invoke-WebRequest 'http://127.0.0.1:3000/api/health' -UseBasicParsing -TimeoutSec 4 | Out-Null
  $alreadyUp = $true
} catch { }

if ($alreadyUp) {
  Write-Host 'App already responding on 3000'
} else {
  # A build is only needed if there is no compiled output yet.
  if (-not (Test-Path (Join-Path $root '.next'))) {
    Write-Host 'No build found — building first (about a minute)...'
    Start-Process -FilePath 'npm.cmd' -ArgumentList 'run','build' -WorkingDirectory $root -NoNewWindow -Wait
  }

  Start-Process -FilePath 'npm.cmd' -ArgumentList 'run','start' -WorkingDirectory $root -WindowStyle Hidden
  Write-Host 'Starting...' -NoNewline

  $ok = $false
  foreach ($i in 1..30) {
    Start-Sleep -Seconds 2
    try {
      Invoke-WebRequest 'http://127.0.0.1:3000/api/health' -UseBasicParsing -TimeoutSec 4 | Out-Null
      $ok = $true; break
    } catch { Write-Host '.' -NoNewline }
  }
  Write-Host ''
  if (-not $ok) { throw 'App did not come up. Check: npm run start' }
}

Write-Host ''
Write-Host 'Ready.' -ForegroundColor Green
Write-Host '  Site  http://localhost:3000'
Write-Host '  CMS   http://localhost:3000/admin   (admin@wandergrid.local / wandergrid-admin)'
