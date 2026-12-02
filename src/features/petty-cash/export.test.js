import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { createPettyCashWorkbook } from './export.js';
import { hePettyCash, enPettyCash, elPettyCash, pettyCashTranslator } from './translations.js';
import { heTranslations, enTranslations, elTranslations } from '../language/resources.js';

const rows = [
  {
    id: 'id-a',
    user_id: 'user-a',
    employee_name: '=Unchanged Name',
    expense_date: '2026-11-30',
    amount_agorot: 29,
    description: '=HYPERLINK("https://example.com")',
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
    const summary = loaded.getWorksheet(t('pettyCash.summary'));
    const detail = loaded.getWorksheet(t('pettyCash.details'));
    assert.equal(summary.views[0].rightToLeft, language === 'he');
    assert.equal(summary.getCell('C5').result, 100.3);
    assert.equal(summary.columnCount, 3);
    assert.equal(detail.columnCount, 6);
    assert.equal(summary.getCell('C7').result, 120.4);
    assert.equal(detail.getCell('D8').result, 120.4);
    assert.ok(summary.getCell('C5').formula.includes('SUM('));
    assert.equal(detail.getCell('D6').value, 0.29);
    assert.equal(detail.getCell('C6').value, rows[0].description);
    assert.equal(detail.getCell('A6').value, rows[0].employee_name);
    assert.equal(detail.getCell('B6').value.toISOString().slice(0, 10), '2026-11-30');
    assert.equal(
      detail.getCell('F6').value.hyperlink,
      'https://maya.example/app/petty-cash?receipt=id-a',
    );
    assert.equal(detail.getCell('E6').value.includes('קבלה.pdf'), true);
    assert.equal(JSON.stringify(detail.getCell('F6').value).includes('token'), false);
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
  const cell = workbook.worksheets[0].getCell('C5');
  assert.equal(cell.result, 319);
  assert.ok(cell.formula.length < 100);
});
