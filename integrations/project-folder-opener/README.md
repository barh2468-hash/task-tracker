# MAYA Folder Opener

Windows per-user companion for the application's manager-only folder button.
The native URI is `maya-project-folder://open/2260969?lang=he`. Only the exact
seven-digit order and selected language are accepted. The executable resolves the
order from an approved local manifest and opens that directory in Explorer using
ShellExecute. It never launches a terminal or accepts a filesystem path in a URI.

Build and installation details are in `docs/project-network-folders.md`.
Installation requires explicit approval: it copies an executable and private
folder manifest to the current user's Local AppData and persistently registers a
custom URI scheme under HKCU. There are no browser-security-policy changes,
background services, API credentials or new network permissions.

`FolderOpener.Tests.cs` verifies strict protocol parsing, shell injection and
traversal rejection, allowed roots, directory names, duplicate handling and every
path in the generated approved manifest. These tests do not install the handler
or open Explorer. An installed browser-to-Explorer check is still required.
