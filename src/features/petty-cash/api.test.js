import test from 'node:test';
import assert from 'node:assert/strict';
import { createPettyCashApi } from './api.js';

test('monthly reads page beyond the server cap, apply scope, and fail instead of returning partial data', async () => {
  const calls = [];
  let fail = false;
  const api = createPettyCashApi({
    from(table) {
      assert.equal(table, 'petty_cash_receipts');
      const call = { filters: [] };
      calls.push(call);
      const query = {
        select() {
          return this;
        },
        order() {
          return this;
        },
        range(from, to) {
          call.range = [from, to];
          return this;
        },
        gte(...args) {
          call.filters.push(['gte', ...args]);
          return this;
        },
        lt(...args) {
          call.filters.push(['lt', ...args]);
          return this;
        },
        eq(...args) {
          call.filters.push(['eq', ...args]);
          return this;
        },
        then(resolve) {
          const offset = call.range[0];
          return Promise.resolve({
            data: Array.from({ length: offset < 1000 ? 500 : 12 }, (_, index) => ({
              id: offset + index,
            })),
            error: fail && offset === 500 ? new Error('network') : null,
          }).then(resolve);
        },
      };
      return query;
    },
  });
  assert.equal((await api.list('2026-12', { userId: 'worker' })).length, 1012);
  assert.deepEqual(
    calls.map((call) => call.range),
    [
      [0, 499],
      [500, 999],
      [1000, 1499],
    ],
  );
  assert.ok(
    calls.every(
      (call) =>
        JSON.stringify(call.filters) ===
        JSON.stringify([
          ['gte', 'expense_date', '2026-12-01'],
          ['lt', 'expense_date', '2027-01-01'],
          ['eq', 'user_id', 'worker'],
        ]),
    ),
  );
  fail = true;
  await assert.rejects(api.list('2026-12'), /network/);
});

test('a lost save response is recovered with the same receipt id and no duplicate upload', async () => {
  const saved = { id: 'stable-id', amount_agorot: 1029 };
  const api = createPettyCashApi({
    from() {
      return {
        select() {
          return this;
        },
        eq(key, id) {
          assert.equal(key, 'id');
          assert.equal(id, saved.id);
          return this;
        },
        async maybeSingle() {
          return { data: saved };
        },
      };
    },
  });
  const result = await api.save(
    {
      id: saved.id,
      expense_date: '2026-01-01',
      amount: '10.29',
      description: 'Parking',
      category: 'parking',
      file: { type: 'image/jpeg', size: 100, name: 'receipt.jpg' },
    },
    'worker',
  );
  assert.equal(result, saved);
});

test('failed metadata save cleans up the uploaded file and preserves the original error', async () => {
  let removed;
  const originalError = new Error('database validation');
  const api = createPettyCashApi({
    from() {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        async maybeSingle() {
          return { data: null };
        },
        insert() {
          return this;
        },
        async single() {
          return { error: originalError };
        },
      };
    },
    storage: {
      from() {
        return {
          async upload() {
            return {};
          },
          async remove(paths) {
            removed = paths;
            return {};
          },
        };
      },
    },
  });
  await assert.rejects(
    api.save(
      {
        id: 'stable-id',
        expense_date: '2026-01-01',
        amount: '10.29',
        description: 'Parking',
        category: 'parking',
        file: { type: 'image/jpeg', size: 100, name: 'receipt.jpg' },
      },
      'worker',
    ),
    (error) => error === originalError,
  );
  assert.deepEqual(removed, ['worker/stable-id/receipt.jpg']);
});
