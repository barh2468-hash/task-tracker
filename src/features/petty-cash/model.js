import { localeForLanguage } from '../language/locale.js';

export const RECEIPT_BUCKET = 'petty-cash-receipts';
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
export const EXPENSE_CATEGORIES = [
  'phone',
  'meals',
  'office',
  'work',
  'equipment',
  'donation',
  'parking',
  'travel',
  'vehicle',
  'postage',
  'truck',
  'maintenance',
  'clothing',
  'gifts',
  'software',
];
export const receiptCategory = (value) =>
  EXPENSE_CATEGORIES.includes(value) ? value : 'uncategorized';
export const RECEIPT_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
export const isAccountingRole = (role) => ['accounting', 'accounting_main'].includes(role);
export const canUsePettyCash = (role) =>
  ['field_worker', 'drafter', 'manager', 'admin', 'accounting', 'accounting_main'].includes(role);

export function todayKey(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jerusalem',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function monthRange(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('invalid_month');
  const [year, value] = month.split('-').map(Number);
  return {
    from: `${month}-01`,
    to: `${value === 12 ? year + 1 : year}-${String(value === 12 ? 1 : value + 1).padStart(2, '0')}-01`,
  };
}

export function parseAmount(value) {
  const normalized = String(value).trim().replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(normalized)) return null;
  const [units, fraction = ''] = normalized.split('.');
  const amount = Number(units) * 100 + Number(fraction.padEnd(2, '0'));
  return amount > 0 && amount <= 999999999 ? amount : null;
}

export function validateReceipt(
  { amount, expense_date, description, category, file },
  requireFile = true,
) {
  if (parseAmount(amount) === null) return 'pettyCash.error.amount';
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(expense_date) ||
    !Number.isFinite(Date.parse(`${expense_date}T00:00:00Z`)) ||
    new Date(`${expense_date}T00:00:00Z`).toISOString().slice(0, 10) !== expense_date ||
    expense_date > todayKey()
  )
    return 'pettyCash.error.date';
  if (!description.trim() || description.length > 500) return 'pettyCash.error.description';
  if (!EXPENSE_CATEGORIES.includes(category)) return 'pettyCash.error.category';
  if (
    requireFile &&
    (!file || !RECEIPT_TYPES[file.type] || file.size <= 0 || file.size > MAX_RECEIPT_BYTES)
  )
    return 'pettyCash.error.file';
  return null;
}

export function filterReceipts(rows, { employee = '', status = '' } = {}) {
  return rows.filter(
    (row) => (!employee || row.user_id === employee) && (!status || row.status === status),
  );
}

export function summarizeReceipts(rows) {
  const employees = new Map();
  for (const row of rows) {
    const item = employees.get(row.user_id) || {
      user_id: row.user_id,
      employee_name: row.employee_name,
      count: 0,
      total: 0,
      pending: 0,
      reimbursed: 0,
    };
    item.count++;
    item.total += row.amount_agorot;
    item[row.status] += row.amount_agorot;
    employees.set(row.user_id, item);
  }
  return [...employees.values()];
}

export function formatMoney(agorot, language) {
  return new Intl.NumberFormat(localeForLanguage(language), {
    style: 'currency',
    currency: 'ILS',
  }).format(agorot / 100);
}

export function formatExpenseDate(date, language) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(localeForLanguage(language), {
    timeZone: 'Asia/Jerusalem',
  });
}

export function receiptArchivePath(row) {
  const clean = (value) =>
    Array.from(String(value), (char) => (char.charCodeAt(0) < 32 ? '-' : char)).join('')
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/^\.+/, '')
      .trim()
      .slice(0, 100) || 'receipt';
  return `${clean(row.employee_name)}-${row.user_id}/${row.id}-${clean(row.original_name)}`;
}
