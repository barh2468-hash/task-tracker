import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import { t } from '../../language/LanguageContext.jsx';
import { releases } from '../releases.js';
import { readLastOpened, releasesForRole, showUpdateDot } from '../model.js';
import { whatsNewPath } from './WhatsNewDialog.jsx';

// Round header button beside the notification bell. The layout re-renders on
// every navigation, so the dot clears as soon as the user leaves the page.
export default function WhatsNewButton({ userId, role, pathname, onOpen, className = '', size = 18 }) {
  useTranslation();
  const visible = releasesForRole(releases, role);
  if (visible.length === 0) return null;
  const active = pathname === whatsNewPath;
  const dot = !active && showUpdateDot(visible, readLastOpened(userId));
  const label = dot ? t('whatsNew.newBadge') : t('whatsNew.title');
  return (
    <button
      type="button"
      className={`notificationBell whatsNewButton${active ? ' active' : ''}${className ? ` ${className}` : ''}`}
      aria-label={label}
      title={label}
      aria-current={active ? 'page' : undefined}
      onClick={() => onOpen(whatsNewPath)}
    >
      <Sparkles size={size} aria-hidden="true" />
      {dot && <span className="whatsNewDot" aria-hidden="true" />}
    </button>
  );
}
