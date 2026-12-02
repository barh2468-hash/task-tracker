import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Download, FileSpreadsheet, Plus, Receipt, RefreshCw, X } from 'lucide-react';
import { t, useLanguage } from '../language/LanguageContext.jsx';
import { localeForLanguage } from '../language/locale.js';
import {
  filterReceipts,
  EXPENSE_CATEGORIES,
  receiptCategory,
  formatExpenseDate,
  formatMoney,
  isAccountingRole,
  summarizeReceipts,
  todayKey,
  validateReceipt,
} from './model.js';
import './petty-cash.css';

function Modal({ title, onClose, busy = false, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="pettyCashDialog"
      aria-labelledby="petty-cash-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <h2 id="petty-cash-dialog-title">{title}</h2>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onClose}
          aria-label={t('pettyCash.close')}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      {children}
    </dialog>
  );
}

function ReceiptForm({ existing, api, userId, onClose, onSaved }) {
  useTranslation();
  const { language } = useLanguage();
  const [form, setForm] = useState(() => ({
    id: crypto.randomUUID(),
    expense_date: existing?.expense_date || todayKey(),
    amount: existing ? (existing.amount_agorot / 100).toFixed(2) : '',
    description: existing?.description || '',
    category: existing?.category || '',
    file: null,
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  async function submit(event) {
    event.preventDefault();
    if (saving.current) return;
    const validation = validateReceipt(form, !existing);
    if (validation) {
      setError(validation);
      return;
    }
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const saved = await api.save(form, userId, existing);
      onSaved(saved);
    } catch {
      setError('pettyCash.error.save');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal title={t(existing ? 'pettyCash.edit' : 'pettyCash.add')} onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="pettyCashForm" aria-busy={busy} noValidate>
        <fieldset disabled={busy}>
          <label htmlFor="petty-date">
            {t('pettyCash.date')}
            <input
              id="petty-date"
              type="date"
              lang={language}
              required
              max={todayKey()}
              value={form.expense_date}
              onChange={(event) => change('expense_date', event.target.value)}
            />
          </label>
          <label htmlFor="petty-amount">
            {t('pettyCash.amount')}
            <input
              id="petty-amount"
              type="text"
              inputMode="decimal"
              required
              dir="ltr"
              value={form.amount}
              onChange={(event) => change('amount', event.target.value)}
            />
          </label>
          <label htmlFor="petty-description">
            {t('pettyCash.description')}
            <textarea
              id="petty-description"
              required
              maxLength={500}
              rows={3}
              value={form.description}
              placeholder={t('pettyCash.descriptionPlaceholder')}
              onChange={(event) => change('description', event.target.value)}
            />
          </label>
          <label htmlFor="petty-category">
            {t('pettyCash.category')}
            <select
              id="petty-category"
              required
              value={form.category}
              onChange={(event) => change('category', event.target.value)}
            >
              <option value="">{t('pettyCash.chooseCategory')}</option>
              {EXPENSE_CATEGORIES.map((key) => (
                <option key={key} value={key}>
                  {t(`pettyCash.category.${key}`)}
                </option>
              ))}
            </select>
          </label>
          {!existing && (
            <label htmlFor="petty-file">
              {t('pettyCash.file')}
              <input
                id="petty-file"
                type="file"
                required
                accept="image/jpeg,image/png,image/webp,application/pdf"
                aria-describedby="petty-file-help"
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    id: crypto.randomUUID(),
                    file: event.target.files?.[0] || null,
                  }))
                }
              />
            </label>
          )}
          <p id="petty-file-help" className="pettyCashMuted">
            {t('pettyCash.fileHelp')}
          </p>
        </fieldset>
        {error && (
          <p className="pettyCashError" role="alert">
            {t(error)}
          </p>
        )}
        <footer>
          <button type="submit" disabled={busy}>
            {t(busy ? 'pettyCash.saving' : 'pettyCash.save')}
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={onClose}>
            {t('pettyCash.cancel')}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function ReceiptViewer({ receipt, blob, onClose }) {
  useTranslation();
  const [url, setUrl] = useState('');
  useEffect(() => {
    const value = URL.createObjectURL(new Blob([blob], { type: receipt.content_type }));
    setUrl(value);
    return () => URL.revokeObjectURL(value);
  }, [blob, receipt.content_type]);
  return (
    <Modal title={t('pettyCash.view')} onClose={onClose}>
      <p className="pettyCashReceiptCaption">{receipt.description}</p>
      {url &&
        (receipt.content_type === 'application/pdf' ? (
          <iframe src={url} title={t('pettyCash.view')} className="pettyCashPreview" />
        ) : (
          <img src={url} alt={receipt.description} className="pettyCashPreview" />
        ))}
      <footer>
        <a className="pettyCashDownload" href={url || undefined} download={receipt.original_name}>
          {t('pettyCash.download')}
        </a>
      </footer>
    </Modal>
  );
}

export default function PettyCashWorkspace({ profile, api, receiptId, canViewAll = false }) {
  useTranslation();
  const { language } = useLanguage();
  const accounting = isAccountingRole(profile.role) || canViewAll;
  const [scope, setScope] = useState(accounting ? 'all' : 'mine');
  const [month, setMonth] = useState(() => todayKey().slice(0, 7));
  const [employee, setEmployee] = useState('');
  const [data, setData] = useState({ key: '', rows: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [form, setForm] = useState(null);
  const [preview, setPreview] = useState(null);
  const [working, setWorking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const actionLock = useRef(false);
  const queryKey = `${month}:${scope}:${profile.id}`;
  const allRows = data.key === queryKey ? data.rows : [];
  const rows = useMemo(() => filterReceipts(allRows, { employee }), [allRows, employee]);
  const summary = useMemo(() => summarizeReceipts(rows), [rows]);
  const employees = useMemo(
    () =>
      summarizeReceipts(allRows).sort((a, b) =>
        a.employee_name.localeCompare(b.employee_name, localeForLanguage(language)),
      ),
    [allRows, language],
  );
  const money = (value) => formatMoney(value, language);
  const number = (value) => value.toLocaleString(localeForLanguage(language));
  const total = rows.reduce((sum, row) => sum + row.amount_agorot, 0);
  const busy = working || exporting;
  const reload = () => setRefresh((value) => value + 1);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    api
      .list(month, { userId: scope === 'mine' ? profile.id : undefined })
      .then((result) => {
        if (active) setData({ key: queryKey, rows: result });
      })
      .catch(() => {
        if (active) {
          setData({ key: queryKey, rows: [] });
          setLoadError('pettyCash.error.load');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, month, profile.id, queryKey, refresh, scope]);

  useEffect(() => {
    if (!receiptId) return;
    let active = true;
    async function openLinkedReceipt() {
      try {
        const [receipt] = await api.list(todayKey().slice(0, 7), { receiptId });
        if (!receipt) throw new Error('missing');
        const blob = await api.download(receipt);
        if (active) {
          setMonth(receipt.expense_date.slice(0, 7));
          setPreview({ receipt, blob });
        }
      } catch {
        if (active) setError('pettyCash.error.preview');
      }
    }
    void openLinkedReceipt();
    return () => {
      active = false;
    };
  }, [api, receiptId]);

  async function action(task, success) {
    if (actionLock.current) return;
    actionLock.current = true;
    setWorking(true);
    setError('');
    setNotice('');
    try {
      await task();
      if (success) {
        setNotice(success);
        reload();
      }
    } catch {
      setError('pettyCash.error.action');
      reload();
    } finally {
      actionLock.current = false;
      setWorking(false);
    }
  }
  function remove(row) {
    if (
      !window.confirm(
        t('pettyCash.deleteConfirm', {
          description: row.description,
          amount: money(row.amount_agorot),
        }),
      )
    )
      return;
    void action(() => api.remove(row), 'pettyCash.deleted');
  }
  async function exportRows(bundle) {
    if (actionLock.current) return;
    actionLock.current = true;
    setExporting(true);
    setError('');
    setNotice('');
    try {
      const { exportPettyCash } = await import('./export.js');
      await exportPettyCash({
        rows,
        month,
        language,
        origin: window.location.origin,
        bundle,
        downloadReceipt: api.download,
      });
      setNotice('pettyCash.exported');
    } catch {
      setError('pettyCash.error.export');
    } finally {
      actionLock.current = false;
      setExporting(false);
    }
  }
  return (
    <section className="pettyCashWorkspace" aria-labelledby="petty-cash-title">
      <header className="pettyCashHeader">
        <div>
          <span className="pettyCashEyebrow">
            <Receipt size={18} aria-hidden="true" />
            MAYA
          </span>
          <h1 id="petty-cash-title">{t('pettyCash.title')}</h1>
          <p>
            {t(
              accounting && scope === 'all' ? 'pettyCash.accountingSubtitle' : 'pettyCash.subtitle',
            )}
          </p>
        </div>
        <button type="button" disabled={busy} onClick={() => setForm({})}>
          <Plus size={18} aria-hidden="true" />
          {t('pettyCash.add')}
        </button>
      </header>
      <div className="pettyCashFilters">
        <label htmlFor="petty-month">
          {t('pettyCash.month')}
          <input
            id="petty-month"
            type="month"
            value={month}
            disabled={busy}
            onChange={(event) => {
              if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) {
                setMonth(event.target.value);
                setEmployee('');
                setNotice('');
              }
            }}
          />
        </label>
        {accounting && (
          <label htmlFor="petty-scope">
            {t('pettyCash.viewMode')}
            <select
              id="petty-scope"
              value={scope}
              disabled={busy}
              onChange={(event) => {
                setScope(event.target.value);
                setEmployee('');
              }}
            >
              <option value="all">{t('pettyCash.everyone')}</option>
              <option value="mine">{t('pettyCash.mine')}</option>
            </select>
          </label>
        )}
        {accounting && scope === 'all' && (
          <label htmlFor="petty-employee">
            {t('pettyCash.employee')}
            <select
              id="petty-employee"
              disabled={busy || loading}
              value={employee}
              onChange={(event) => setEmployee(event.target.value)}
            >
              <option value="">{t('pettyCash.everyone')}</option>
              {employees.map((person) => (
                <option key={person.user_id} value={person.user_id}>
                  {person.employee_name || t('pettyCash.unknownEmployee')}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className="secondary" disabled={busy || loading} onClick={reload}>
          <RefreshCw size={16} aria-hidden="true" />
          {t('pettyCash.retry')}
        </button>
      </div>
      {(error || loadError) && (
        <div role="alert" className="pettyCashError">
          {t(error || loadError)}{' '}
          <button
            className="secondary"
            disabled={busy || loading}
            onClick={() => {
              setError('');
              reload();
            }}
          >
            {t('pettyCash.retry')}
          </button>
        </div>
      )}
      {notice && (
        <p className="pettyCashNotice" role="status">
          <Check size={18} aria-hidden="true" />
          {t(notice)}
        </p>
      )}
      {busy && <p role="status">{t(exporting ? 'pettyCash.exporting' : 'pettyCash.working')}</p>}
      {loading ? (
        <p role="status" className="pettyCashEmpty">
          {t('pettyCash.loading')}
        </p>
      ) : loadError ? null : (
        <>
          <div className="pettyCashStats">
            {[
              [t('pettyCash.total'), money(total)],
              [t('pettyCash.receiptCount'), number(rows.length)],
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <div className="pettyCashExports">
            <button
              className="secondary"
              type="button"
              disabled={busy || !rows.length || Boolean(error)}
              onClick={() => void exportRows(false)}
            >
              <FileSpreadsheet size={18} aria-hidden="true" />
              {t('pettyCash.export')}
            </button>
            <button
              className="secondary"
              type="button"
              disabled={busy || !rows.length || Boolean(error)}
              onClick={() => void exportRows(true)}
            >
              <Download size={18} aria-hidden="true" />
              {t('pettyCash.exportBundle')}
            </button>
            <p>{t('pettyCash.exportHelp')}</p>
          </div>
          {!rows.length ? (
            <div className="pettyCashEmpty">
              <Receipt size={36} aria-hidden="true" />
              <h2>{t('pettyCash.empty')}</h2>
              <p>{t('pettyCash.emptyHelp')}</p>
            </div>
          ) : (
            <>
              {accounting && scope === 'all' && (
                <div className="pettyCashPanel">
                  <h2>{t('pettyCash.summary')}</h2>
                  <div
                    className="pettyCashTableScroll"
                    role="region"
                    tabIndex={0}
                    aria-label={t('pettyCash.summary')}
                  >
                    <table>
                      <thead>
                        <tr>
                          {['employee', 'receiptCount', 'total'].map((key) => (
                            <th key={key} scope="col">
                              {t(`pettyCash.${key}`)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {summary.map((person) => (
                          <tr key={person.user_id}>
                            <th scope="row">
                              {person.employee_name || t('pettyCash.unknownEmployee')}
                            </th>
                            <td>{number(person.count)}</td>
                            <td>{money(person.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              <div className="pettyCashPanel">
                <h2>{t('pettyCash.details')}</h2>
                <div
                  className="pettyCashTableScroll"
                  role="region"
                  tabIndex={0}
                  aria-label={t('pettyCash.details')}
                >
                  <table>
                    <thead>
                      <tr>
                        {[
                          ...(accounting && scope === 'all' ? ['employee'] : []),
                          'date',
                          'description',
                          'category',
                          'amount',
                          'actions',
                        ].map((key) => (
                          <th key={key} scope="col">
                            {t(`pettyCash.${key}`)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.id}>
                          {accounting && scope === 'all' && (
                            <th scope="row">
                              {row.employee_name || t('pettyCash.unknownEmployee')}
                            </th>
                          )}
                          <td>
                            <time dateTime={row.expense_date}>
                              {formatExpenseDate(row.expense_date, language)}
                            </time>
                          </td>
                          <td className="pettyCashDescription">{row.description}</td>
                          <td>{t(`pettyCash.category.${receiptCategory(row.category)}`)}</td>
                          <td className="pettyCashAmount">{money(row.amount_agorot)}</td>
                          <td>
                            <div className="pettyCashActions">
                              <button
                                className="secondary"
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void action(async () => {
                                    const blob = await api.download(row);
                                    setPreview({ receipt: row, blob });
                                  })
                                }
                              >
                                {t('pettyCash.view')}
                              </button>
                              {row.user_id === profile.id && row.status === 'pending' && (
                                <>
                                  <button
                                    className="secondary"
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setForm({ existing: row })}
                                  >
                                    {t('pettyCash.edit')}
                                  </button>
                                  <button
                                    className="secondary"
                                    type="button"
                                    disabled={busy}
                                    onClick={() => remove(row)}
                                  >
                                    {t('pettyCash.delete')}
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}
      {form && (
        <ReceiptForm
          existing={form.existing}
          api={api}
          userId={profile.id}
          onClose={() => setForm(null)}
          onSaved={(row) => {
            setForm(null);
            setMonth(row.expense_date.slice(0, 7));
            setEmployee('');
            setNotice('pettyCash.saved');
            reload();
          }}
        />
      )}
      {preview && <ReceiptViewer {...preview} onClose={() => setPreview(null)} />}
    </section>
  );
}
