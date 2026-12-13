import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { t } from '../language/LanguageContext.jsx';
import { balance, status, aging } from './model.js';
import { parseForecastFile } from './importWorkbook.js';
export function AccountsTable({ records, format, onOpen }) {
  useTranslation();
  const [visible, setVisible] = useState(100);
  return (
    <section className="card financeTableCard">
      <p>{t('finance.count', { count: format.count(records.length) })}</p>
      <div className="financeTableScroll">
        <table>
          <thead>
            <tr>
              {[
                'client',
                'number',
                'expectedOn',
                'dueOn',
                'amount',
                'balance',
                'filter',
                'actions',
              ].map((key) => (
                <th key={key} scope="col">
                  {t(`finance.${key}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {records.slice(0, visible).map((record) => (
              <tr key={record.id}>
                <td dir="auto">
                  <strong>{record.client}</strong>
                  {record.project && <small>{record.project}</small>}
                </td>
                <td dir="auto">{record.number || '—'}</td>
                <td>{format.date(record.expectedOn)}</td>
                <td>{format.date(record.dueOn)}</td>
                <td>{format.money(record.amount)}</td>
                <td className={balance(record) ? 'financeUnpaid' : 'financePaid'}>
                  {format.money(balance(record))}
                </td>
                <td>
                  <span className={`financeStatus ${status(record)}`}>
                    {t(`finance.${status(record)}`)}
                  </span>
                </td>
                <td>
                  <button type="button" className="secondary" onClick={() => onOpen(record.id)}>
                    {t('finance.details')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!records.length && <p>{t('finance.empty')}</p>}
      {records.length > visible && (
        <button type="button" className="secondary" onClick={() => setVisible(visible + 100)}>
          {t('finance.loadMore')}
        </button>
      )}
    </section>
  );
}
export function ImportView({ format, onImport, setError, busy, setBusy }) {
  useTranslation();
  const [preview, setPreview] = useState(null);
  return (
    <>
      <p>{t('finance.importHelp')}</p>
      <label>
        {t('finance.chooseFile')}
        <input
          type="file"
          accept=".xlsx"
          disabled={busy}
          onChange={async (event) => {
            const file = event.target.files[0];
            if (!file) return;
            setBusy(true);
            setError(null);
            try {
              setPreview({ ...(await parseForecastFile(file)), name: file.name });
            } catch (e) {
              setError(e.code || 'import');
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      {preview && (
        <>
          <p>
            {t('finance.importSummary', {
              count: format.count(preview.rows.length),
              open: format.count(preview.rows.filter((row) => row.importStatus === 'open').length),
              paid: format.count(preview.rows.filter((row) => row.importStatus === 'paid').length),
            })}
          </p>
          {preview.warnings.length > 0 && (
            <p className="financeWarning">
              {t('finance.importWarnings', { count: format.count(preview.warnings.length) })}
            </p>
          )}
          <div className="financeTableScroll">
            <table>
              <thead>
                <tr>
                  {['client', 'expectedOn', 'amount', 'filter', 'sourceCell'].map((key) => (
                    <th key={key} scope="col">
                      {t(`finance.${key}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, 30).map((row) => (
                  <tr key={row.sourceKey}>
                    <td dir="auto">{row.client}</td>
                    <td>{format.date(row.expectedOn)}</td>
                    <td className={row.importStatus === 'open' ? 'financeUnpaid' : ''}>
                      {format.money(row.amount)}
                    </td>
                    <td>
                      {row.importStatus === 'review'
                        ? t('finance.extractionWarning')
                        : t(`finance.${row.importStatus}`)}
                    </td>
                    <td dir="auto">
                      {row.sourceSheet} {row.sourceCell}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            disabled={busy || !preview.rows.some((row) => row.importStatus !== 'review')}
            onClick={() =>
              onImport({
                rows: preview.rows.filter((row) => row.importStatus !== 'review'),
                name: preview.name,
              })
            }
          >
            {t('finance.confirmImport')}
          </button>
        </>
      )}
    </>
  );
}
export function AccountDetail({ record, format, onEdit, onPayment, onPdf, onDraft, busy }) {
  useTranslation();
  return (
    <>
      <h3 dir="auto">{record.client}</h3>
      <dl className="financeDetails">
        {['number', 'project', 'issuedOn', 'dueOn', 'expectedOn', 'terms'].map((key) => (
          <div key={key}>
            <dt>{t(`finance.${key}`)}</dt>
            <dd dir="auto">{key.endsWith('On') ? format.date(record[key]) : record[key] || '—'}</dd>
          </div>
        ))}
        <div>
          <dt>{t('finance.amount')}</dt>
          <dd>{format.money(record.amount)}</dd>
        </div>
        <div>
          <dt>{t('finance.balance')}</dt>
          <dd className={balance(record) ? 'financeUnpaid' : ''}>
            {format.money(balance(record))}
          </dd>
        </div>
      </dl>
      <p>{t(`finance.aging.${aging(record)}`)}</p>
      {record.notes && <p dir="auto">{record.notes}</p>}
      {record.openingPaid > 0 && <p>{t('finance.openingPaid')}</p>}
      <div className="financeActions">
        <button type="button" className="secondary" onClick={onEdit}>
          {t('finance.edit')}
        </button>
        {balance(record) > 0 && (
          <button type="button" onClick={onPayment}>
            {t('finance.payment')}
          </button>
        )}
        {record.documentId && (
          <>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => onPdf(record.documentId)}
            >
              {t('finance.viewPdf')}
            </button>
            {balance(record) > 0 && (
              <button type="button" className="secondary" disabled={busy} onClick={onDraft}>
                {t('finance.prepareDraft')}
              </button>
            )}
          </>
        )}
      </div>
      <h3>{t('finance.payments')}</h3>
      {!record.payments.length ? (
        <p>{t('finance.noPayments')}</p>
      ) : (
        record.payments.map((payment) => (
          <p key={payment.id}>
            {format.date(payment.date)} · {format.money(payment.amount)} ·{' '}
            <span dir="auto">
              {payment.reference} {payment.note}
            </span>
          </p>
        ))
      )}
    </>
  );
}
export function DraftView({ draft, record, format, action, onRefresh, busy, language }) {
  useTranslation();
  const [body, setBody] = useState(draft.body),
    [approved, setApproved] = useState(false);
  const stale = !!record && balance(record) !== draft.amount;
  async function update(name, payload = {}) {
    const result = await action(
      name,
      { id: draft.id, etag: draft.etag, language, ...payload },
      false,
    );
    if (result?.draft) {
      setBody(result.draft.body);
      setApproved(false);
    }
  }
  return (
    <>
      <p dir="auto">{draft.subject}</p>
      <p>
        {t('finance.balance')}: {format.money(record ? balance(record) : 0)}
      </p>
      <h3>{t('finance.recipients')}</h3>
      <p dir="ltr" className="financeRecipients">
        {[...(draft.recipients.toRecipients || []), ...(draft.recipients.ccRecipients || [])]
          .map((row) => row.emailAddress.address)
          .join(', ')}
      </p>
      {stale && <p className="financeWarning">{t('finance.draftStale')}</p>}
      <label>
        {t('finance.body')}
        <textarea
          rows={12}
          value={body}
          disabled={draft.status !== 'draft'}
          onChange={(event) => {
            setBody(event.target.value);
            setApproved(false);
          }}
        />
      </label>
      <div className="financeActions">
        {draft.web_link && (
          <a href={draft.web_link} target="_blank" rel="noreferrer">
            {t('finance.openOutlook')}
          </a>
        )}
        <button type="button" className="secondary" disabled={busy} onClick={onRefresh}>
          {t('finance.refreshDraft')}
        </button>
        {draft.status === 'draft' && (
          <>
            <button type="button" disabled={busy} onClick={() => update('save-draft', { body })}>
              {t('finance.saveDraft')}
            </button>
            {stale && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => update('regenerate-draft')}
              >
                {t('finance.regenerateDraft')}
              </button>
            )}
          </>
        )}
      </div>
      {draft.status === 'draft' && record && balance(record) > 0 && (
        <>
          <label className="financeCheck">
            <input
              type="checkbox"
              checked={approved}
              onChange={(event) => setApproved(event.target.checked)}
            />
            {t('finance.sendConfirm')}
          </label>
          <button
            type="button"
            disabled={busy || !approved || draft.body !== body || stale}
            onClick={() =>
              action('send-draft', {
                id: draft.id,
                etag: draft.etag,
                approvedBalance: balance(record),
                explicitApproval: true,
              })
            }
          >
            {t('finance.sendDraft')}
          </button>
        </>
      )}
      {draft.status === 'paid' && <p>{t('finance.paidDraftHelp')}</p>}
    </>
  );
}
