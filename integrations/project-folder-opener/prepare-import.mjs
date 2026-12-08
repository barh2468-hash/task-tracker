import process from 'node:process';
import console from 'node:console';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFolderList } from '../../src/features/projects/utils/networkFolders.js';

const literal = (value) => `'${String(value).replaceAll("'", "''")}'`;

export function folderImportQueries(folders) {
  if (!folders.length) throw new Error('No unambiguous valid folders to import.');
  const values = folders.map(({ order_number, folder_path }) => `(${literal(order_number)},${literal(folder_path)})`).join(',\n');
  // Mirrors getProjectOrderNumber(): explicit reference first, otherwise prefer
  // the first seven-digit number in the original project name. to_jsonb keeps
  // this compatible with schemas without a separate reference_number column.
  const matched = `with folders(order_number,folder_path) as (values\n${values}\n),
project_numbers as (
  select p.id, coalesce(nullif(btrim(to_jsonb(p)->>'reference_number'),''), (
    select m[1] from regexp_matches(coalesce(p.name,''),'[0-9]{6,}','g') with ordinality as n(m,position)
    order by (length(m[1])=7) desc,position limit 1
  ),'') as order_number from public.projects p
), matched as (
  select p.id as project_id,f.order_number,f.folder_path
  from project_numbers p join folders f on f.order_number=p.order_number
)`;
  return {
    preview: `${matched}
select (select count(*) from public.projects) as projects_before,
  (select count(*) from folders) as supplied_folders,
  (select count(*) from matched) as matched_projects,
  (select count(distinct order_number) from matched) as matched_folders,
  (select count(*) from folders f where not exists(select 1 from matched m where m.order_number=f.order_number)) as ignored_folders,
  (select count(*) from project_numbers p where not exists(select 1 from matched m where m.project_id=p.id)) as projects_without_folder;`,
    apply: `${matched}
insert into public.project_network_folders(project_id,order_number,folder_path)
select project_id,order_number,folder_path from matched
on conflict (project_id) do update
set order_number=excluded.order_number,folder_path=excluded.folder_path,updated_at=now()
where (project_network_folders.order_number,project_network_folders.folder_path)
  is distinct from (excluded.order_number,excluded.folder_path)
returning project_id,order_number;`,
  };
}

async function main() {
  const [input, output = 'tmp/project-folder-import', mode] = process.argv.slice(2);
  if (!input) throw new Error('Usage: node integrations/project-folder-opener/prepare-import.mjs <folder-list.txt> [output-directory] [preview|apply]');
  const parsed = parseFolderList(await readFile(resolve(input), 'utf8'));
  if (parsed.invalid.length || parsed.ambiguous.length) {
    throw new Error(`Import stopped: ${parsed.invalid.length} invalid paths; ${parsed.ambiguous.length} ambiguous order numbers.`);
  }
  const queries = folderImportQueries(parsed.folders);
  if (mode === 'preview' || mode === 'apply') {
    process.stdout.write(queries[mode]);
    return;
  }
  const directory = resolve(output);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'preview.sql'), queries.preview, 'utf8');
  await writeFile(join(directory, 'import.sql'), queries.apply, 'utf8');
  console.log(JSON.stringify({ validFolders: parsed.folders.length, directory, createsProjects: false }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
