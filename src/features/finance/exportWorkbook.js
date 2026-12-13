import { balance, paidAmount, status, localClock } from './model.js';
export async function exportFinanceWorkbook(records, language, t) {
  const ExcelJS = (await import('exceljs')).default,
    workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(t('finance.excelSheet'), {
    views: [{ rightToLeft: language === 'he', state: 'frozen', ySplit: 5 }],
  });
  sheet.getColumn(1).width = 2;
  const columns = [
    'client',
    'project',
    'number',
    'issuedOn',
    'dueOn',
    'expectedOn',
    'amount',
    'paidAmount',
    'balance',
    'filter',
    'notes',
  ];
  sheet.getCell('B2').value = t('finance.excelTitle');
  sheet.getCell('B2').font = { name: 'Helvetica Neue', size: 14, bold: true };
  sheet.getCell('B3').value = t('finance.excelSheet');
  columns.forEach((key, index) => {
    const cell = sheet.getCell(5, index + 2);
    cell.value = t(`finance.${key}`);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF4' } };
    cell.font = { name: 'Helvetica Neue', size: 10, bold: true };
    sheet.getColumn(index + 2).width = ['project', 'notes'].includes(key) ? 35 : 20;
  });
  for (let c = 2; c <= columns.length + 1; c++)
    sheet.getCell(2, c).border = { bottom: { style: 'thin', color: { argb: 'FFACB8C6' } } };
  records.forEach((record, index) => {
    const values = [
      record.client,
      record.project,
      record.number,
      ...['issuedOn', 'dueOn', 'expectedOn'].map((key) =>
        record[key] ? new Date(`${record[key]}T12:00:00Z`) : null,
      ),
      record.amount / 100,
      paidAmount(record) / 100,
      balance(record) / 100,
      t(`finance.${status(record)}`),
      record.notes || '',
    ];
    values.forEach((value, c) => {
      const cell = sheet.getCell(index + 6, c + 2);
      cell.value = value;
      cell.font = {
        name: 'Helvetica Neue',
        size: 10,
        color: { argb: balance(record) ? 'FFC62828' : 'FF000000' },
      };
      cell.alignment = { vertical: 'middle', wrapText: true };
      if (c >= 6 && c <= 8) cell.numFmt = '#,##0.00';
      if (c >= 3 && c <= 5) cell.numFmt = 'dd/mm/yyyy';
    });
  });
  sheet.autoFilter = {
    from: { row: 5, column: 2 },
    to: { row: Math.max(5, records.length + 5), column: columns.length + 1 },
  };
  const bytes = await workbook.xlsx.writeBuffer(),
    url = URL.createObjectURL(
      new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    ),
    link = document.createElement('a');
  link.href = url;
  link.download = t('finance.excelFile', { date: localClock().date });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
