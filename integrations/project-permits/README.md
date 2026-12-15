# Active project permits synchronization

Run the worker on a Windows machine that can read the approved project network
roots and reach Supabase. Its local JSON configuration contains the
`project-permit-sync` Edge Function endpoint, the dedicated `token`, and the
`roots` array of UNC paths. Keep the file in a directory accessible only to
the Windows account running the task. Supabase stores only the token's SHA-256
digest. The worker does not need a Supabase service-role key.

```powershell
pwsh -File integrations/project-permits/Register-SyncTask.ps1 -Config '<private configuration path>'
```

The task runs every five minutes under the signed-in Windows account. If the
machine is asleep, disconnected, or signed out, use an always-on host with
access to the same roots to maintain coverage. The worker writes aggregate
progress, a resume cache, and a local process lock beside its configuration.

Only active projects with a unique order-folder match are processed. Paths
redirected through links and ambiguous order matches are skipped. The scanner
imports PDFs up to 50 MiB from company subfolders within the project's permits
folder. Files are identified by source path and SHA-256 content. Initial
publication for each project is silent until the first complete scan.
Changes at an existing path replace the displayed version. Deleting a file
from the share does not delete its published record.

New entries create an in-app notification and a queued email for managers,
administrators, and assigned field workers or drafters. Emails link to the
authenticated permits tab. The mail worker retries temporary SMTP rejections.
If SMTP acceptance cannot be confirmed, the job remains claimed for review
so it does not automatically send a second copy.
