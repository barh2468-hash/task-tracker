# MAYA Folder Opener 1.3

Per-user Windows companion for the manager/admin/drafter project controls. Both
Open project folder and Copy path resolve the current directory at click time.
The URI contains only `open` or `copy`, an exact seven-digit order number and a
supported display language, for example `maya-project-folder://open/2260969?lang=he`.
No filesystem paths, executables or command expressions are accepted in URIs.

The private `folders.tsv` configuration uses `MAYA-FOLDER-ROOTS/2` followed by two
`ROOT` lines containing approved UNC directories. It contains no per-project
allowlist or credentials. Full UNC paths make mapped drive letters irrelevant.
The companion searches up to three directory levels: root / customer / optional
group / order. Folders beginning with another seven-digit order are leaves; their
contents are never scanned. An exact prefix boundary is required. Duplicate
matches fail instead of guessing. Traversal, shell namespaces, device paths,
reparse points and paths outside the approved roots are rejected. Searches are
limited to 20,000 directories and 30 seconds. Missing or inaccessible directories
produce localized messages; existing Windows share permissions still apply.

New and renamed project folders in this hierarchy work on the next click without
updating the installer or importing a path into Supabase. The website shows the
controls only for existing projects and manager/admin/drafter accounts. A custom scheme
can be invoked by another website, so native validation and restricted roots are
still required. Install only for authorized managers and drafters.

Build locally with the preinstalled .NET Framework compiler:

```powershell
.\integrations\project-folder-opener\build.ps1 -RootsFile 'tmp/project-folder-import/discovery-roots.json'
```

The JSON input is an array of the two approved full UNC roots. Keep this input,
the generated configuration and all binaries outside Git and public web assets.
The build runs native and setup tests, then creates a self-contained
`MAYA-Folder-Opener-Setup.exe`. Managers and drafters double-click the installer under their own
Windows account. Version 1.3 replaces previous installations once; no PowerShell
interaction, separate download, background service or elevated privileges are
required. It registers only the existing per-user URI association under HKCU.
The installer validates embedded SHA-256 hashes, protects foreign handlers and
rolls back known files and owned registry values on failure.

Tests cover protocol and path validation, new and renamed directories, nested
ongoing projects, exact matching, duplicates, missing roots, self-contained
installation, 1.2 upgrades, integrity checks, ownership conflicts and rollback.
Build tests use temporary directories and a memory-backed protocol registry.
They do not modify the real installed companion or open Explorer.

The embedded chat browser may not launch the external protocol. Ordinary desktop
browsers and the installed MAYA app can hand the request to Windows. The browser
may ask for confirmation. Company network access remains required.
