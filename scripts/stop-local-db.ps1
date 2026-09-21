# Stop the local development Postgres. See start-local-db.ps1.
$ErrorActionPreference = 'Stop'
$root   = Split-Path -Parent $PSScriptRoot
$parent = Split-Path -Parent $root
& (Join-Path $parent '.pgsql\pgsql\bin\pg_ctl.exe') -D (Join-Path $parent '.pgdata') stop
