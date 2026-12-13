import { useCallback, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { t } from '../language/LanguageContext.jsx';
export default function FinanceDialog({ title, onClose, children, busy = false }) {
  useTranslation();
  const ref = useRef(null),
    id = useId();
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.querySelector('button,input,select,textarea')?.focus();
    return () => previous?.isConnected && previous.focus();
  }, []);
  const keyDown = useCallback(
    (event) => {
      if (!ref.current?.contains(event.target)) return;
      if (event.key === 'Escape' && !busy) {
        event.preventDefault();
        onClose();
      }
      if (event.key === 'Tab') {
        const controls = [
            ...ref.current.querySelectorAll('button,input,select,textarea,a[href]'),
          ].filter((node) => !node.disabled && node.offsetParent !== null),
          first = controls[0],
          last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    },
    [busy, onClose],
  );
  useEffect(() => {
    document.addEventListener('keydown', keyDown);
    return () => document.removeEventListener('keydown', keyDown);
  }, [keyDown]);
  return (
    <div className="financeOverlay">
      <section
        ref={ref}
        tabIndex={-1}
        className="financeDialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
      >
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="secondary" disabled={busy} onClick={onClose}>
            {t('finance.close')}
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
