import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Eye, LoaderCircle, X } from 'lucide-react';
import { t } from '../../language/LanguageContext.jsx';
import { useTranslation } from 'react-i18next';

const InlinePdf = lazy(() => import('../../../components/InlinePdf.jsx'));

export default function PdfPreviewModal({ url, downloadUrl = url, fileName, isImage = false, renderInline = false, onClose }) {
  useTranslation();
  const [loaded, setLoaded] = useState(false);
  const [failedUrl, setFailedUrl] = useState(null);
  const closeButton = useRef(null);

  useEffect(() => {
    if (!url) return undefined;
    setLoaded(false);
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [onClose, url]);

  useEffect(() => {
    if (!renderInline || !url) return;
    const previousFocus = document.activeElement;
    closeButton.current?.focus();
    return () => previousFocus?.focus();
  }, [renderInline, url]);

  if (!url) return null;

  return createPortal(
    <div className="pdfPreviewBackdrop">
      <section
        className="pdfPreviewDialog projectDialogControls"
        role="dialog"
        aria-modal="true"
        aria-label={t('תצוגה מקדימה של {{name}}', { name: fileName })}
      >
        <header className="pdfPreviewHeader">
          <div>
            <span className="projectDocumentsEyebrow">{t('תצוגה מקדימה של הקובץ')}</span>
            <h3>
              <Eye size={20} />
              <span title={fileName}>{fileName}</span>
            </h3>
          </div>
          <div className="pdfPreviewActions">
            <a href={downloadUrl} download={fileName} title={t('הורדת הקובץ')}>
              <Download size={17} />
              <span>{t('הורדה')}</span>
            </a>
            <button
              type="button"
              ref={closeButton}
              className="iconOnly"
              onClick={onClose}
              aria-label={t('סגירת תצוגה מקדימה')}
            >
              <X size={19} />
            </button>
          </div>
        </header>
        <div className="pdfPreviewFrame">
          {!renderInline && !loaded && failedUrl !== url && (
            <div className="pdfPreviewLoading" role="status">
              <LoaderCircle size={28} />
              <span>{t('טוען את הקובץ...')}</span>
            </div>
          )}
          {renderInline ? (
            <div className="pdfPreviewInline">
              <Suspense fallback={<p role="status">{t('טוען את הקובץ...')}</p>}>
                <InlinePdf fileId={url} />
              </Suspense>
            </div>
          ) : isImage && failedUrl === url ? (
            <p className="filePreviewUnavailable" role="status">
              {t('הדפדפן לא הצליח להציג את התמונה. אפשר להוריד את הקובץ ולפתוח אותו במכשיר.')}
            </p>
          ) : isImage ? (
            <img
              className="filePreviewImage"
              src={url}
              alt={fileName}
              onLoad={() => setLoaded(true)}
              onError={() => {
                setLoaded(true);
                setFailedUrl(url);
              }}
            />
          ) : (
            <iframe
              src={url}
              title={t('תצוגה מקדימה של {{name}}', { name: fileName })}
              onLoad={() => setLoaded(true)}
            />
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}
