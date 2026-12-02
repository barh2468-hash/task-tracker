import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canUsePettyCash,
  filterReceipts,
  isAccountingRole,
  monthRange,
  parseAmount,
  receiptArchivePath,
  summarizeReceipts,
  todayKey,
  validateReceipt,
} from './model.js';

test('money is parsed as exact agorot and rejects ambiguous or negative values', () => {
  for (const [input, amount] of [
    ['0.01', 1],
    ['12,30', 1230],
    ['0.29', 29],
    ['9999999.99', 999999999],
  ])
    assert.equal(parseAmount(input), amount);
  for (const input of ['', '0', '-1', 'NaN', '1e2', '1,234.56', '1.234', '10000000'])
    assert.equal(parseAmount(input), null);
});
test('monthly boundaries and today respect Israel time and year rollover', () => {
  assert.deepEqual(monthRange('2026-12'), { from: '2026-12-01', to: '2027-01-01' });
  assert.deepEqual(monthRange('2028-02'), { from: '2028-02-01', to: '2028-03-01' });
  assert.throws(() => monthRange('2026-13'));
  assert.equal(todayKey(new Date('2026-12-01T23:30:00Z')), '2026-12-02');
});
test('receipt validation requires a real date, bounded attachment and description', () => {
  const form = {
    expense_date: '2026-01-02',
    amount: '10.29',
    description: 'Parking',
    category: 'parking',
    file: { type: 'application/pdf', size: 2048 },
  };
  assert.equal(validateReceipt(form), null);
  assert.equal(validateReceipt({ ...form, expense_date: '2026-02-30' }), 'pettyCash.error.date');
  assert.equal(validateReceipt({ ...form, expense_date: '2999-01-01' }), 'pettyCash.error.date');
  assert.equal(
    validateReceipt({ ...form, file: { type: 'image/svg+xml', size: 20 } }),
    'pettyCash.error.file',
  );
  assert.equal(
    validateReceipt({ ...form, file: { type: 'image/jpeg', size: 10485761 } }),
    'pettyCash.error.file',
  );
  assert.equal(validateReceipt({ ...form, description: '  ' }), 'pettyCash.error.description');
  assert.equal(validateReceipt({ ...form, file: null }, false), null);
  assert.equal(validateReceipt({ ...form, category: '' }), 'pettyCash.error.category');
  assert.equal(validateReceipt({ ...form, category: 'invalid' }), 'pettyCash.error.category');
});
test('summaries group by identity rather than employee name and preserve source text', () => {
  const rows = [
    { user_id: 'a', employee_name: 'Same', amount_agorot: 10, status: 'pending' },
    { user_id: 'a', employee_name: 'Same', amount_agorot: 20, status: 'reimbursed' },
    { user_id: 'b', employee_name: 'Same', amount_agorot: 31, status: 'pending' },
  ];
  assert.deepEqual(
    summarizeReceipts(rows).map(({ total, pending, reimbursed }) => [total, pending, reimbursed]),
    [
      [30, 10, 20],
      [31, 31, 0],
    ],
  );
  assert.equal(filterReceipts(rows, { employee: 'a', status: 'pending' }).length, 1);
  const path = receiptArchivePath({
    user_id: 'a',
    id: 'receipt-id',
    employee_name: '../employee',
    original_name: '../../file.pdf',
  });
  assert.equal(path.split('/').length, 2);
  assert.equal(path.includes('../'), false);
});
test('accounting visibility excludes ordinary managers, demos, viewers and missing profiles', () => {
  assert.ok(isAccountingRole('accounting'));
  assert.ok(isAccountingRole('accounting_main'));
  assert.equal(isAccountingRole('admin'), false);
  assert.equal(isAccountingRole('manager'), false);
  for (const role of ['demo', 'viewer', 'client', undefined])
    assert.equal(canUsePettyCash(role), false);
});
