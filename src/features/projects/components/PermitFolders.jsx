import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Eye, FileText, Folder, ChevronDown } from 'lucide-react';
import { t, useLanguage } from '../../language/LanguageContext.jsx';
import { localeForLanguage } from '../../language/locale.js';
import PdfPreviewModal from './PdfPreviewModal.jsx';
import './permit-folders.css';

export default function PermitFolders({ companies, files, links = {}, resolveFileLink }) {
  useTranslation();
  const { language } = useLanguage();
  const locale = localeForLanguage(language);
  const [preview, setPreview] = useState(null);
  const [requesting, setRequesting] = useState(null);
  const [linkError, setLinkError] = useState(false);
  const closePreview = useCallback(() => setPreview(null), []);
  const compare = new Intl.Collator(locale, { numeric: true }).compare;
  const groups = new Map(companies.map((company) => [company, []]));
  for (const file of files) groups.get(file.company)?.push(file);

  async function openFromStorage(file, download) {
    setRequesting(file.id);
    setLinkError(false);
    try {
      if (download) {
        window.location.assign(await resolveFileLink(file, true));
      } else {
        const [view, downloadUrl] = await Promise.all([resolveFileLink(file), resolveFileLink(file, true)]);
        setPreview({ file, view, download: downloadUrl });
      }
    } catch {
      setLinkError(true);
    } finally {
      setRequesting(null);
    }
  }

  if (!companies.length) return <p className="permitEmpty">{t('permits.empty')}</p>;

  return (
    <>
      {requesting !== null && <p role="status">{t('טוען את הקובץ...')}</p>}
      {linkError && <p role="alert">{t('permits.linkError')}</p>}
      <ul className="permitFolders" aria-label={t('permits.folders')}>
        {[...groups.keys()].sort(compare).map((company) => {
          const companyFiles = groups.get(company).sort((a, b) => compare(a.source_path, b.source_path));
          return (
            <li key={company}>
              <details>
                <summary>
                  <Folder size={20} aria-hidden="true" />
                  <bdi>{company}</bdi>
                  <small>{t('permits.count', { count: companyFiles.length, amount: companyFiles.length.toLocaleString(locale) })}</small>
                  <ChevronDown className="permitChevron" size={17} aria-hidden="true" />
                </summary>
                {companyFiles.length === 0 ? (
                  <p className="permitEmpty">{t('permits.noPdf')}</p>
                ) : (
                  <ul className="permitFiles">
                    {companyFiles.map((file) => {
                      const { view, download } = links[file.id] || {};
                      const name = file.file_name;
                      const subfolder = file.source_path.split('/').slice(1, -1).join(' / ');
                      return (
                        <li key={file.id} className="permitFile">
                          <FileText size={18} aria-hidden="true" />
                          <div>
                            <bdi>{name}</bdi>
                            {subfolder && <small dir="auto">{subfolder}</small>}
                          </div>
                          <div className="permitFileActions">
                            {(view || resolveFileLink) && (
                              <button type="button" className="ghost" aria-label={t('permits.openFile', { name })}
                                disabled={requesting !== null}
                                onClick={() => view ? setPreview({ file, view, download }) : openFromStorage(file, false)}>
                                <Eye size={15} aria-hidden="true" /> {t('permits.view')}
                              </button>
                            )}
                            {download && (
                              <a href={download} download={name} aria-label={t('permits.downloadFile', { name })}>
                                <Download size={15} aria-hidden="true" /> {t('permits.download')}
                              </a>
                            )}
                            {!download && resolveFileLink && (
                              <button type="button" className="ghost" aria-label={t('permits.downloadFile', { name })}
                                disabled={requesting !== null} onClick={() => openFromStorage(file, true)}>
                                <Download size={15} aria-hidden="true" /> {t('permits.download')}
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </details>
            </li>
          );
        })}
      </ul>
      {preview && (
        <PdfPreviewModal url={preview.view}
          downloadUrl={preview.download} fileName={preview.file.file_name} renderInline onClose={closePreview} />
      )}
    </>
  );
}
