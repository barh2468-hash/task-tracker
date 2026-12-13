import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  initialState,
  importRows,
  saveRecord,
  addPayment,
  linkDocument,
  parseMoney,
  balance,
  status,
  aging,
  reminderDate,
  localClock,
} from './model.js';
import { readForecastWorkbook } from './importWorkbook.js';
import { parseAccountLines } from './pdfAccount.js';
const row = {
  client: 'Example client',
  project: '',
  number: '',
  amount: 118000,
  expectedOn: '2026-01-20',
  importStatus: 'open',
  sourceKey: 'excel:2026:ינואר:A2',
};
test('Excel import preserves paid history, corrects the year and excludes totals and unknown colors', () => {
  const book = new ExcelJS.Workbook(),
    sheet = book.addWorksheet('פברואר');
  sheet.getCell('A1').value = new Date('2025-02-10T12:00:00Z');
  sheet.getCell('G2').value = 'Original name';
  sheet.getCell('H2').value = { formula: '100+18', result: 118 };
  sheet.getCell('G2').font = { color: { argb: 'FFFF0000' } };
  sheet.getCell('H2').font = { color: { argb: 'FFFF0000' } };
  sheet.getCell('A2').value = 'Paid name';
  sheet.getCell('B2').value = 59;
  sheet.getCell('D2').value = 'Review name';
  sheet.getCell('E2').value = 10;
  sheet.getCell('E2').font = { color: { argb: 'FF00FF00' } };
  sheet.getCell('H9').value = { formula: 'SUM(H2:H8)', result: 118 };
  const result = readForecastWorkbook(book);
  assert.equal(result.rows.length, 3);
  assert.equal(result.warnings.length, 1);
  const open = result.rows.find((r) => r.client === 'Original name');
  assert.equal(open.expectedOn, '2026-02-28');
  assert.equal(open.amount, 11800);
  assert.equal(open.importStatus, 'open');
  const state = importRows(
    initialState(),
    result.rows.filter((r) => r.importStatus !== 'review'),
    'source',
  ).state;
  assert.equal(state.records.length, 2);
  assert.equal(state.records.find((r) => r.client === 'Paid name').payments.length, 0);
  assert.equal(balance(state.records.find((r) => r.client === 'Paid name')), 0);
});
test('reimport is idempotent and cannot overwrite changes or fabricate payment dates', () => {
  const first = importRows(initialState(), [row], 'one');
  assert.equal(first.added, 1);
  const second = importRows(first.state, [row], 'two');
  assert.equal(second.added, 0);
  assert.equal(second.state.records.length, 1);
  assert.throws(
    () => importRows(first.state, [{ ...row, amount: 20000 }], 'changed'),
    /import_conflict/,
  );
  assert.equal(aging(first.state.records[0], '2026-12-13'), 'unknown');
});

test('source names, project names and notes keep their original spacing', () => {
  const imported = importRows(
    initialState(),
    [{ ...row, client: '  Original name  ' }],
    'source',
  ).state;
  assert.equal(imported.records[0].client, '  Original name  ');
  const saved = saveRecord(imported, {
    ...imported.records[0],
    project: ' Project  name ',
    notes: ' note\nsecond line ',
  });
  assert.equal(saved.records[0].project, ' Project  name ');
  assert.equal(saved.records[0].notes, ' note\nsecond line ');
});
test('partial payments use integer agorot, survive retries, stop at full payment and reject overpayment', () => {
  let state = importRows(initialState(), [row], 'one').state,
    id = state.records[0].id;
  const payment = {
    requestId: '11111111-1111-4111-8111-111111111111',
    amount: 18000,
    date: '2026-01-20',
    reference: 'ref',
  };
  state = addPayment(state, id, payment);
  assert.equal(balance(state.records[0]), 100000);
  assert.equal(status(state.records[0]), 'partial');
  state = addPayment(state, id, payment);
  assert.equal(state.records[0].payments.length, 1);
  assert.throws(
    () => addPayment(state, id, { ...payment, requestId: crypto.randomUUID(), amount: 100001 }),
    /overpayment/,
  );
  state = addPayment(state, id, { ...payment, requestId: crypto.randomUUID(), amount: 100000 });
  assert.equal(status(state.records[0]), 'paid');
  assert.equal(
    reminderDate(
      { ...state.records[0], number: '123', documentId: 'd', dueOn: '2026-01-20' },
      '2026-01-22',
    ),
    '',
  );
  assert.equal(parseMoney('0.29'), 29);
  for (const value of ['-1', '0', '1e2', '1.001']) assert.throws(() => parseMoney(value));
});
test('linking a source PDF enriches the existing forecast without duplicating the debt or removing payments', () => {
  let state = importRows(initialState(), [row], 'one').state;
  const old = state.records[0];
  state = addPayment(state, old.id, {
    requestId: crypto.randomUUID(),
    amount: 18000,
    date: '2026-01-20',
  });
  state = { ...state, documents: [{ id: 'doc', status: 'pending', extracted: {} }] };
  state = linkDocument(state, 'doc', { ...old, number: '1000123', dueOn: '2026-01-30' });
  assert.equal(state.records.length, 1);
  assert.equal(balance(state.records[0]), 100000);
  assert.equal(state.records[0].documentId, 'doc');
  assert.equal(aging(state.records[0], '2026-03-02'), '31_60');
  assert.throws(() => saveRecord(state, { ...state.records[0], id: undefined }), /duplicate/);
});
test('reminders run two days before due, move weekend preparation to Thursday, then Sunday/Thursday after due', () => {
  const record = {
    ...row,
    number: '1000123',
    documentId: 'doc',
    dueOn: '2026-12-21',
    payments: [],
  };
  assert.equal(reminderDate(record, '2026-12-17'), '2026-12-17');
  assert.equal(reminderDate(record, '2026-12-19'), '');
  assert.equal(reminderDate(record, '2026-12-21'), '');
  assert.equal(reminderDate(record, '2026-12-24'), '2026-12-24');
  assert.equal(reminderDate(record, '2026-12-27'), '2026-12-27');
  assert.equal(reminderDate(record, '2026-12-25'), '');
  assert.deepEqual(localClock(new Date('2026-12-13T07:00:00Z')), { date: '2026-12-13', hour: 9 });
  assert.deepEqual(localClock(new Date('2026-07-13T06:00:00Z')), { date: '2026-07-13', hour: 9 });
});
test('PDF account parsing respects the explicit due date and the full payable amount rather than work completion percentage', () => {
  const doc = parseAccountLines([
    'לכבוד: Example client תאריך: 10-12-26',
    'חשבון עסקה 1000123 מקור',
    'פרויקט Example project',
    '0.85 1000 850',
    'תנאי תשלום: שוטף + 30 מתאריך חשבון עסקה',
    'תאריך תשלום לקבל: 30-01-27',
    'סך הכול לתשלום 1,003.00 ₪',
  ]);
  assert.equal(doc.number, '1000123');
  assert.equal(doc.client, 'Example client');
  assert.equal(doc.issuedOn, '2026-12-10');
  assert.equal(doc.dueOn, '2027-01-30');
  assert.equal(doc.amount, 100300);
  assert.equal(doc.calculatedDue, false);
});
