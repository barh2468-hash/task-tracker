import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { t, useLanguage } from '../language/LanguageContext.jsx';
import { parseAmount, todayKey } from './model.js';
import PettyCashWorkspace from './PettyCashWorkspace.jsx';

const worker = {
  id: '11111111-1111-4111-8111-111111111111',
  full_name: 'Daniel Cohen',
  role: 'field_worker',
};
const accounting = {
  id: '22222222-2222-4222-8222-222222222222',
  full_name: 'Accounting',
  role: 'accounting',
};
function createPreviewApi() {
  const today = todayKey();
  let rows = [
    {
      id: 'a1',
      user_id: worker.id,
      employee_name: worker.full_name,
      expense_date: today,
      amount_agorot: 4250,
      description: 'Parking',
      category: 'parking',
      status: 'pending',
      original_name: 'parking.png',
      content_type: 'image/png',
    },
    {
      id: 'a2',
      user_id: worker.id,
      employee_name: worker.full_name,
      expense_date: today,
      amount_agorot: 12790,
      description: 'Supplies',
      category: 'office',
      status: 'reimbursed',
      reimbursed_at: new Date().toISOString(),
      original_name: 'supplies.png',
      content_type: 'image/png',
    },
    {
      id: 'a3',
      user_id: '33333333-3333-4333-8333-333333333333',
      employee_name: 'Alex Georgiou',
      expense_date: today,
      amount_agorot: 8800,
      description: 'Travel',
      category: 'travel',
      status: 'pending',
      original_name: 'travel.png',
      content_type: 'image/png',
    },
  ];
  const files = new Map();
  return {
    async list(month, { userId, receiptId } = {}) {
      return rows.filter(
        (row) =>
          (!userId || row.user_id === userId) &&
          (receiptId ? row.id === receiptId : row.expense_date.startsWith(month)),
      );
    },
    async save(form, userId, existing) {
      const row = {
        ...existing,
        id: existing?.id || form.id,
        user_id: userId,
        employee_name: userId === worker.id ? worker.full_name : accounting.full_name,
        expense_date: form.expense_date,
        amount_agorot: parseAmount(form.amount),
        description: form.description,
        category: form.category,
        status: 'pending',
        original_name: existing?.original_name || form.file.name,
        content_type: existing?.content_type || form.file.type,
      };
      if (form.file) files.set(row.id, form.file);
      rows = [...rows.filter((item) => item.id !== row.id), row];
      return row;
    },
    async remove(row) {
      rows = rows.filter((item) => item.id !== row.id);
      files.delete(row.id);
    },
    async download(row) {
      if (files.has(row.id)) return files.get(row.id);
      const response = await fetch('/icon.png');
      if (!response.ok) throw new Error('preview_file_missing');
      return response.blob();
    },
  };
}

export default function LocalPettyCashPreview() {
  useTranslation();
  const { language, setLanguage } = useLanguage();
  const [mode, setMode] = useState('accounting');
  const api = useMemo(createPreviewApi, []);
  const profile = mode === 'accounting' ? accounting : worker;
  return (
    <main className="pettyCashPreviewShell">
      <header className="pettyCashPreviewToolbar">
        <strong>{t('pettyCash.preview')}</strong>
        <label htmlFor="petty-preview-language">
          {t('pettyCash.language')}
          <select
            id="petty-preview-language"
            value={language}
            onChange={(event) => void setLanguage(event.target.value)}
          >
            {['he', 'en', 'el'].map((code) => (
              <option key={code} value={code}>
                {t(`languageName.${code}`)}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor="petty-preview-role">
          {t('pettyCash.viewMode')}
          <select
            id="petty-preview-role"
            value={mode}
            onChange={(event) => setMode(event.target.value)}
          >
            <option value="accounting">{t('הנהלת חשבונות')}</option>
            <option value="worker">{t('pettyCash.mine')}</option>
          </select>
        </label>
      </header>
      <PettyCashWorkspace key={profile.id} profile={profile} api={api} />
    </main>
  );
}
