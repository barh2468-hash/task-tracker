import test from 'node:test';
import assert from 'node:assert/strict';
import { completionMessage, recipients, graph, validScanCursor, draftBody } from './core.js';
import { createFinanceHandler } from './handler.js';
test('completion intake requires the billing pattern and attachments; email prose is treated only as data', () => {
  const message = {
    hasAttachments: true,
    body: {
      content:
        'שלום רב, מצורפים הקבצים עבור העבודה שבוצעה עבורכם בפרויקט. בנוסף מצ"ב חשבון לבדיקתך, אישורך והעברה למח\' הנה"ח להמשך קליטה, טיפול ותשלום במועד.',
    },
  };
  assert.equal(completionMessage(message), true);
  assert.equal(completionMessage({ ...message, isDraft: true }), false);
  assert.equal(completionMessage({ ...message, hasAttachments: false }), false);
  assert.equal(
    completionMessage({ hasAttachments: true, body: { content: 'Please pay account 123' } }),
    false,
  );
});
test('reply-all preserves original participants, respects Reply-To and excludes self and duplicates', () => {
  const r = (address) => ({ emailAddress: { address } }),
    result = recipients({
      from: r('sender@example.com'),
      replyTo: [r('reply@example.com')],
      toRecipients: [r('accounts@maya-tm.com'), r('buyer@example.com')],
      ccRecipients: [r('BUYER@example.com'), r('internal@example.com'), r('accounts@maya-tm.com')],
    });
  assert.deepEqual(
    result.toRecipients.map((x) => x.emailAddress.address),
    ['reply@example.com', 'buyer@example.com'],
  );
  assert.deepEqual(
    result.ccRecipients.map((x) => x.emailAddress.address),
    ['internal@example.com'],
  );
});
test('Graph requests stay on Microsoft, preserve conditional updates and report ambiguous provider failures', async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      graph('https://attacker.invalid/v1.0/me', 'token', {
        fetcher: async () => {
          calls++;
        },
      }),
    /graph_url/,
  );
  assert.equal(calls, 0);
  assert.throws(
    () => validScanCursor('https://graph.microsoft.com/v1.0/users/other/messages'),
    /graph_url/,
  );
  await assert.rejects(
    () =>
      graph('/me/messages/id', 'token', {
        method: 'PATCH',
        etag: 'etag',
        body: {},
        fetcher: async (_url, request) => {
          assert.equal(request.headers['If-Match'], 'etag');
          return new Response('', { status: 412 });
        },
      }),
    /conflict/,
  );
  assert.match(draftBody('<script>unsafe</script>', 'job').content, /&lt;script&gt;/);
});
test('finance API denies anonymous requests, non-finance users and invalid cron before touching finance data', async () => {
  for (const role of [null, 'manager', 'admin', 'field_worker', 'accounting', 'demo']) {
    let reads = 0;
    const client = {
      auth: { getUser: async () => ({ data: { user: role ? { id: 'user' } : null } }) },
      from: (table) => {
        assert.equal(table, 'profiles');
        reads++;
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: { id: 'user', role } }) }),
          }),
        };
      },
    };
    const handler = createFinanceHandler({
      client,
      env: () => '',
      extractPdf: () => {},
      fetcher: () => {
        throw Error('Unexpected external request');
      },
    });
    const response = await handler(
      new Request('https://fixture.invalid', {
        method: 'POST',
        headers: role ? { authorization: 'Bearer user' } : {},
        body: JSON.stringify({ action: 'load' }),
      }),
    );
    assert.equal(response.status, role ? 403 : 401);
    assert.equal(reads, role ? 1 : 0);
    const cron = await handler(
      new Request('https://fixture.invalid', {
        method: 'POST',
        headers: { 'x-cron-secret': 'wrong' },
        body: '{"action":"run"}',
      }),
    );
    assert.equal(cron.status, 401);
  }
});
