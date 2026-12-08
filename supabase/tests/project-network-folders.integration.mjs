import { URL } from 'node:url';
import console from 'node:console';
// Isolated PostgreSQL verification. No connection to the application database.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../../tmp/notification-runtime/node_modules/@electric-sql/pglite/dist/index.js';
import { folderImportQueries } from '../../integrations/project-folder-opener/prepare-import.mjs';

const db = new PGlite();
try {
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    create table public.profiles(id uuid primary key, role text);
    create table public.projects(id uuid primary key, name text);
    create function public.is_manager() returns boolean language sql stable security definer set search_path='' as
      $$ select exists(select 1 from public.profiles where id=auth.uid() and role in ('manager','admin')) $$;
    insert into public.profiles values
      ('00000000-0000-0000-0000-000000000001','manager'),
      ('00000000-0000-0000-0000-000000000002','admin'),
      ('00000000-0000-0000-0000-000000000003','field_worker'),
      ('00000000-0000-0000-0000-000000000004','drafter'),
      ('00000000-0000-0000-0000-000000000005','accounting'),
      ('00000000-0000-0000-0000-000000000006','demo'),
      ('00000000-0000-0000-0000-000000000007','viewer');
    insert into public.projects values
      ('10000000-0000-0000-0000-000000000001','2260969 - שם הפרויקט המקורי'),
      ('10000000-0000-0000-0000-000000000002','22609690 - must not match a prefix'),
      ('10000000-0000-0000-0000-000000000003','123456 then 2260969 - prefer seven digits');
  `);
  await db.exec(await readFile(new URL('../migrations/20261208145802_project_network_folders.sql', import.meta.url), 'utf8'));
  const input = [
    { order_number: '2260969', folder_path: "X:\\עבודות\\2260969 - תיאור אחר ' שמור" },
    { order_number: '9999999', folder_path: 'X:\\עבודות\\9999999 - absent project' },
  ];
  const queries = folderImportQueries(input);
  const preview = (await db.query(queries.preview)).rows[0];
  assert.equal(Number(preview.matched_projects), 2);
  assert.equal(Number(preview.ignored_folders), 1);
  await db.exec(queries.apply);
  assert.equal(Number((await db.query('select count(*) from public.projects')).rows[0].count), 3, 'Import must never create projects');
  assert.equal(Number((await db.query('select count(*) from public.project_network_folders')).rows[0].count), 2);
  assert.deepEqual((await db.query('select folder_path from public.project_network_folders limit 1')).rows[0].folder_path, input[0].folder_path);
  assert.equal((await db.query(queries.apply)).rows.length, 0, 'Repeated import is idempotent');
  await db.exec('set role authenticated');
  for (let role = 1; role <= 7; role++) {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [`00000000-0000-0000-0000-00000000000${role}`]);
    assert.equal((await db.query('select * from public.project_network_folders')).rows.length, role <= 2 ? 2 : 0);
    await assert.rejects(db.query("insert into public.project_network_folders(project_id,order_number,folder_path) values ('10000000-0000-0000-0000-000000000002','2260969','X:\\fake')"), { code: '42501' });
  }
  await db.exec('reset role; set role anon;');
  await assert.rejects(db.query('select * from public.project_network_folders'), { code: '42501' });
  await db.exec('reset role;');
  await assert.rejects(db.query("insert into public.project_network_folders(project_id,order_number,folder_path) values ('99999999-0000-0000-0000-000000000000','9999999','X:\\missing')"), { code: '23503' });
  await db.exec("alter table public.projects add column reference_number text; update public.projects set reference_number='9999999' where id='10000000-0000-0000-0000-000000000001';");
  await db.exec(queries.apply);
  assert.equal((await db.query("select order_number from public.project_network_folders where project_id='10000000-0000-0000-0000-000000000001'")).rows[0].order_number, '9999999');
  console.log('Verified exact matching, existing projects only, private paths, manager/admin read access, blocked staff/viewer/anonymous access, idempotency, names and explicit references.');
} finally {
  await db.close();
}
