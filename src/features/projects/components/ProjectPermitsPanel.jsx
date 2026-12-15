import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { t } from '../../language/LanguageContext.jsx';
import { loadProjectPermits, PERMITS_BUCKET } from '../../../services/api/projectPermits.js';
import { createSignedUrl } from '../../../services/api/storage.js';
import PermitFolders from './PermitFolders.jsx';

async function resolveFileLink(file, download = false) {
  const result = await createSignedUrl(PERMITS_BUCKET, file.file_path, 3600,
    download ? { download: file.file_name } : undefined);
  if (!result?.data?.signedUrl) throw new Error('Permit link unavailable');
  return result.data.signedUrl;
}

export default function ProjectPermitsPanel({ projectId }) {
  useTranslation();
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState(null);
  const loading = result?.refresh !== refresh;

  useEffect(() => {
    let active = true;
    let loadingCatalog = false;
    async function loadCatalog(background = false) {
      if (loadingCatalog || (background && document.visibilityState !== 'visible')) return;
      loadingCatalog = true;
      try {
        const catalog = await loadProjectPermits(projectId);
        if (active) setResult({ catalog, refresh });
      } catch {
        if (active && !background) setResult({ error: true, refresh });
      } finally {
        loadingCatalog = false;
      }
    }
    const refreshVisible = () => { void loadCatalog(true); };
    void loadCatalog();
    const timer = window.setInterval(refreshVisible, 60_000);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [projectId, refresh]);

  return (
    <section className="permitsPanel" aria-label={t('permits.title')}>
      <header className="permitsHeading">
        <div>
          <h3>{t('permits.title')}</h3>
          <p>{t('permits.shared')}</p>
        </div>
        <button type="button" className="ghost smallBtn" disabled={loading}
          onClick={() => setRefresh((value) => value + 1)}>{t('permits.refresh')}</button>
      </header>
      {loading && <p role="status">{t('permits.loading')}</p>}
      {!loading && result.error && <p role="alert">{t('permits.loadError')}</p>}
      {result?.catalog && <PermitFolders {...result.catalog} resolveFileLink={resolveFileLink} />}
    </section>
  );
}
