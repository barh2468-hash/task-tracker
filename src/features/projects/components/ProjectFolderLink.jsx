import { useTranslation } from 'react-i18next';
import { Copy, FolderOpen } from 'lucide-react';
import { useAuth } from '../../auth/useAuth.js';
import { t, useLanguage } from '../../language/LanguageContext.jsx';
import { getProjectOrderNumber } from '../utils/projectOrderNumber.js';
import { folderOpenUrl } from '../utils/networkFolders.js';
import './project-folder.css';

export function ProjectFolderContent({ orderNumber }) {
  useTranslation();
  const { language } = useLanguage();
  const url = folderOpenUrl(orderNumber, language);
  if (!url) return null;

  return (
    <section className="projectFolder" aria-label={t('projectFolder.title')}>
      <div className="projectFolderActions">
        <a className="projectFolderOpen" href={url} rel="noreferrer">
          <FolderOpen size={17} aria-hidden="true" />{t('projectFolder.open')}
        </a>
        <a className="projectFolderOpen projectFolderCopy" href={folderOpenUrl(orderNumber, language, 'copy')} rel="noreferrer">
          <Copy size={17} aria-hidden="true" />{t('projectFolder.copy')}
        </a>
      </div>
    </section>
  );
}

export default function ProjectFolderLink({ project }) {
  const { isManager, isDrafter } = useAuth();
  if (!isManager && !isDrafter) return null;
  return <ProjectFolderContent orderNumber={getProjectOrderNumber(project)} />;
}
