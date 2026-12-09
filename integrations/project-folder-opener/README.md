# MAYA Folder Opener

Windows per-user companion for the application's manager-only folder button.
Version 1.2 uses the company share's full UNC paths in its approved manifest so
different mapped drive letters on managers' computers do not affect opening.
Existing installations must run the updated installer to replace their old
drive-letter manifest. This upgrade does not create projects or expand access.
The native URI is `maya-project-folder://open/2260969?lang=he`. Only the exact
seven-digit order and selected language are accepted. The executable resolves the
order from an approved local manifest and opens that directory in Explorer using
ShellExecute. It never launches a terminal or accepts a filesystem path in a URI.

Build and installation details are in `docs/project-network-folders.md`.
The build also produces `MAYA-Folder-Opener-Setup.exe`, a single self-contained
Windows installer. Distribute this file to authorized managers; they double-click
it under their own Windows account. It automatically installs the helper and
approved manifest and registers the per-user URI association, then displays a
localized completion message. It does not invoke PowerShell or a terminal during
installation. The legacy uninstall script is retained in the installed folder.
The installer requests the current user's privileges (`asInvoker`), validates
embedded file hashes, rejects a foreign association and rolls back known files
and owned registry values on failure. It contains no API keys and makes no network
requests. It is unsigned; company application-control policy still applies.

Installation requires explicit approval: it copies an executable and private
folder manifest to the current user's Local AppData and persistently registers a
custom URI scheme under HKCU. There are no browser-security-policy changes,
background services, API credentials or new network permissions.

`Setup.Tests.cs` exercises fresh installation, reinstall, integrity rejection,
foreign-association protection and rollback in a separate directory. Its optional
`registry` mode uses a uniquely named non-protocol test key under HKCU and removes
that test key afterwards; it never modifies the real URI association or installed
application. Build verification does not install or update the current user's
real companion.

`FolderOpener.Tests.cs` verifies strict protocol parsing, shell injection and
traversal rejection, allowed roots, directory names, duplicate handling and every
path in the generated approved manifest. These tests do not install the handler
or open Explorer. An installed browser-to-Explorer check is still required.
