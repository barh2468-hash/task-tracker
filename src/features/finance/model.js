export const MAILBOX = 'accounts@maya-tm.com';
export const TIME_ZONE = 'Asia/Hebron';
export const fail = (code) => {
  throw Object.assign(new Error(code), { code });
};
export const normalize = (value) =>
  String(value || '')
    .normalize('NFKC')
    .trim()
    .toLowerCase();
export const validDate = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value || '') &&
  Number.isFinite(Date.parse(`${value}T12:00:00Z`)) &&
  new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
export function addDays(value, days) {
  if (!validDate(value)) fail('date');
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function localClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const p = (key) => parts.find((part) => part.type === key).value;
  return { date: `${p('year')}-${p('month')}-${p('day')}`, hour: Number(p('hour')) };
}
export function parseMoney(value) {
  const text = String(value ?? '')
    .trim()
    .replace(/[₪,\s]/g, '');
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(text)) fail('amount');
  const [whole, fraction = ''] = text.split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 100_000_000_000) fail('amount');
  return amount;
}
export function paidAmount(record) {
  return (
    (record.openingPaid || 0) + (record.payments || []).reduce((sum, row) => sum + row.amount, 0)
  );
}
export function balance(record) {
  return Math.max(0, record.amount - paidAmount(record));
}
export function status(record) {
  return !balance(record) ? 'paid' : paidAmount(record) ? 'partial' : 'open';
}
export function aging(record, asOf = localClock().date) {
  if (!balance(record)) return 'paid';
  if (!validDate(record.dueOn)) return 'unknown';
  const days = Math.round(
    (Date.parse(`${asOf}T12:00:00Z`) - Date.parse(`${record.dueOn}T12:00:00Z`)) / 86400000,
  );
  return days <= 0
    ? 'current'
    : days <= 30
      ? '1_30'
      : days <= 60
        ? '31_60'
        : days <= 90
          ? '61_90'
          : '90_plus';
}
export function reminderDate(record, date = localClock().date) {
  if (!balance(record) || !record.number || !record.documentId || !validDate(record.dueOn))
    return '';
  let first = addDays(record.dueOn, -2);
  const weekday = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();
  if (weekday(first) === 5) first = addDays(first, -1);
  if (weekday(first) === 6) first = addDays(first, -2);
  if (date === first || (date > record.dueOn && [0, 4].includes(weekday(date)))) return date;
  return '';
}
export const initialState = () => ({ version: 1, records: [], documents: [], imports: [] });
const text = (value, max = 200) =>
  String(value || '')
    .trim()
    .slice(0, max);
export function validateRecord(input) {
  const client = String(input.client || '').slice(0, 200),
    amount = input.amount;
  if (!client.trim() || !Number.isSafeInteger(amount) || amount <= 0 || amount > 100_000_000_000)
    fail('record');
  for (const field of ['issuedOn', 'dueOn', 'expectedOn'])
    if (input[field] && !validDate(input[field])) fail('date');
  if (!validDate(input.expectedOn || input.dueOn)) fail('date');
  return {
    client,
    project: String(input.project || '').slice(0, 500),
    number: text(input.number, 80),
    issuedOn: input.issuedOn || '',
    dueOn: input.dueOn || '',
    expectedOn: input.expectedOn || input.dueOn,
    amount,
    terms: text(input.terms, 300),
    notes: String(input.notes || '').slice(0, 3000),
  };
}
export function importRows(state, rows, batchName) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 5000) fail('import');
  const records = [...state.records],
    seen = new Map(records.filter((row) => row.sourceKey).map((row) => [row.sourceKey, row]));
  let added = 0,
    skipped = 0;
  for (const raw of rows) {
    const value = validateRecord(raw);
    if (
      !/^excel:2026:[^:]{1,50}:[A-Z]{1,2}\d{1,5}$/.test(raw.sourceKey || '') ||
      !['open', 'paid'].includes(raw.importStatus)
    )
      fail('import');
    const old = seen.get(raw.sourceKey);
    if (old) {
      // Reimporting is harmless; changed source rows cannot overwrite live balances.
      if (
        (old.sourceClient || old.client).trim() !== value.client.trim() ||
        (old.sourceAmount ?? old.amount) !== value.amount
      )
        fail('import_conflict');
      // Restore source spacing only when nobody has edited the imported name.
      if (old.client === (old.sourceClient || old.client) && old.client !== value.client) {
        const restored = { ...old, client: value.client, sourceClient: value.client };
        records[records.findIndex((row) => row.id === old.id)] = restored;
        seen.set(raw.sourceKey, restored);
      }
      skipped++;
      continue;
    }
    const record = {
      ...value,
      id: crypto.randomUUID(),
      openingPaid: raw.importStatus === 'paid' ? value.amount : 0,
      payments: [],
      source: 'excel',
      sourceKey: raw.sourceKey,
      sourceClient: value.client,
      sourceAmount: value.amount,
      documentId: '',
      updatedAt: new Date().toISOString(),
    };
    records.push(record);
    seen.set(raw.sourceKey, record);
    added++;
  }
  if (records.length > 10000) fail('limit');
  return {
    state: {
      ...state,
      records,
      imports: added
        ? [
            ...state.imports,
            { name: text(batchName), count: added, at: new Date().toISOString() },
          ].slice(-50)
        : state.imports,
    },
    added,
    skipped,
  };
}
export function saveRecord(state, input) {
  const value = validateRecord(input),
    old = state.records.find((row) => row.id === input.id);
  if (input.id && !old) fail('not_found');
  if (
    value.number &&
    state.records.some(
      (row) => row.id !== input.id && normalize(row.number) === normalize(value.number),
    )
  )
    fail('duplicate');
  if (old && value.amount < paidAmount(old)) fail('overpayment');
  const record = {
    ...(old || {
      id: crypto.randomUUID(),
      openingPaid: 0,
      payments: [],
      source: 'manual',
      sourceKey: '',
      documentId: '',
    }),
    ...value,
    updatedAt: new Date().toISOString(),
  };
  return {
    ...state,
    records: old
      ? state.records.map((row) => (row.id === old.id ? record : row))
      : [...state.records, record],
  };
}
export function addPayment(state, recordId, input) {
  const record = state.records.find((row) => row.id === recordId);
  if (!record) fail('not_found');
  if (!/^[\da-f-]{36}$/i.test(input.requestId || '')) fail('payment');
  if (record.payments.some((row) => row.requestId === input.requestId)) return state;
  if (!validDate(input.date) || !Number.isSafeInteger(input.amount) || input.amount <= 0)
    fail('payment');
  if (input.amount > balance(record)) fail('overpayment');
  const payment = {
    id: crypto.randomUUID(),
    requestId: input.requestId,
    amount: input.amount,
    date: input.date,
    reference: text(input.reference, 250),
    note: text(input.note, 1000),
    enteredAt: new Date().toISOString(),
  };
  return {
    ...state,
    records: state.records.map((row) =>
      row.id === recordId
        ? { ...row, payments: [...row.payments, payment], updatedAt: new Date().toISOString() }
        : row,
    ),
  };
}
export function linkDocument(state, documentId, input) {
  const document = state.documents.find((row) => row.id === documentId);
  if (!document || document.status !== 'pending') fail('not_found');
  const duplicate = state.records.find(
    (row) => input.number && normalize(row.number) === normalize(input.number),
  );
  if (duplicate && duplicate.id !== input.id) fail('duplicate');
  const old = state.records.find((row) => row.id === input.id);
  if (old?.documentId && old.documentId !== documentId) fail('duplicate');
  const next = saveRecord(state, input),
    record = input.id ? next.records.find((row) => row.id === input.id) : next.records.at(-1);
  return {
    ...next,
    records: next.records.map((row) => (row.id === record.id ? { ...row, documentId } : row)),
    documents: next.documents.map((row) =>
      row.id === documentId ? { ...row, status: 'linked', recordId: record.id } : row,
    ),
  };
}
export function suggestedMatches(state, document) {
  const e = document.extracted || {};
  return state.records.filter(
    (row) =>
      (e.number && normalize(row.number) === normalize(e.number)) ||
      (!row.number &&
        row.amount === e.amount &&
        (normalize(row.client).includes(normalize(e.client)) ||
          normalize(e.client).includes(normalize(row.client))) &&
        e.client),
  );
}
