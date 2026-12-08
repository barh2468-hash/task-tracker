import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, FolderOpen, LoaderCircle } from 'lucide-react';
import { useAuth } from '../../auth/useAuth.js';
import { t, useLanguage } from '../../language/LanguageContext.jsx';
import { getProjectNetworkFolder } from '../../../services/api/projectNetworkFolders.js';
import { getProjectOrderNumber } from '../utils/projectOrderNumber.js';
import { folderFileUrl, folderOpenUrl } from '../utils/networkFolders.js';
import './project-folder.css';

export function ProjectFolderContent({ orderNumber, folder, loading, error, onRetry }) {
  useTranslation();
  const { language } = useLanguage();
  const [copyStatus, setCopyStatus] = useState('');
  const pathRef = useRef(null);
  const url = folder && folder.order_number === orderNumber && folderFileUrl(folder.folder_path)
    ? folderOpenUrl(orderNumber, language) : null;

  async function copyPath() {
    setCopyStatus('copying');
    try {
      await navigator.clipboard.writeText(folder.folder_path);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('copyError');
      pathRef.current?.focus();
      pathRef.current?.select();
    }
  }

  return (
    <section className="projectFolder" aria-label={t('projectFolder.title')} aria-busy={loading}>
      <h3><FolderOpen size={18} aria-hidden="true" />{t('projectFolder.title')}</h3>
      {loading ? (
        <p className="muted" role="status"><LoaderCircle size={16} className="spinIcon" aria-hidden="true" />{t('projectFolder.loading')}</p>
      ) : error ? (
        <div role="alert">
          <p>{t('projectFolder.error')}</p>
          <button type="button" className="ghost smallBtn" onClick={onRetry}>{t('projectFolder.retry')}</button>
        </div>
      ) : !url ? (
        <p className="muted">{orderNumber ? t('projectFolder.notFound', { number: orderNumber }) : t('projectFolder.noOrder')}</p>
      ) : (
        <>
          <div className="projectFolderActions">
            <a className="secondary projectFolderOpen" href={url} rel="noreferrer">
              <FolderOpen size={17} aria-hidden="true" />{t('projectFolder.open')}
            </a>
            <button type="button" className="ghost" onClick={copyPath} disabled={copyStatus === 'copying'}>
              <Copy size={17} aria-hidden="true" />{t(copyStatus === 'copying' ? 'projectFolder.copying' : 'projectFolder.copy')}
            </button>
          </div>
          <p className="muted projectFolderMatch">{t('projectFolder.matched', { number: orderNumber })}</p>
          <textarea ref={pathRef} rows={2} readOnly dir="ltr" value={folder.folder_path} aria-label={t('projectFolder.path')} />
          <p className="muted projectFolderHelp">{t('projectFolder.help')}</p>
          {copyStatus && copyStatus !== 'copying' && <p role={copyStatus === 'copyError' ? 'alert' : 'status'}>{t(`projectFolder.${copyStatus}`)}</p>}
        </>
      )}
    </section>
  );
}

function ProjectFolderLookup({ project }) {
  const orderNumber = getProjectOrderNumber(project);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ loading: Boolean(orderNumber), folder: null, error: false });
  useEffect(() => {
    if (!orderNumber) return;
    let cancelled = false;
    setState({ loading: true, folder: null, error: false });
    async function load() {
      try {
        const { data, error } = await getProjectNetworkFolder(project.id, orderNumber);
        if (!cancelled) setState({ loading: false, folder: error ? null : data, error: Boolean(error) });
      } catch {
        if (!cancelled) setState({ loading: false, folder: null, error: true });
      }
    }
    load();
    return () => { cancelled = true; };
  }, [project.id, orderNumber, attempt]);
  return <ProjectFolderContent {...state} orderNumber={orderNumber} onRetry={() => setAttempt((value) => value + 1)} />;
}

export default function ProjectFolderLink({ project }) {
  const { isManager, profile } = useAuth();
  if (!isManager) return null;
  // Remount on account/order changes so private results cannot carry over.
  return <ProjectFolderLookup key={`${profile.id}:${project.id}:${getProjectOrderNumber(project)}`} project={project} />;
}
