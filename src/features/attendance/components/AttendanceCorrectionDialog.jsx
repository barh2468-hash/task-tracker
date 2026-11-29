import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { t, useLanguage } from '../../language/LanguageContext.jsx';
import { localeForLanguage } from '../../language/locale.js';
import { attendanceDateTimeInput } from '../utils/attendanceCorrection.js';
import { savePersonalAttendanceCorrection } from '../../../services/api/personalAttendance.js';
import '../correction.css';

export default function AttendanceCorrectionDialog({ session, userId, onClose, onSaved }) {
  useTranslation();
  const { language } = useLanguage();
  const [start, setStart] = useState(() => attendanceDateTimeInput(session.started_at));
  const [end, setEnd] = useState(() => attendanceDateTimeInput(session.ended_at));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef(null);
  const saving = useRef(false);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    formRef.current?.querySelector('input')?.focus();
    const handleKey = (event) => {
      if (event.key === 'Escape' && !saving.current) { event.preventDefault(); onClose(); }
      if (event.key !== 'Tab') return;
      const fields = [...formRef.current.querySelectorAll('input:not(:disabled), button:not(:disabled)')];
      const first = fields[0], last = fields.at(-1);
      if (!first) { event.preventDefault(); formRef.current.focus(); }
      else if (event.shiftKey && (document.activeElement === first || document.activeElement === formRef.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === formRef.current)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKey);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [onClose]);

  async function save(event) {
    event.preventDefault();
    if (saving.current) return;
    setError('');
    if (!navigator.onLine) { setError('attendanceCorrection.offline'); return; }
    saving.current = true;
    setBusy(true);
    formRef.current?.focus();
    try {
      const updated = await savePersonalAttendanceCorrection({ session, userId, start, end });
      await onSaved(updated);
      onClose();
    } catch (err) {
      setError(err.message?.startsWith('attendanceCorrection.') ? err.message : 'attendanceCorrection.saveFailed');
    } finally { saving.current = false; setBusy(false); }
  }

  return createPortal(
    <div className="modalBackdrop attendanceCorrectionBackdrop" dir={language === 'he' ? 'rtl' : 'ltr'}>
      <form ref={formRef} className="attendanceCorrectionModal" role="dialog" aria-modal="true"
        aria-labelledby="attendance-correction-title" aria-describedby="attendance-correction-help"
        aria-busy={busy} tabIndex={-1} onSubmit={save}>
        <h2 id="attendance-correction-title">{t('attendanceCorrection.title')}</h2>
        <p className="muted">{new Date(session.started_at).toLocaleDateString(localeForLanguage(language), { timeZone: 'Asia/Jerusalem' })}</p>
        <p id="attendance-correction-help">{t('attendanceCorrection.help')}</p>
        <div className="attendanceCorrectionFields">
          <label htmlFor="attendance-correction-start">{t('attendanceCorrection.start')}
            <input id="attendance-correction-start" type="datetime-local" required step="60" lang={language}
              value={start} disabled={busy} onChange={(event) => setStart(event.target.value)} />
          </label>
          <label htmlFor="attendance-correction-end">{t('attendanceCorrection.end')}
            <input id="attendance-correction-end" type="datetime-local" required={Boolean(session.ended_at)} step="60" lang={language}
              aria-describedby={!session.ended_at ? 'attendance-correction-open-help' : undefined}
              value={end} disabled={busy} onChange={(event) => setEnd(event.target.value)} />
          </label>
        </div>
        {!session.ended_at && <p id="attendance-correction-open-help" className="muted">{t('attendanceCorrection.openHelp')}</p>}
        {error && <p className="attendanceCorrectionError" role="alert">{t(error)}</p>}
        <div className="attendanceCorrectionActions">
          <button type="button" className="ghost" disabled={busy} onClick={onClose}>{t('attendanceCorrection.cancel')}</button>
          <button type="submit" disabled={busy}>{busy ? t('attendanceCorrection.saving') : t('attendanceCorrection.save')}</button>
        </div>
      </form>
    </div>, document.body,
  );
}
