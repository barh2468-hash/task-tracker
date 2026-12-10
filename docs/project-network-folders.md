# Project network folders

MAYA Folder Opener 1.3 resolves both opening and copying a project directory by its
exact seven-digit order number at click time. The web controls are shown only to
manager/admin/drafter accounts on existing project pages. No project is created from a
network directory, and no private network path is bundled with the public app.
New projects no longer need a database folder record to display the controls.

The Windows companion searches its two approved UNC roots, independent of local
drive letters. It supports direct order folders and the ongoing-project hierarchy
root / customer / optional group / order. New and renamed order folders within
this hierarchy work automatically. Duplicate order matches produce an error.
The copy control also uses the companion to obtain the current path, then shows
a localized confirmation after Windows copies it. Both controls require 1.3.
Managers and drafters with 1.2 or older must run the new installer once.

See `integrations/project-folder-opener/README.md` for search bounds, validation,
installer behavior and build instructions. Private UNC configuration and generated
binaries stay in ignored local output, never public Git or frontend assets.

`public.project_network_folders` retains administrative snapshots for existing
project matches. RLS permits SELECT only through the existing manager/admin
helper; other staff, demo/viewer and anonymous users cannot read these records.
Authenticated clients cannot write them. The live opener does not require these
snapshots and never stores API credentials or uploads directory listings.

For a deliberate snapshot import, use the existing prepare-import utility and
preview its SQL first. Imports match exact order numbers against existing
projects; unmatched folders never create projects. Ambiguous matches are skipped
or rejected for review. This is separate from native automatic discovery.

## Activation history

- Initial import: 331 order directories linked to 337 existing projects.
- Version 1.2: converted these paths to UNC, independent of mapped drive letters.
- Version 1.3: enabled bounded discovery in the two approved roots. Imported 38
  additional ongoing-project order directories for 48 existing project records.
  Project count stayed at 447; stored link count became 385. No role or network
  permissions were changed.

Verification includes native filesystem fixtures, installer integrity/upgrade/
rollback tests, protocol unit tests, lint, a production build and read-only live
network lookups for small and ongoing project directories.

```powershell
node --test src/features/projects/utils/networkFolders.test.js
node supabase/tests/project-network-folders.integration.mjs
npm run build
```

The isolated SQL test covers the historical snapshot import and RLS; it does not
connect to the application database. Native tests and packaging use the existing
.NET Framework compiler and require no runtime downloads.
