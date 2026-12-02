import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { createPettyCashWorkbook } from './export.js';
import { hePettyCash, enPettyCash, elPettyCash, pettyCashTranslator } from './translations.js';
import { heTranslations, enTranslations, elTranslations } from '../language/resources.js';
import { EXPENSE_CATEGORIES } from './model.js';

const rows = [
  {
    id: 'id-a',
    user_id: 'user-a',
    employee_name: '=Unchanged Name',
    expense_date: '2026-11-30',
    amount_agorot: 29,
    description: '=HYPERLINK("https://example.com")',
    category: 'parking',
    status: 'pending',
    original_name: 'קבלה.pdf',
  },
  {
    id: 'id-b',
    user_id: 'user-a',
    employee_name: '=Unchanged Name',
    expense_date: '2026-11-28',
    amount_agorot: 10001,
    description: 'Parking',
    category: 'work',
    status: 'reimbursed',
    reimbursed_at: '2026-12-01T10:00:00Z',
    original_name: 'receipt.pdf',
  },
  {
    id: 'id-c',
    user_id: 'user-b',
    employee_name: 'Alex',
    expense_date: '2026-11-27',
    amount_agorot: 2010,
    description: 'Travel',
    category: 'travel',
    status: 'pending',
    original_name: 'receipt.jpg',
  },
];
test('all feature translations are complete, connected, and preserve interpolation', () => {
  for (const [language, dictionary, resources] of [
    ['he', hePettyCash, heTranslations],
    ['en', enPettyCash, enTranslations],
    ['el', elPettyCash, elTranslations],
  ]) {
    assert.deepEqual(Object.keys(dictionary), Object.keys(hePettyCash));
    for (const [key, value] of Object.entries(dictionary)) {
      assert.equal(resources[key], value, `${language}: ${key}`);
      assert.ok(value.trim());
      assert.deepEqual(value.match(/{{\w+}}/g), hePettyCash[key].match(/{{\w+}}/g));
      if (language !== 'he') assert.doesNotMatch(value, /[\u0590-\u05ff]/);
    }
  }
});
for (const language of ['he', 'en', 'el'])
  test(`saved Excel preserves money, dates, private links, summaries and RTL in ${language}`, async () => {
    const t = pettyCashTranslator(language);
    const workbook = await createPettyCashWorkbook({
      rows,
      month: '2026-11',
      language,
      origin: 'https://maya.example',
      now: new Date('2026-12-01T10:00:00Z'),
    });
    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(await workbook.xlsx.writeBuffer());
    const summary = loaded.worksheets[0];
    const detail = loaded.getWorksheet(t('pettyCash.details'));
    assert.equal(summary.name, '11.26');
    assert.equal(summary.views[0].rightToLeft, language === 'he');
    assert.equal(summary.views[0].xSplit, 1);
    assert.equal(summary.columnCount, 3);
    assert.equal(detail.columnCount, 7);
    const personColumn = summary.getRow(4).values.indexOf(rows[0].employee_name);
    const otherColumn = summary.getRow(4).values.indexOf('Alex');
    assert.deepEqual(
      EXPENSE_CATEGORIES.map((_, index) => summary.getCell(index + 5, 1).value),
      EXPENSE_CATEGORIES.map((key) => t(`pettyCash.category.${key}`)),
    );
    assert.equal(summary.getCell(11, personColumn).result, 0.29);
    assert.equal(summary.getCell(8, personColumn).result, 100.01);
    assert.equal(summary.getCell(12, otherColumn).result, 20.1);
    assert.equal(summary.getCell(20, personColumn).result, 100.3);
    assert.equal(summary.getCell(20, otherColumn).result, 20.1);
    assert.equal(summary.getCell(20, personColumn).fill.fgColor.argb, 'FFFFFF00');
    assert.ok(summary.getCell(11, personColumn).formula.startsWith('SUMIF('));
    assert.ok(summary.getCell(20, personColumn).formula.startsWith('SUM('));
    assert.equal(detail.getCell('E8').result, 120.4);
    let receipt;
    detail.eachRow((row) => {
      if (row.getCell(4).value === rows[0].description) receipt = row;
    });
    assert.ok(receipt);
    assert.equal(receipt.getCell(5).value, 0.29);
    assert.equal(receipt.getCell(3).value, t('pettyCash.category.parking'));
    assert.equal(receipt.getCell(1).value, rows[0].employee_name);
    assert.equal(receipt.getCell(2).value.toISOString().slice(0, 10), '2026-11-30');
    assert.equal(
      receipt.getCell(7).value.hyperlink,
      'https://maya.example/app/petty-cash?receipt=id-a',
    );
    assert.ok(receipt.getCell(6).value.includes('קבלה.pdf'));
    assert.equal(JSON.stringify(receipt.getCell(7).value).includes('token'), false);
    const exportedValues = JSON.stringify(loaded.worksheets.map((sheet) => sheet.getSheetValues()));
    for (const key of ['pending', 'reimbursed', 'status', 'reimbursedAt']) {
      assert.equal(exportedValues.includes(t(`pettyCash.${key}`)), false);
    }
  });
test('a large employee month uses bounded formulas rather than exceeding Excel argument limits', async () => {
  const large = Array.from({ length: 1100 }, (_, index) => ({ ...rows[0], id: `id-${index}` }));
  const workbook = await createPettyCashWorkbook({
    rows: large,
    month: '2026-11',
    language: 'en',
    origin: 'https://maya.example',
  });
  const cell = workbook.worksheets[0].getCell('B20');
  assert.equal(cell.result, 319);
  assert.ok(cell.formula.length < 100);
  assert.ok(workbook.worksheets[0].getCell('B11').formula.length < 140);
});

test('legacy unclassified receipts and duplicate employee names retain every amount in separate columns', async () => {
  const inputs = [
    { ...rows[0], employee_name: 'Same', category: null },
    { ...rows[2], employee_name: 'Same', category: 'unknown' },
  ];
  const workbook = await createPettyCashWorkbook({
    rows: inputs,
    month: '2026-11',
    language: 'en',
    origin: 'https://maya.example',
  });
  const summary = workbook.worksheets[0];
  assert.equal(summary.getCell('B4').value, 'Same');
  assert.equal(summary.getCell('C4').value, 'Same');
  assert.equal(summary.getCell('A20').value, 'Uncategorized');
  assert.equal(summary.getCell('B20').result, 0.29);
  assert.equal(summary.getCell('C20').result, 20.1);
  assert.equal(summary.getCell('B21').result, 0.29);
  assert.equal(summary.getCell('C21').result, 20.1);
  assert.notEqual(summary.getCell('B20').formula, summary.getCell('C20').formula);
});
