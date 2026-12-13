import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth.js';
import { t, useLanguage } from '../features/language/LanguageContext.jsx';
import { localeForLanguage } from '../features/language/locale.js';
import { releases } from '../features/whats-new/releases.js';
import { latestReleaseId, markOpened, markSeen, releasesForRole } from '../features/whats-new/model.js';
import WhatsNewItemList from '../features/whats-new/components/WhatsNewItemList.jsx';
import '../features/whats-new/whats-new.css';

function formatReleaseDate(id, language) {
  // Noon UTC keeps the calendar day stable in every timezone.
  return new Date(`${id}T12:00:00Z`).toLocaleDateString(localeForLanguage(language), {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

export default function WhatsNewPage() {
  useTranslation();
  const { language } = useLanguage();
  const { profile, session } = useAuth();
  const navigate = useNavigate();
  const userId = session?.user?.id;
  const visible = releasesForRole(releases, profile?.role);

  useEffect(() => {
    markSeen(userId, latestReleaseId(releases));
    markOpened(userId, latestReleaseId(releases));
  }, [userId]);

  return (
    <section className="whatsNewPage">
      <p className="muted">{t('whatsNew.pageIntro')}</p>
      {visible.length === 0 && <p className="card">{t('whatsNew.empty')}</p>}
      {visible.map((release) => (
        <article key={release.id} className="card whatsNewRelease" aria-labelledby={`whats-new-${release.id}`}>
          <h2 id={`whats-new-${release.id}`}>
            {t('whatsNew.releaseDate', { date: formatReleaseDate(release.id, language) })}
          </h2>
          <WhatsNewItemList items={release.items} onOpen={(path) => navigate(path)} />
        </article>
      ))}
    </section>
  );
}
