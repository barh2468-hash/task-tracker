# Project network folders

The project header loads its network folder only for manager/admin accounts.
`project_network_folders` stores one path per existing project, outside the public
frontend bundle, project exports, offline project caches and viewer gateway.
Authenticated clients have SELECT only, restricted by the existing `is_manager()`
RLS helper. Other staff, demo/viewer users and anonymous clients cannot read paths.

Apply `supabase/migrations/20261208145802_project_network_folders.sql` before the
frontend. No other project fields or project permissions are modified.

Prepare a folder-list import (UTF-8 PowerShell export, full directory paths):

```powershell
node integrations/project-folder-opener/prepare-import.mjs 'C:\path\project-folders.txt'
```

This produces `tmp/project-folder-import/preview.sql` and `import.sql` (ignored
by Git and outside frontend assets). Run the read-only preview first, then the
import using a trusted SQL connection. Only existing projects with an exact order
number match receive a link. Unmatched folders never create projects or directory
records. Names remain unchanged. Invalid paths and ambiguous order numbers stop
the import. Repeating the import updates changed paths without duplicating links.
Run a new export/import when folders are added or renamed; the web browser cannot
scan the office network drive. The initial snapshot does not import future projects.

The direct-open button uses `maya-project-folder://open/<seven-digit-order>?lang=he`
(or `en`/`el`) and requires a one-time per-user Windows installation of MAYA Folder
Opener. Its local manifest contains only the 331 approved matching folder paths.
The handler accepts only an exact order number and display language, resolves the
path from that manifest and calls the native Windows folder-opening API. It never
accepts a path, executable or terminal command from a URL. Traversal, duplicate
order numbers, shell namespace paths and directories outside the configured root
are rejected. It does not store API credentials, listen on a local port, grant
network permissions or change browser security policies. The browser may ask the
user to approve opening the application. Any website can invoke a registered
scheme, so the restricted local allowlist remains necessary even with app-side
manager permissions. Install only on authorized managers' Windows accounts.

The original `file:` button was reproduced doing nothing in the embedded browser.
Edge's `IntranetFileLinksEnabled` policy does not support ordinary localhost HTTP
pages; publishing the frontend alone does not enable direct access to network
folders. The copyable path remains available as a secondary action. A mapped `X:`
must refer to the same share on each manager's computer.

Verification:

```powershell
node --test src/features/projects/utils/networkFolders.test.js
node supabase/tests/project-network-folders.integration.mjs
npm run build
```

The integration test uses the existing isolated PGlite runtime under
`tmp/notification-runtime`, without connecting to the application database.

## Initial activation — 2026-12-08

After explicit user approval to store the folder paths in this application's
Supabase database, the import attached 331 matching folder paths to 337 existing
projects. All 419 unmatched folders were excluded from stored records. The project
count remained 445. Live transactional checks confirmed manager/admin read access
and denied reads for all five other current staff roles; anonymous reads and
authenticated writes are also denied. The selected order 2260975 displayed its
matched folder link and path in the local app. Frontend publication is separate from this database activation.

## Native opener build and installation

Source and installer: `integrations/project-folder-opener/`. The package is built
locally with the preinstalled .NET Framework compiler; there are no downloaded
runtime dependencies. Generated binaries, translations and the private manifest
remain under ignored `tmp/project-folder-opener/`, outside frontend assets.

```powershell
.\integrations\project-folder-opener\build.ps1 -FolderList 'C:\path\project-folders.txt' -ApprovedOrders 'tmp/project-folder-import/approved-orders.json'
```

`approved-orders.json` must contain only distinct order numbers already linked in
`public.project_network_folders`. Build validates every approved path and the
restricted protocol format. Native error messages are generated from the same
feature translation resources used by the UI.

After explicit user approval of installation and persistent URI registration:

```powershell
& '.\tmp\project-folder-opener\Install.ps1'
```

This installs under `%LOCALAPPDATA%\MAYA\ProjectFolderOpener` and registers only
`HKCU\Software\Classes\maya-project-folder` for the current Windows user. A
foreign existing handler is never replaced. Package hashes are checked before
copying. `Uninstall.ps1` in the installation directory removes only the owned URI
association and known application files. Execution-policy and browser-policy
changes are not part of installation.

Current status: installed for the current Windows user on 2026-12-08 after
explicit approval of executable installation and persistent URI registration.
Installed file hashes and the registered command were verified. Native
protocol/path validation passed (360 checks).

Direct opening was verified in the user's ordinary Chrome browser using the
actual `ProjectFolderContent` component in the local test page: clicking the
button for order 2260969, then approving Chrome's application-opening prompt,
opened the exact approved X: directory for the Kikar Yahalom project in Maale
Adumim. A fresh Windows window inventory confirmed the full folder path in the
Explorer window title. No copying/pasting of the folder path was required. The
"always allow" browser setting was left unchanged.

The embedded chat browser rendered the correct native URI but did not hand it
off to Windows in this session. Use ordinary Chrome for direct opening; do not
claim embedded-browser support from the successful Chrome check. Production deployment uses the Git-connected main branch. Other authorized
managers need the same per-user companion installation on their own computers.
