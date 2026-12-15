import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createPermitSyncApi, discoverLinkedFolders, syncProjectFolders } from './sync.mjs';

test('imports one silent baseline, ignores archive and loose files, and republishes only new or revised files', async (context) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'maya-permits-test-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const permits = path.join(root, 'Client', 'Sector', '2260969 - Test', 'היתרים');
  const company = path.join(permits, 'חברת החשמל');
  await mkdir(path.join(company, 'Nested'), { recursive: true });
  await mkdir(path.join(permits, 'Empty'));
  await mkdir(path.join(root, '2260970 - Archived', 'היתרים'), { recursive: true });
  const write = async (file, data) => {
    await writeFile(file, data);
    await utimes(file, new Date(0), new Date(0));
  };
  await write(path.join(company, 'Existing.PDF'), '%PDF-1.7\nold');
  await write(path.join(company, 'Ignored.jpg'), 'not PDF');
  await write(path.join(permits, 'Loose.pdf'), '%PDF-1.7\nloose');
  const calls = [];
  const api = {
    async request(operation, data = {}) {
      calls.push({ operation, ...data });
      if (operation === 'projects') return { projects: [{ project_id: 'active', order_number: '2260969' }] };
      if (operation === 'prepare') return { uploadUrl: 'test' };
      return {};
    },
    async upload(_url, bytes) { assert.match(String(bytes), /^%PDF-/); },
  };

  const initial = await syncProjectFolders({ roots: [root] }, {}, api);
  assert.deepEqual(calls.filter(call => call.operation === 'publish').map(call => ({
    complete: call.complete, files: call.files.map(file => file.relative),
    companies: call.companies.sort(),
  })), [{ complete: true, files: ['חברת החשמל/Existing.PDF'], companies: ['Empty', 'חברת החשמל'] }]);
  calls.length = 0;
  await syncProjectFolders({ roots: [root] }, initial.state, api);
  assert.deepEqual(calls.map(call => call.operation), ['projects']);

  await write(path.join(company, 'Nested', 'New.pdf'), '%PDF-1.7\nnew');
  await write(path.join(company, 'Existing.PDF'), '%PDF-1.7\nupdated contents');
  calls.length = 0;
  await syncProjectFolders({ roots: [root] }, initial.state, api);
  const [update] = calls.filter(call => call.operation === 'publish');
  assert.equal(update.complete, false);
  assert.deepEqual(update.files.map(file => file.relative).sort(), ['חברת החשמל/Existing.PDF', 'חברת החשמל/Nested/New.pdf']);
  assert.equal(calls.some(call => call.projectId === 'archived'), false);

  await mkdir(path.join(root, '2260969 - Duplicate'));
  assert.equal((await discoverLinkedFolders([root], new Set(['2260969']))).size, 0);
});

test('the worker sends bytes only to the expected signed Supabase permit path', async () => {
  const requests = [];
  const api = createPermitSyncApi('https://example.supabase.co/functions/v1/project-permit-sync', 'token',
    async (url, options) => { requests.push({ url: String(url), options }); return new Response('{}'); });
  await assert.rejects(api.upload('https://different.example/storage/v1/object/upload/sign/project-permits/a', Buffer.from('test')));
  await assert.rejects(api.upload('https://example.supabase.co/storage/v1/object/upload/sign/another-bucket/a', Buffer.from('test')));
  await api.upload('https://example.supabase.co/storage/v1/object/upload/sign/project-permits/a', Buffer.from('test'));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].options.method, 'PUT');
  assert.equal(requests[0].options.redirect, 'error');
  assert.deepEqual(requests[0].options.headers, { 'Content-Type': 'application/pdf' });
});
