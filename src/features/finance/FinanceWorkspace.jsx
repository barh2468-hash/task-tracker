import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  ClipboardList,
  FileInput,
  FileSpreadsheet,
  LogOut,
  Mail,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { t, useLanguage } from '../language/LanguageContext.jsx';
import { languageOptions } from '../language/languages.js';
import { localeForLanguage } from '../language/locale.js';
import { heFinance } from './translations.js';
import { balance, aging, localClock, paidAmount } from './model.js';
import { financeAction } from './api.js';
import { exportFinanceWorkbook } from './exportWorkbook.js';
import FinanceDialog from './FinanceDialog.jsx';
import { RecordForm, PaymentForm } from './FinanceForms.jsx';
import { AccountsTable, ImportView, AccountDetail, DraftView } from './FinanceViews.jsx';
import './finance.css';
const tabs = [
  ['forecast', CalendarDays],
  ['accounts', ClipboardList],
  ['inbox', FileInput],
  ['drafts', Mail],
  ['settings', Settings],
];
const errorText = (code) =>
  t(
    Object.hasOwn(heFinance, `finance.error.${code}`)
      ? `finance.error.${code}`
      : 'finance.error.generic',
  );
export function FinanceCollectionsWorkspace({
  profile,
  onLogout,
  api = financeAction,
  preview = false,
}) {
  useTranslation();
  const { language, setLanguage } = useLanguage(),
    locale = localeForLanguage(language);
  const [loaded, setLoaded] = useState(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [notice, setNotice] = useState(null);
  const [view, setView] = useState('forecast'),
    [month, setMonth] = useState(localClock().date.slice(0, 7)),
    [filter, setFilter] = useState('unpaid'),
    [query, setQuery] = useState(''),
    [visible, setVisible] = useState(100),
    [dialog, setDialog] = useState(null);
  const format = {
    money: (value) =>
      new Intl.NumberFormat(locale, { style: 'currency', currency: 'ILS' }).format(value / 100),
    date: (value) =>
      value
        ? new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeZone: 'Asia/Hebron' }).format(
            new Date(value.length === 10 ? `${value}T12:00:00Z` : value),
          )
        : '—',
    count: (value) => Number(value).toLocaleString(locale),
  };
  const reload = useCallback(async () => {
    try {
      setLoaded(await api('load'));
      setError(null);
    } catch (e) {
      setError(e.code || 'generic');
    } finally {
      setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    const refresh = () => {
      if (!dialog && !busy && window.document.visibilityState === 'visible') void reload();
    };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [reload, dialog, busy]);
  useEffect(() => {
    const url = new URL(window.location.href),
      result = url.searchParams.get('finance_m365');
    if (result) {
      if (result === 'connected') setNotice({ key: 'connected' });
      else setError(result);
      url.searchParams.delete('finance_m365');
      window.history.replaceState(window.history.state, '', url);
    }
  }, []);
  async function action(name, payload = {}, close = true) {
    if (busy) return null;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api(name, { ...payload, language, revision: loaded?.revision });
      await reload();
      if (close) setDialog(null);
      setNotice({
        key: name === 'sync' ? 'syncDone' : 'saved',
        values: { count: format.count(result.received || 0) },
      });
      return result;
    } catch (e) {
      setError(e.code || 'generic');
      return null;
    } finally {
      setBusy(false);
    }
  }
  const records = loaded?.state.records || [],
    documents = loaded?.state.documents || [],
    drafts = loaded?.drafts || [],
    connection = loaded?.connection,
    pending = documents.filter((document) => document.status === 'pending');
  const filtered = records.filter(
    (record) =>
      (view !== 'forecast' || !month || record.expectedOn.startsWith(month)) &&
      (filter === 'all' || (filter === 'paid' ? !balance(record) : !!balance(record))) &&
      [record.client, record.project, record.number].some((value) =>
        String(value || '')
          .toLocaleLowerCase(locale)
          .includes(query.toLocaleLowerCase(locale)),
      ),
  );
  const periodRecords = records.filter((row) => !month || row.expectedOn.startsWith(month));
  const summary = {
    open: records.reduce((sum, row) => sum + balance(row), 0),
    month: periodRecords.reduce((sum, row) => sum + balance(row), 0),
    collected: periodRecords.reduce((sum, row) => sum + paidAmount(row), 0),
    overdue: records
      .filter((row) => row.dueOn && row.dueOn < localClock().date)
      .reduce((sum, row) => sum + balance(row), 0),
    unknown: records.filter((row) => balance(row) && !row.dueOn).length,
  };
  const selected = dialog?.recordId ? records.find((row) => row.id === dialog.recordId) : null,
    document = dialog?.type === 'review' ? documents.find((row) => row.id === dialog.id) : null,
    draft = dialog?.type === 'draft' ? drafts.find((row) => row.id === dialog.id) : null;
  async function openDocument(id) {
    const result = await action('document', { id }, false);
    if (result?.url) window.open(result.url, '_blank', 'noopener,noreferrer');
  }
  async function reviewDraft(job) {
    const result = await action('refresh-draft', { id: job.id }, false);
    if (result?.draft) setDialog({ type: 'draft', id: job.id });
  }
  async function connect() {
    const result = await action('connect', {}, false);
    if (result?.url) window.location.assign(result.url);
  }
  const onFormError = (e) => setError(e.code || 'generic');
  const subtitle = (key) => t(`finance.${key}`);
  function recordSubmit(record) {
    return action(
      document ? 'link-document' : 'save-record',
      document ? { documentId: document.id, record } : { record },
    );
  }
  return (
    <div className="financeWorkspace">
      <header className="financeHeader">
        <div className="financeBrand">
          <img src="/logo.png" alt={t('finance.logo')} />
          <div>
            <h1>{t('finance.role')}</h1>
            <span dir="auto">{profile?.full_name}</span>
          </div>
        </div>
        <div className="financeActions">
          <label>
            {t('finance.language')}
            <select value={language} onChange={(event) => setLanguage(event.target.value)}>
              {languageOptions.map(({ code, labelKey }) => (
                <option key={code} value={code}>
                  {t(labelKey)}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="secondary" onClick={onLogout}>
            <LogOut size={16} aria-hidden="true" />
            {t('finance.signOut')}
          </button>
        </div>
      </header>
      <main className="financeMain">
        {preview && <p className="financeWarning">{t('finance.preview')}</p>}
        <nav className="financeTabs" aria-label={t('finance.subtitle')}>
          {tabs.map(([key, Icon]) => (
            <button
              type="button"
              key={key}
              className={view === key ? 'active' : 'secondary'}
              aria-current={view === key ? 'page' : undefined}
              onClick={() => setView(key)}
            >
              <Icon size={17} aria-hidden="true" />
              {subtitle(key)}
              {key === 'inbox' && pending.length > 0 && <span>{format.count(pending.length)}</span>}
            </button>
          ))}
        </nav>
        {error && (
          <div role="alert" className="financeError">
            {errorText(error)}
            <button type="button" className="secondary" onClick={reload} disabled={busy}>
              {t('finance.retry')}
            </button>
          </div>
        )}
        {notice && (
          <p role="status" className="financeNotice">
            {t(`finance.${notice.key}`, notice.values)}
          </p>
        )}
        {loading ? (
          <p role="status">{t('finance.loading')}</p>
        ) : !loaded ? null : (
          <>
            <div className="financeSummary">
              {[
                ['openBalance', format.money(summary.open)],
                ['monthBalance', format.money(summary.month)],
                ['overdue', format.money(summary.overdue)],
                ['unknownDue', format.count(summary.unknown)],
              ].map(([key, value]) => (
                <section key={key} className="card">
                  <span>{subtitle(key)}</span>
                  <strong>{value}</strong>
                </section>
              ))}
              <section className="card financeCollected">
                <span>{subtitle('totalCollected')}</span>
                <strong>{format.money(summary.collected)}</strong>
              </section>
            </div>
            {['forecast', 'accounts'].includes(view) && (
              <>
                <section className="card financeToolbar">
                  <div className="financeActions">
                    <button type="button" onClick={() => setDialog({ type: 'import' })}>
                      <FileSpreadsheet size={16} aria-hidden="true" />
                      {t('finance.import')}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setDialog({ type: 'edit' })}
                    >
                      {t('finance.new')}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy || !filtered.length}
                      onClick={() => {
                        setBusy(true);
                        exportFinanceWorkbook(filtered, language, t, {
                          splitByMonth: view === 'forecast' && !month,
                        })
                          .catch(onFormError)
                          .finally(() => setBusy(false));
                      }}
                    >
                      {t('finance.export')}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={reload}
                      aria-label={t('finance.refresh')}
                    >
                      <RefreshCw size={17} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="financeFilters">
                    <label>
                      {t('finance.search')}
                      <input
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                      />
                    </label>
                    {view === 'forecast' && (
                      <label>
                        {t('finance.period')}
                        <select value={month} onChange={(event) => setMonth(event.target.value)}>
                          <option value="">{t('finance.allMonths')}</option>
                          {[
                            ...new Set([
                              ...records.map((row) => row.expectedOn.slice(0, 7)),
                              localClock().date.slice(0, 7),
                            ]),
                          ]
                            .sort()
                            .map((value) => (
                              <option key={value} value={value}>
                                {new Intl.DateTimeFormat(locale, {
                                  year: 'numeric',
                                  month: 'long',
                                  timeZone: 'Asia/Hebron',
                                }).format(new Date(`${value}-15T12:00:00Z`))}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                    <label>
                      {t('finance.filter')}
                      <select value={filter} onChange={(event) => setFilter(event.target.value)}>
                        {['unpaid', 'paid', 'all'].map((key) => (
                          <option key={key} value={key}>
                            {subtitle(key)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </section>
                {summary.unknown > 0 && (
                  <p className="financeWarning">{t('finance.unknownDueHelp')}</p>
                )}
                <AccountsTable
                  key={`${view}/${month}/${filter}/${query}`}
                  records={filtered}
                  format={format}
                  onOpen={(id) => setDialog({ type: 'detail', recordId: id })}
                />
                {view === 'accounts' && (
                  <section className="card financeAging">
                    <h2>{t('finance.aging')}</h2>
                    {['current', '1_30', '31_60', '61_90', '90_plus', 'unknown'].map((bucket) => (
                      <div key={bucket}>
                        <span>{t(`finance.aging.${bucket}`)}</span>
                        <strong>
                          {format.money(
                            records
                              .filter((row) => aging(row) === bucket)
                              .reduce((sum, row) => sum + balance(row), 0),
                          )}
                        </strong>
                      </div>
                    ))}
                  </section>
                )}
              </>
            )}
            {view === 'inbox' && (
              <section className="financeList">
                {!pending.length && <p className="card">{t('finance.inboxEmpty')}</p>}
                {pending.slice(0, visible).map((doc) => (
                  <article key={doc.id} className="card financeItem">
                    <div>
                      <h2 dir="auto">{doc.extracted.client || doc.fileName}</h2>
                      <p dir="auto">
                        {doc.extracted.number || '—'} ·{' '}
                        {doc.extracted.amount ? format.money(doc.extracted.amount) : '—'}
                      </p>
                      <small dir="auto">{doc.subject}</small>
                    </div>
                    <div className="financeActions">
                      {doc.pdfPath && (
                        <button
                          type="button"
                          className="secondary"
                          disabled={busy}
                          onClick={() => openDocument(doc.id)}
                        >
                          {t('finance.viewPdf')}
                        </button>
                      )}
                      {doc.messageLink && (
                        <a href={doc.messageLink} target="_blank" rel="noreferrer">
                          {t('finance.sourceMail')}
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setDialog({ type: 'review', id: doc.id })}
                      >
                        {t('finance.review')}
                      </button>
                    </div>
                  </article>
                ))}
                {pending.length > visible && (
                  <button type="button" onClick={() => setVisible(visible + 100)}>
                    {t('finance.loadMore')}
                  </button>
                )}
              </section>
            )}
            {view === 'drafts' && (
              <section className="financeList">
                {!drafts.length && <p className="card">{t('finance.draftEmpty')}</p>}
                {drafts.map((job) => {
                  const record = records.find((row) => row.id === job.record_id);
                  return (
                    <article key={job.id} className="card financeItem">
                      <div>
                        <h2 dir="auto">{record?.client || job.subject}</h2>
                        <p>
                          {record?.number} · {format.money(job.amount)} ·{' '}
                          {format.date(job.scheduled_on)}
                        </p>
                        <span className="financeStatus">{subtitle(job.status)}</span>
                        {job.last_error === 'balance_changed' && (
                          <p className="financeWarning">{t('finance.draftStale')}</p>
                        )}
                      </div>
                      <div className="financeActions">
                        {job.web_link && (
                          <a href={job.web_link} target="_blank" rel="noreferrer">
                            {t('finance.openOutlook')}
                          </a>
                        )}
                        {job.status === 'paid' ? (
                          <p>{t('finance.paidDraftHelp')}</p>
                        ) : (
                          <button
                            type="button"
                            className="secondary"
                            disabled={busy}
                            onClick={() => reviewDraft(job)}
                          >
                            {t('finance.reviewDraft')}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
            {view === 'settings' && (
              <section className="card financeSettings">
                <h2>{t('finance.mailbox')}</h2>
                <p dir="ltr">accounts@maya-tm.com</p>
                <strong>
                  {t(connection?.enabled ? 'finance.connected' : 'finance.disconnected')}
                </strong>
                <p>{t('finance.connectionHelp')}</p>
                <p>{t('finance.schedule')}</p>
                {!loaded.configured && (
                  <p className="financeWarning">{t('finance.notConfigured')}</p>
                )}
                {connection?.last_error && (
                  <p className="financeError">{errorText(connection.last_error)}</p>
                )}
                {connection?.last_sync_at && (
                  <p>{t('finance.lastSync', { date: format.date(connection.last_sync_at) })}</p>
                )}
                {connection?.scan_until && <p role="status">{t('finance.scanProgress')}</p>}
                <div className="financeActions">
                  {connection?.enabled ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => action('sync', {}, false)}
                      >
                        {t('finance.sync')}
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={() => action('disconnect', {}, false)}
                      >
                        {t('finance.disconnect')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={busy || !loaded.configured || preview}
                      onClick={connect}
                    >
                      {t('finance.connect')}
                    </button>
                  )}
                </div>
                {connection?.enabled && (
                  <label className="financeCheck">
                    <input
                      type="checkbox"
                      checked={connection.drafts_enabled}
                      disabled={busy}
                      onChange={(event) =>
                        action('settings', { draftsEnabled: event.target.checked }, false)
                      }
                    />
                    {t('finance.draftsEnabled')}
                  </label>
                )}
              </section>
            )}
          </>
        )}
      </main>
      {dialog && loaded && (
        <FinanceDialog
          title={t(
            `finance.${{ import: 'import', edit: 'edit', detail: 'details', payment: 'payment', review: 'review', draft: 'reviewDraft' }[dialog.type]}`,
          )}
          onClose={() => {
            setDialog(null);
            setError(null);
          }}
          busy={busy}
        >
          {error && (
            <p role="alert" className="financeError">
              {errorText(error)}
            </p>
          )}
          {dialog.type === 'import' && (
            <ImportView
              format={format}
              busy={busy}
              setBusy={setBusy}
              setError={setError}
              onImport={(payload) => action('import', payload)}
            />
          )}
          {dialog.type === 'edit' && (
            <RecordForm
              record={selected || {}}
              onSubmit={recordSubmit}
              onError={onFormError}
              busy={busy}
            />
          )}
          {document && (
            <>
              <div className="financeActions">
                {document.pdfPath && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => openDocument(document.id)}
                  >
                    {t('finance.viewPdf')}
                  </button>
                )}
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => action('ignore-document', { id: document.id })}
                >
                  {t('finance.ignore')}
                </button>
              </div>
              <RecordForm
                key={document.id}
                state={loaded.state}
                document={document}
                record={document.extracted || {}}
                onSubmit={recordSubmit}
                onError={onFormError}
                busy={busy}
              />
            </>
          )}
          {dialog.type === 'detail' && selected && (
            <AccountDetail
              record={selected}
              format={format}
              busy={busy}
              onEdit={() => setDialog({ type: 'edit', recordId: selected.id })}
              onPayment={() => setDialog({ type: 'payment', recordId: selected.id })}
              onPdf={openDocument}
              onDraft={() => action('prepare-draft', { recordId: selected.id })}
            />
          )}
          {dialog.type === 'payment' && selected && (
            <>
              <p>
                {t('finance.balance')}: {format.money(balance(selected))}
              </p>
              <PaymentForm
                remaining={balance(selected)}
                busy={busy}
                onError={onFormError}
                onSubmit={(payment) => action('payment', { recordId: selected.id, payment })}
              />
            </>
          )}
          {draft && (
            <DraftView
              key={`${draft.id}/${draft.etag}`}
              draft={draft}
              record={records.find((row) => row.id === draft.record_id)}
              format={format}
              action={action}
              busy={busy}
              language={language}
              onRefresh={() => reviewDraft(draft)}
            />
          )}
        </FinanceDialog>
      )}
    </div>
  );
}
