import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { t, useLanguage } from '../language/LanguageContext.jsx';
import { localeForLanguage } from '../language/locale.js';
import { localClock, parseMoney, suggestedMatches } from './model.js';
export function RecordForm({ record = {}, document, state, onSubmit, onError, busy }) {
  useTranslation();
  const { language } = useLanguage(),
    locale = localeForLanguage(language);
  const extracted = document?.extracted || {};
  const [draft, setDraft] = useState(() => ({
    ...record,
    amount: record.amount ? String(record.amount / 100) : '',
    expectedOn: record.expectedOn || '',
  }));
  const candidates = document ? suggestedMatches(state, document) : [];
  function changeMatch(id) {
    const old = state.records.find((row) => row.id === id),
      next = {
        ...extracted,
        ...(old || {}),
        ...Object.fromEntries(
          Object.entries(extracted).filter(
            ([, value]) => value !== '' && value !== 0 && value != null,
          ),
        ),
      };
    setDraft({
      ...next,
      id: old?.id || '',
      amount: next.amount ? String(next.amount / 100) : '',
      expectedOn: old?.expectedOn || extracted.expectedOn || '',
    });
  }
  const field = (name, type = 'text', required = false) => (
    <label key={name}>
      {t(`finance.${name}`)}
      <input
        type={type}
        required={required}
        value={draft[name] || ''}
        onChange={(event) => setDraft({ ...draft, [name]: event.target.value })}
        maxLength={type === 'text' ? 500 : undefined}
        step={name === 'amount' ? '0.01' : undefined}
        min={name === 'amount' ? '0.01' : undefined}
      />
    </label>
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        try {
          onSubmit({ ...draft, amount: parseMoney(draft.amount) });
        } catch (error) {
          onError(error);
        }
      }}
    >
      {document && (
        <>
          <label>
            {t('finance.match')}
            <select value={draft.id || ''} onChange={(event) => changeMatch(event.target.value)}>
              <option value="">{t('finance.newFromDocument')}</option>
              {[
                ...candidates,
                ...state.records.filter(
                  (row) => !candidates.some((c) => c.id === row.id) && !row.documentId,
                ),
              ].map((row) => (
                <option key={row.id} value={row.id}>
                  {row.client} ·{' '}
                  {new Intl.DateTimeFormat(locale, {
                    timeZone: 'Asia/Hebron',
                    dateStyle: 'short',
                  }).format(new Date(`${row.expectedOn}T12:00:00Z`))}{' '}
                  ·{' '}
                  {new Intl.NumberFormat(locale, { style: 'currency', currency: 'ILS' }).format(
                    row.amount / 100,
                  )}{' '}
                  {row.number}
                </option>
              ))}
            </select>
          </label>
          <p className="muted">{t('finance.matchHelp')}</p>
          {(!extracted.number || !extracted.amount || !extracted.dueOn || document.error) && (
            <p className="financeWarning">{t('finance.extractionWarning')}</p>
          )}
          {extracted.calculatedDue && (
            <p className="financeWarning">{t('finance.calculatedDue')}</p>
          )}
        </>
      )}
      <div className="financeFields">
        {field('client', 'text', true)}
        {field('project')}
        {field('number', 'text', !!document)}
        {field('amount', 'number', true)}
        {field('issuedOn', 'date')}
        {field('dueOn', 'date', !!document)}
        {field('expectedOn', 'date', true)}
        {field('terms')}
      </div>
      <label>
        {t('finance.notes')}
        <textarea
          rows={3}
          value={draft.notes || ''}
          maxLength={3000}
          onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
        />
      </label>
      <button disabled={busy} type="submit">
        {t(busy ? 'finance.busy' : document ? 'finance.confirmDocument' : 'finance.save')}
      </button>
    </form>
  );
}
export function PaymentForm({ remaining, onSubmit, onError, busy }) {
  useTranslation();
  const [payment, setPayment] = useState({
    amount: '',
    date: localClock().date,
    reference: '',
    note: '',
    requestId: crypto.randomUUID(),
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        try {
          onSubmit({ ...payment, amount: parseMoney(payment.amount) });
        } catch (error) {
          onError(error);
        }
      }}
    >
      <div className="financeFields">
        <label>
          {t('finance.paymentAmount')}
          <input
            type="number"
            required
            min="0.01"
            max={remaining / 100}
            step="0.01"
            value={payment.amount}
            onChange={(event) => setPayment({ ...payment, amount: event.target.value })}
          />
        </label>
        <label>
          {t('finance.paymentDate')}
          <input
            type="date"
            required
            value={payment.date}
            onChange={(event) => setPayment({ ...payment, date: event.target.value })}
          />
        </label>
        <label>
          {t('finance.reference')}
          <input
            maxLength={250}
            value={payment.reference}
            onChange={(event) => setPayment({ ...payment, reference: event.target.value })}
          />
        </label>
        <label>
          {t('finance.notes')}
          <input
            maxLength={1000}
            value={payment.note}
            onChange={(event) => setPayment({ ...payment, note: event.target.value })}
          />
        </label>
      </div>
      <button type="submit" disabled={busy}>
        {t(busy ? 'finance.busy' : 'finance.save')}
      </button>
    </form>
  );
}
