# Starting Wandergrid in the morning

Two things need to be running: Postgres and the app.

## One command

From this folder, in PowerShell:

```powershell
.\scripts\start-all.ps1
```

Then open:

- **Site** — http://localhost:3000
- **CMS**  — http://localhost:3000/admin
  `admin@wandergrid.local` / `wandergrid-admin`

## To stop

```powershell
.\scripts\stop-all.ps1
```

## If something looks wrong

```powershell
npm run verify
```

That checks image hosts, image reachability, hero coverage and fact coverage,
and exits non-zero if anything is actually broken. It is the fastest way to
tell "the data is wrong" apart from "the server is not running".

## Worth knowing

Images are now served from `public/media/` rather than hotlinked from
Wikimedia. That directory is gitignored and holds 115 MB. If you clone this
project somewhere else, the pictures will be missing until you run:

```powershell
npm run images:localize
```
