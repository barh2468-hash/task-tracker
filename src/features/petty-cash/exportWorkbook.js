import { localeForLanguage } from '../language/locale.js';
import { pettyCashTranslator } from './translations.js';
import {
  EXPENSE_CATEGORIES,
  monthRange,
  receiptArchivePath,
  receiptCategory,
  summarizeReceipts,
} from './model.js';

export async function createPettyCashWorkbook({ rows, month, language, origin, now = new Date() }) {
  monthRange(month);
  const t = pettyCashTranslator(language);
  const collator = new Intl.Collator(localeForLanguage(language));
  const employees = summarizeReceipts(rows).sort(
    (a, b) =>
      collator.compare(a.employee_name || '', b.employee_name || '') ||
      a.user_id.localeCompare(b.user_id),
  );
  const rank = new Map(employees.map((person, index) => [person.user_id, index]));
  rows = [...rows].sort(
    (a, b) =>
      rank.get(a.user_id) - rank.get(b.user_id) ||
      a.expense_date.localeCompare(b.expense_date) ||
      a.id.localeCompare(b.id),
  );
  const module = await import('exceljs');
  const ExcelJS = module.default || module;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MAYA';
  workbook.created = now;
  workbook.calcProperties = { fullCalcOnLoad: true, calcMode: 'auto' };
  const moneyFormat = '#,##0.00;[Red](#,##0.00);""';
  const border = {
    top: { style: 'thin' },
    bottom: { style: 'thin' },
    left: { style: 'thin' },
    right: { style: 'thin' },
  };
  const summaryName = `${month.slice(5)}.${month.slice(2, 4)}`;
  const summary = workbook.addWorksheet(summaryName, {
    views: [
      { rightToLeft: language === 'he', state: 'frozen', xSplit: 1, ySplit: 4, topLeftCell: 'B5' },
    ],
  });
  const detail = workbook.addWorksheet(t('pettyCash.details'), {
    views: [{ rightToLeft: language === 'he', state: 'frozen', ySplit: 4 }],
  });
  const title = t('pettyCash.exportTitle', { month: summaryName });
  summary.getCell('A2').value = t('pettyCash.amount');
  summary.getCell('A3').value = title;
  summary.getCell('A3').font = { name: 'Arial', size: 14, bold: true };
  const lastColumn = Math.max(2, employees.length + 1);
  summary.mergeCells(3, 1, 3, lastColumn);
  summary.getRow(3).height = 28;
  summary.getColumn(1).width = 25;
  summary.getCell('A4').value = t('pettyCash.category');
  const categories = rows.some((row) => receiptCategory(row.category) === 'uncategorized')
    ? [...EXPENSE_CATEGORIES, 'uncategorized']
    : EXPENSE_CATEGORIES;
  categories.forEach((key, index) => {
    summary.getCell(index + 5, 1).value = t(`pettyCash.category.${key}`);
  });
  const totalRow = 5 + categories.length;
  summary.getCell(totalRow, 1).value = t('pettyCash.exportTotal');

  const widths = [32, 18, 28, 48, 23, 55, 28];
  widths.forEach((width, index) => {
    detail.getColumn(index + 1).width = width;
  });
  detail.mergeCells('A1:G1');
  detail.getCell('A1').value = title;
  detail.getRow(1).height = 30;
  detail.mergeCells('A2:G2');
  detail.getCell('A2').value = t('pettyCash.exportContext', {
    month,
    date: now.toLocaleString(localeForLanguage(language), { timeZone: 'Asia/Jerusalem' }),
  });
  detail.mergeCells('A3:G3');
  detail.getCell('A3').value = t('pettyCash.exportLinks');
  detail.getRow(3).height = 32;
  detail.getRow(4).values = [
    'employee',
    'date',
    'category',
    'description',
    'amount',
    'receiptFile',
    'receiptLink',
  ].map((key) => t(`pettyCash.${key}`));
  detail.getRow(4).height = 32;
  const ranges = new Map();
  for (const row of rows) {
    const link = new URL('/app/petty-cash', origin);
    link.searchParams.set('receipt', row.id);
    const added = detail.addRow([
      row.employee_name || t('pettyCash.unknownEmployee'),
      new Date(`${row.expense_date}T00:00:00Z`),
      t(`pettyCash.category.${receiptCategory(row.category)}`),
      row.description,
      row.amount_agorot / 100,
      receiptArchivePath(row),
      { text: t('pettyCash.view'), hyperlink: link.href },
    ]);
    const range = ranges.get(row.user_id) || { first: added.number };
    range.last = added.number;
    ranges.set(row.user_id, range);
  }
  // Each employee's formulas use their own contiguous source rows, so identical names stay separate.
  const detailRef = `'${detail.name.replaceAll("'", "''")}'`;
  employees.forEach((person, index) => {
    const column = index + 2;
    summary.getColumn(column).width = 23;
    summary.getColumn(column).numFmt = moneyFormat;
    summary.getCell(4, column).value = person.employee_name || t('pettyCash.unknownEmployee');
    const { first, last } = ranges.get(person.user_id);
    const categoryTotals = new Map();
    for (let offset = first - 5; offset <= last - 5; offset++) {
      const row = rows[offset],
        key = receiptCategory(row.category);
      categoryTotals.set(key, (categoryTotals.get(key) || 0) + row.amount_agorot);
    }
    categories.forEach((key, categoryIndex) => {
      const rowNumber = categoryIndex + 5;
      summary.getCell(rowNumber, column).value = {
        formula: `SUMIF(${detailRef}!$C$${first}:$C$${last},$A${rowNumber},${detailRef}!$E$${first}:$E$${last})`,
        result: (categoryTotals.get(key) || 0) / 100,
      };
    });
    const letter = summary.getColumn(column).letter;
    summary.getCell(totalRow, column).value = {
      formula: `SUM(${letter}5:${letter}${totalRow - 1})`,
      result: person.total / 100,
    };
  });
  summary.getRow(4).height = 42;
  for (let row = 4; row <= totalRow; row++) {
    summary.getRow(row).height = row === 4 ? 42 : 24;
    for (let column = 1; column <= lastColumn; column++) {
      const cell = summary.getCell(row, column);
      cell.font = { name: 'Arial', size: 11, bold: row === 4 || row === totalRow };
      cell.alignment = {
        horizontal: column === 1 ? (language === 'he' ? 'right' : 'left') : 'center',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = border;
      if (row === totalRow)
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
    }
  }
  if (!rows.length) summary.getCell('B5').value = t('pettyCash.empty');
  detail.autoFilter = { from: 'A4', to: `G${Math.max(4, detail.rowCount)}` };
  const detailLast = detail.rowCount;
  const detailTotal = detail.addRow([t('pettyCash.total')]);
  detailTotal.getCell(5).value = rows.length
    ? {
        formula: `SUM(E5:E${detailLast})`,
        result: rows.reduce((sum, row) => sum + row.amount_agorot, 0) / 100,
      }
    : 0;
  detail.getColumn(2).numFmt = 'dd/mm/yyyy';
  detail.getColumn(5).numFmt = moneyFormat;
  detail.eachRow((row, index) => {
    row.font = {
      name: 'Arial',
      size: 11,
      bold: index === 1 || index === 4 || index === detailTotal.number,
    };
    row.alignment = {
      horizontal: language === 'he' ? 'right' : 'left',
      vertical: 'middle',
      wrapText: true,
    };
    if (index > 4) row.height = 40;
    row.eachCell((cell) => {
      if (index === 4)
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F0F0' } };
    });
  });
  for (const sheet of [summary, detail])
    sheet.pageSetup = {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '1:4',
      ...(sheet === summary ? { printTitlesColumn: 'A:A' } : {}),
    };
  summary.pageSetup.printArea = `A1:${summary.getColumn(lastColumn).letter}${totalRow}`;
  return workbook;
}
