import { localeForLanguage } from '../language/locale.js';
import { pettyCashTranslator } from './translations.js';
import { receiptArchivePath, summarizeReceipts } from './model.js';

export async function createPettyCashWorkbook({ rows, month, language, origin, now = new Date() }) {
  rows = [...rows].sort(
    (a, b) =>
      a.user_id.localeCompare(b.user_id) ||
      a.expense_date.localeCompare(b.expense_date) ||
      a.id.localeCompare(b.id),
  );
  const t = pettyCashTranslator(language);
  const module = await import('exceljs');
  const ExcelJS = module.default || module;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MAYA';
  workbook.created = now;
  workbook.calcProperties.fullCalcOnLoad = true;
  const dateFormat = 'dd/mm/yyyy';
  const moneyFormat = '#,##0.00 "₪"';
  function sheet(key, headers, widths) {
    const result = workbook.addWorksheet(t(`pettyCash.${key}`), {
      views: [{ rightToLeft: language === 'he', state: 'frozen', ySplit: 4 }],
    });
    widths.forEach((width, index) => {
      result.getColumn(index + 1).width = width;
    });
    result.mergeCells(1, 1, 1, headers.length);
    result.getCell('A1').value = t('pettyCash.title');
    result.getRow(1).height = 32;
    result.getRow(1).font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
    result.getCell('A1').fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0B2B53' },
    };
    result.mergeCells(2, 1, 2, headers.length);
    result.getCell('A2').value = t('pettyCash.exportContext', {
      month,
      date: now.toLocaleString(localeForLanguage(language), { timeZone: 'Asia/Jerusalem' }),
    });
    result.mergeCells(3, 1, 3, headers.length);
    result.getCell('A3').value = t('pettyCash.exportLinks');
    result.getRow(3).height = 32;
    result.getRow(4).values = headers.map((key) => t(`pettyCash.${key}`));
    result.getRow(4).height = 30;
    result.getRow(4).eachCell((cell) => {
      cell.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2B53' } };
    });
    return result;
  }
  const summary = sheet('summary', ['employee', 'receiptCount', 'total'], [32, 18, 23]);
  const detail = sheet(
    'details',
    ['employee', 'date', 'description', 'amount', 'receiptFile', 'receiptLink'],
    [32, 18, 48, 23, 55, 28],
  );
  for (const row of rows) {
    const link = new URL('/app/petty-cash', origin);
    link.searchParams.set('receipt', row.id);
    detail.addRow([
      row.employee_name || t('pettyCash.unknownEmployee'),
      new Date(`${row.expense_date}T00:00:00Z`),
      row.description,
      row.amount_agorot / 100,
      receiptArchivePath(row),
      { text: t('pettyCash.view'), hyperlink: link.href },
    ]);
  }
  const employeeTotals = summarizeReceipts(rows);
  for (const person of employeeTotals) {
    const detailRows = rows.flatMap((row, index) =>
      row.user_id === person.user_id ? [index + 5] : [],
    );
    const first = detailRows[0],
      last = detailRows.at(-1);
    const amounts = `'${detail.name}'!D${first}:D${last}`;
    summary.addRow([
      person.employee_name || t('pettyCash.unknownEmployee'),
      person.count,
      { formula: `SUM(${amounts})`, result: person.total / 100 },
    ]);
  }
  for (const [tab, moneyColumns] of [
    [summary, [3]],
    [detail, [4]],
  ]) {
    tab.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: Math.max(4, tab.rowCount), column: tab.columnCount },
    };
    const lastDataRow = tab.rowCount;
    const total = tab.addRow([t('pettyCash.total')]);
    for (const column of moneyColumns) {
      const letter = tab.getColumn(column).letter;
      total.getCell(column).value =
        lastDataRow >= 5
          ? {
              formula: `SUM(${letter}5:${letter}${lastDataRow})`,
              result: rows.reduce((sum, row) => sum + row.amount_agorot, 0) / 100,
            }
          : 0;
      tab.getColumn(column).numFmt = moneyFormat;
    }
    tab.eachRow((row, index) => {
      row.alignment = {
        horizontal: language === 'he' ? 'right' : 'left',
        vertical: 'middle',
        wrapText: true,
      };
      if (index > 4) {
        row.font = { name: 'Arial', size: 11, bold: index === tab.rowCount };
        row.height = 40;
      }
    });
    tab.pageSetup = {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '1:4',
    };
  }
  detail.getColumn(2).numFmt = dateFormat;
  return workbook;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportPettyCash({ bundle, downloadReceipt, ...options }) {
  const t = pettyCashTranslator(options.language);
  const workbook = await createPettyCashWorkbook(options);
  const buffer = await workbook.xlsx.writeBuffer();
  const name = t('pettyCash.exportName', { month: options.month });
  if (!bundle) {
    downloadBlob(
      new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      `${name}.xlsx`,
    );
    return;
  }
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  zip.file(`${name}.xlsx`, buffer);
  // Bound concurrency and download one receipt at a time to avoid overwhelming mobile connections.
  for (const row of options.rows)
    zip.file(receiptArchivePath(row), await (await downloadReceipt(row)).arrayBuffer());
  downloadBlob(await zip.generateAsync({ type: 'blob' }), `${name}.zip`);
}
