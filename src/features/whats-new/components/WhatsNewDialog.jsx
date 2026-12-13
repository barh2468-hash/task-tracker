import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Sparkles, X } from 'lucide-react';
import { t, useLanguage } from '../../language/LanguageContext.jsx';
import { releases } from '../releases.js';
import { latestReleaseId, markSeen, readLastSeen, releasesForRole, unseenReleases } from '../model.js';
import WhatsNewItemList from './WhatsNewItemList.jsx';
import '../whats-new.css';

export const whatsNewPath = '/app/whats-new';

// Shown once per release, the first time the user opens the app after an update.
export default function WhatsNewDialog({ userId, role, pathname }) {
  useTranslation();
  const { language } = useLanguage();
  const navigate = useNavigate();
  const dialogRef = useRef(null);
  const [items, setItems] = useState(() => {
    // Opening the "What's new" page directly already shows everything.
    if (pathname === whatsNewPath) return [];
    const pending = unseenReleases(releasesForRole(releases, role), readLastSeen(userId));
    return pending.flatMap((release) => release.items);
  });
  const visible = items.length > 0;

  useEffect(() => {
    if (!visible) return;
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus?.({ preventScroll: true });
    };
  }, [visible]);

  function close(path) {
    markSeen(userId, latestReleaseId(releases));
    setItems([]);
    if (path) navigate(path);
  }

  if (!visible) return null;
  return (
    <dialog
      ref={dialogRef}
      className="whatsNewDialog"
      dir={language === 'he' ? 'rtl' : 'ltr'}
      aria-labelledby="whats-new-title"
      aria-describedby="whats-new-intro"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header className="whatsNewDialogHeader">
        <span className="whatsNewDialogIcon" aria-hidden="true"><Sparkles size={22} /></span>
        <div>
          <h2 id="whats-new-title">{t('whatsNew.dialogTitle')}</h2>
          <p id="whats-new-intro">{t('whatsNew.dialogIntro')}</p>
        </div>
        <button type="button" className="whatsNewDialogClose" aria-label={t('whatsNew.close')} onClick={() => close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <WhatsNewItemList items={items} onOpen={close} />
      <footer className="whatsNewDialogActions">
        <button type="button" className="secondary" onClick={() => close(whatsNewPath)}>{t('whatsNew.allUpdates')}</button>
        <button type="button" onClick={() => close()}>{t('whatsNew.gotIt')}</button>
      </footer>
    </dialog>
  );
}
