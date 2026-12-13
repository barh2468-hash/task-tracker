import { parseMoney, validDate, addDays } from './model.js';
export function accountDate(raw) {
  const match = String(raw).match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/);
  if (!match) return '';
  const result = `${match[3].length === 2 ? `20${match[3]}` : match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  return validDate(result) ? result : '';
}
export function pdfLines(items) {
  const lines = [];
  for (const item of items.filter((row) => row.str?.trim())) {
    const y = item.transform[5];
    let line = lines.find((row) => Math.abs(row.y - y) < 3);
    if (!line) {
      line = { y, items: [] };
      lines.push(line);
    }
    line.items.push(item);
  }
  return lines
    .sort((a, b) => b.y - a.y)
    .map((line) =>
      line.items
        .sort((a, b) => b.transform[4] - a.transform[4])
        .map((item) => item.str)
        .join(' ')
        .replace(/[\u200e\u200f\u202a-\u202e]/g, '')
        .trim(),
    );
}
export function parseAccountLines(lines) {
  const find = (pattern) => lines.find((line) => pattern.test(line)) || '';
  const invoiceLine = find(/חשבון\s*עסקה|חשבונית\s*(?:מס|עסקה)/);
  const number = invoiceLine.match(/\b\d{4,12}\b/)?.[0] || '';
  const client = find(/לכבוד/)
    .replace(/^.*?לכבוד\s*:?\s*/, '')
    .replace(/\s*:?תאריך.*$/, '')
    .trim();
  const issuedOn = accountDate(find(/תאריך/));
  const dueLine = find(/תאריך\s*(?:תשלום|פירעון)/),
    termsLine = find(/תנאי\s*תשלום/);
  const terms = termsLine.replace(/^.*?תנאי\s*תשלום\s*:?\s*/, '').trim();
  const amountLine = find(/סך\s*(?:הכול|הכל)\s*לתשלום|סה.?כ\s*לתשלום/);
  let amount = 0;
  try {
    amount = parseMoney(amountLine.match(/[\d,]+\.\d{2}|[\d,]+/)?.[0]);
  } catch {
    /* requires review */
  }
  let dueOn = accountDate(dueLine),
    calculatedDue = false;
  const days = terms.match(/שוטף\s*\+\s*(\d{1,3})/);
  if (!dueOn && issuedOn && days && Number(days[1]) <= 365) {
    const end = new Date(`${issuedOn}T12:00:00Z`);
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    dueOn = addDays(end.toISOString().slice(0, 10), Number(days[1]));
    calculatedDue = true;
  }
  const project = find(/פרויקט/)
    .replace(/^.*?פרויקט\s*/, '')
    .replace(/\s*ע["״]?ס\s*הזמנות.*$/, '')
    .trim();
  return {
    number,
    client,
    issuedOn,
    dueOn,
    expectedOn: dueOn,
    terms,
    project,
    amount,
    calculatedDue,
    recognized: !!invoiceLine,
  };
}
