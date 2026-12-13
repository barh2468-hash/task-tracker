import test from 'node:test';
import assert from 'node:assert/strict';
import { createFinanceHandler } from './handler.js';
import { seal } from '../gpr-microsoft/core.js';
const owner = '11111111-1111-4111-8111-111111111111';
const vars = {
  SUPABASE_URL: 'https://fixture.supabase.co',
  M365_TENANT_ID: owner,
  M365_CLIENT_ID: owner,
  M365_CLIENT_SECRET: 'fixture',
  GPR_M365_TOKEN_KEY: btoa('x'.repeat(32)),
  CRON_SECRET: 'fixture-cron',
};
function memory(db) {
  class Query {
    constructor(name) {
      this.name = name;
      this.filters = [];
      this.mode = 'select';
    }
    select() {
      return this;
    }
    order() {
      return this;
    }
    limit() {
      return this;
    }
    eq(key, value) {
      this.filters.push((row) => row[key] === value);
      return this;
    }
    maybeSingle() {
      this.singleMode = true;
      return this;
    }
    single() {
      return this.maybeSingle();
    }
    upsert(value, opts) {
      this.mode = 'upsert';
      this.value = value;
      this.opts = opts;
      return this;
    }
    insert(value) {
      this.mode = 'insert';
      this.value = value;
      return this;
    }
    update(value) {
      this.mode = 'update';
      this.value = value;
      return this;
    }
    delete() {
      this.mode = 'delete';
      return this;
    }
    then(resolve, reject) {
      return Promise.resolve()
        .then(() => {
          db[this.name] ||= [];
          let rows = db[this.name].filter((row) => this.filters.every((fn) => fn(row)));
          if (['insert', 'upsert'].includes(this.mode)) {
            const old =
              this.mode === 'upsert'
                ? db[this.name].find((row) => row.owner_id === this.value.owner_id)
                : null;
            if (old) {
              if (!this.opts?.ignoreDuplicates) Object.assign(old, structuredClone(this.value));
              rows = [old];
            } else {
              const row = {
                id: crypto.randomUUID(),
                status: 'creating',
                created_at: new Date().toISOString(),
                ...structuredClone(this.value),
              };
              db[this.name].push(row);
              rows = [row];
            }
          }
          if (this.mode === 'update')
            rows.forEach((row) => Object.assign(row, structuredClone(this.value)));
          if (this.mode === 'delete')
            db[this.name] = db[this.name].filter((row) => !rows.includes(row));
          return { data: structuredClone(this.singleMode ? rows[0] || null : rows), error: null };
        })
        .then(resolve, reject);
    }
  }
  return {
    auth: { getUser: async () => ({ data: { user: { id: owner } } }) },
    from: (name) => new Query(name),
    rpc: async (name, args) => {
      const row = db.finance_workspaces[0];
      if (name === 'claim_finance_workspace') {
        if (row.lock_token) return { data: [] };
        row.lock_token = args.p_lock;
        return { data: [structuredClone(row)] };
      }
      if (name === 'commit_finance_workspace') {
        if (row.lock_token !== args.p_lock || row.revision !== args.p_revision) return { data: [] };
        row.data = structuredClone(args.p_data);
        row.revision++;
        return { data: [structuredClone(row)] };
      }
      throw Error(name);
    },
  };
}
async function fixture({ ambiguous = false, paid = false, job = true } = {}) {
  const record = {
    id: 'record',
    client: 'Example client',
    project: 'Example',
    number: '1000123',
    amount: 11800,
    openingPaid: paid ? 11800 : 0,
    payments: [],
    issuedOn: '2026-01-01',
    dueOn: '2026-01-30',
    expectedOn: '2026-01-30',
    documentId: 'document',
  };
  const recipient = { emailAddress: { address: 'customer@example.com' } };
  const db = {
    profiles: [{ id: owner, role: 'finance_collections' }],
    finance_workspaces: [
      {
        owner_id: owner,
        revision: 0,
        data: {
          version: 1,
          records: [record],
          documents: [
            {
              id: 'document',
              status: 'linked',
              messageId: 'source',
              recipients: { toRecipients: [recipient], ccRecipients: [] },
            },
          ],
          imports: [],
        },
      },
    ],
    finance_mailbox_connections: [
      {
        owner_id: owner,
        mailbox: 'accounts@maya-tm.com',
        enabled: true,
        drafts_enabled: true,
        config_version: 'version',
        refresh_cipher: await seal('fixture-refresh', vars.GPR_M365_TOKEN_KEY),
      },
    ],
    finance_drafts: job
      ? [
          {
            id: 'job',
            owner_id: owner,
            record_id: 'record',
            scheduled_on: '2026-12-13',
            status: 'draft',
            graph_id: 'draft',
            amount: 11800,
            etag: 'etag',
            body: 'reviewed text',
            recipients: { toRecipients: [recipient], ccRecipients: [] },
            created_at: new Date().toISOString(),
          },
        ]
      : [],
  };
  const calls = [];
  const handler = createFinanceHandler({
    client: memory(db),
    env: (key) => vars[key],
    extractPdf: async () => ({}),
    fetcher: async (url, request) => {
      calls.push({ url, request });
      if (url.includes('/oauth2/v2.0/token'))
        return Response.json({ access_token: 'fixture-token', scope: 'Mail.ReadWrite Mail.Send' });
      if (url.endsWith('/send')) {
        if (ambiguous) throw Error('uncertain network response');
        return new Response(null, { status: 202 });
      }
      if (url.endsWith('/createReplyAll'))
        return Response.json({
          id: 'draft',
          '@odata.etag': 'etag',
          isDraft: true,
          subject: 'Re: example',
        });
      if (url.includes('/me/messages/draft'))
        return Response.json({
          id: 'draft',
          '@odata.etag': 'etag',
          isDraft: true,
          body: { content: 'reviewed text' },
          toRecipients: [recipient],
          ccRecipients: [],
          subject: 'Re: example',
        });
      if (url.includes('/me/messages?')) return Response.json({ value: [] });
      throw Error(`Unexpected request ${url}`);
    },
  });
  return {
    db,
    calls,
    invoke: (action, payload = {}, cron = false) =>
      handler(
        new Request('https://fixture.supabase.co/functions/v1/finance-microsoft', {
          method: 'POST',
          headers: {
            origin: 'http://localhost:5173',
            authorization: 'Bearer fixture',
            ...(cron ? { 'x-cron-secret': 'fixture-cron' } : {}),
          },
          body: JSON.stringify({ action, ...payload }),
        }),
      ),
  };
}
test('a send requires explicit approval and the reviewed live balance; paid accounts cannot be sent', async () => {
  for (const payload of [{}, { explicitApproval: true, approvedBalance: 100 }]) {
    const f = await fixture();
    assert.equal(
      (await f.invoke('send-draft', { id: 'job', etag: 'etag', ...payload })).status,
      409,
    );
    assert.equal(
      f.calls.some((c) => c.url.endsWith('/send')),
      false,
    );
  }
  const paid = await fixture({ paid: true });
  assert.equal(
    (
      await paid.invoke('send-draft', {
        id: 'job',
        etag: 'etag',
        approvedBalance: 11800,
        explicitApproval: true,
      })
    ).status,
    400,
  );
  assert.equal(
    paid.calls.some((c) => c.url.endsWith('/send')),
    false,
  );
});
test('double approval sends the same reviewed draft only once', async () => {
  const f = await fixture(),
    payload = { id: 'job', etag: 'etag', approvedBalance: 11800, explicitApproval: true };
  assert.equal((await f.invoke('send-draft', payload)).status, 200);
  assert.equal((await f.invoke('send-draft', payload)).status, 409);
  assert.equal(f.calls.filter((c) => c.url.endsWith('/send')).length, 1);
  assert.equal(f.db.finance_drafts[0].status, 'sent');
});
test('ambiguous sending stays blocked even if Outlook still reports a draft', async () => {
  const f = await fixture({ ambiguous: true }),
    payload = { id: 'job', etag: 'etag', approvedBalance: 11800, explicitApproval: true };
  assert.equal((await f.invoke('send-draft', payload)).status, 409);
  assert.equal(f.db.finance_drafts[0].status, 'unknown');
  await f.invoke('refresh-draft', { id: 'job' });
  assert.equal(f.db.finance_drafts[0].status, 'unknown');
  assert.equal((await f.invoke('send-draft', payload)).status, 409);
  assert.equal(f.calls.filter((c) => c.url.endsWith('/send')).length, 1);
});
test('repeated draft preparation creates one reply-all draft and never sends it', async () => {
  const f = await fixture({ job: false });
  assert.equal(
    (await f.invoke('prepare-draft', { recordId: 'record', language: 'he' })).status,
    200,
  );
  assert.equal(
    (await f.invoke('prepare-draft', { recordId: 'record', language: 'he' })).status,
    200,
  );
  assert.equal(f.calls.filter((c) => c.url.endsWith('/createReplyAll')).length, 1);
  assert.equal(
    f.calls.some((c) => c.url.endsWith('/send')),
    false,
  );
});
test('scheduled processing scans mail and maintains drafts without sending messages', async () => {
  const f = await fixture();
  assert.equal((await f.invoke('run', {}, true)).status, 200);
  assert.equal(
    f.calls.some((c) => c.url.endsWith('/send')),
    false,
  );
});
