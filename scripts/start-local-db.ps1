# Start the local Postgres used for development on this machine.
#
# Docker Desktop's backend crashes on this host, so development Postgres runs
# from the official Windows binaries instead. The server deploy is unaffected —
# it uses docker-compose as normal.
#
# The log lives OUTSIDE the data directory on purpose. With it inside, pg_ctl
# holds the file open while crash recovery walks $PGDATA, and Windows fails
# that with a sharing violation — the database then sits in "starting up"
# indefinitely. That cost a restart once; do not move it back.

$ErrorActionPreference = 'Stop'

$root   = Split-Path -Parent $PSScriptRoot
$parent = Split-Path -Parent $root
$bin    = Join-Path $parent '.pgsql\pgsql\bin'
$data   = Join-Path $parent '.pgdata'
$logdir = Join-Path $parent '.pglogs'
$log    = Join-Path $logdir 'server.log'

if (-not (Test-Path $bin))  { throw "Postgres binaries not found at $bin" }
if (-not (Test-Path $data)) { throw "Data directory not found at $data" }

New-Item -ItemType Directory -Force -Path $logdir | Out-Null

& "$bin\pg_isready.exe" -h 127.0.0.1 -p 5433 -U wandergrid 2>&1 | Out-Null
if ($LASTEXITCODE -eq 0) {
  Write-Host 'Postgres already accepting connections on 5433'
  exit 0
}

# A postmaster.pid left by an abnormal exit blocks startup. Clear it only when
# the process it names is genuinely gone.
$pidFile = Join-Path $data 'postmaster.pid'
if (Test-Path $pidFile) {
  $recorded = (Get-Content $pidFile -TotalCount 1)
  if (-not (Get-Process -Id $recorded -ErrorAction SilentlyContinue)) {
    Remove-Item $pidFile -Force
    Write-Host "Cleared stale postmaster.pid ($recorded)"
  }
}

# -w waits for readiness rather than returning while recovery is still running.
& "$bin\pg_ctl.exe" -D $data -l $log -o '-p 5433' -w -t 90 start
& "$bin\pg_isready.exe" -h 127.0.0.1 -p 5433 -U wandergrid
