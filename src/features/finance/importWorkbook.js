import { parseMoney } from './model.js';
const months = [
  'ינואר',
  'פברואר',
  'מרץ',
  'אפריל',
  'מאי',
  'יוני',
  'יולי',
  'אוגוסט',
  'ספטמבר',
  'אוקטובר',
  'נובמבר',
  'דצמבר',
];
export function fontStatus(color) {
  if (!color || color.theme === 1 || color.indexed === 8 || color.indexed === 64) return 'paid';
  if (color.argb) {
    const rgb = color.argb.slice(-6).toUpperCase();
    if (rgb === 'FF0000') return 'open';
    if (['000000', '333A46'].includes(rgb)) return 'paid';
  }
  return 'review';
}
function cellValue(cell) {
  const value = cell.value;
  if (value && typeof value === 'object') {
    if ('formula' in value || 'sharedFormula' in value) return value.result;
    if (value.richText) return value.richText.map((part) => part.text).join('');
    if (value.text) return value.text;
  }
  return value;
}
export function readForecastWorkbook(workbook, year = 2026) {
  if (Number(year) !== 2026) throw Object.assign(new Error('import'), { code: 'import' });
  const rows = [],
    warnings = [];
  for (const sheet of workbook.worksheets) {
    const month = months.indexOf(sheet.name.trim()) + 1;
    if (!month) continue;
    if (sheet.rowCount > 10000) throw Object.assign(new Error('limit'), { code: 'limit' });
    for (const [nameColumn, amountColumn, day] of [
      [1, 2, 10],
      [4, 5, 20],
      [7, 8, 30],
    ]) {
      for (let r = 2; r <= sheet.rowCount; r++) {
        const nameCell = sheet.getCell(r, nameColumn),
          amountCell = sheet.getCell(r, amountColumn);
        const client = cellValue(nameCell),
          number = cellValue(amountCell);
        if (typeof client !== 'string' || !client.trim() || typeof number !== 'number') continue;
        const statuses = [fontStatus(nameCell.font?.color), fontStatus(amountCell.font?.color)];
        const importStatus = statuses.every((value) => value === statuses[0])
          ? statuses[0]
          : 'review';
        let amount;
        try {
          amount = parseMoney(number.toFixed(2));
        } catch {
          warnings.push({ sheet: sheet.name, cell: amountCell.address, code: 'amount' });
          continue;
        }
        const expectedOn = `${year}-${String(month).padStart(2, '0')}-${String(Math.min(day, new Date(Date.UTC(year, month, 0)).getUTCDate())).padStart(2, '0')}`;
        rows.push({
          client,
          project: '',
          number: '',
          issuedOn: '',
          dueOn: '',
          expectedOn,
          amount,
          importStatus,
          sourceKey: `excel:${year}:${sheet.name}:${nameCell.address}`,
          sourceSheet: sheet.name,
          sourceCell: nameCell.address,
        });
        if (importStatus === 'review')
          warnings.push({ sheet: sheet.name, cell: amountCell.address, code: 'color' });
      }
    }
  }
  return { rows, warnings };
}
export async function parseForecastFile(file) {
  if (file.size > 10_000_000) throw Object.assign(new Error('limit'), { code: 'limit' });
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  return readForecastWorkbook(workbook);
}
