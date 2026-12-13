import { useTranslation } from 'react-i18next';
import { t } from '../features/language/LanguageContext.jsx';
import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  Languages,
  LogOut,
  MessageCircle,
  X,
  AlertCircle,
  CheckCircle,
  Info,
} from 'lucide-react';
import { useAuth } from '../features/auth/useAuth.js';
import { useMessage } from '../context/MessageContext.jsx';
import { useNotifications } from '../features/notifications/NotificationsContext.jsx';
import { useProjectStats } from '../features/projects/hooks/useProjectStats.js';
import { roleLabel } from '../services/supabase.js';
import { getTabTitle, getTabSubtitle, isHeroSuppressed } from './dashboardTabs.js';
import DashboardHero from '../components/DashboardHero.jsx';
import AppBrand from '../components/AppBrand.jsx';
import NotificationsPopover from '../features/notifications/components/NotificationsPopover.jsx';
import GprInboxAlert from '../features/notifications/components/GprInboxAlert.jsx';
import DashboardNavigation from '../components/DashboardNavigation.jsx';
import MobileNavigation from '../components/MobileNavigation.jsx';
import AttendanceEndDialog from '../features/attendance/components/AttendanceEndDialog.jsx';
import ProjectWorkEndDialog from '../features/attendance/components/ProjectWorkEndDialog.jsx';
import ExitWorkDiary from '../features/attendance/components/ExitWorkDiary.jsx';
import ProjectWorkspaceNavigation from '../features/projects/components/ProjectWorkspaceNavigation.jsx';
import { useLanguage } from '../features/language/LanguageContext.jsx';
import { useChat } from '../features/chat/ChatContext.jsx';
import { localeForLanguage } from '../features/language/locale.js';
import { unreadBadgeText } from '../features/chat/inbox.js';
import { languageOptions } from '../features/language/languages.js';
import ViewerInformationPage, { viewerDatasetForPath } from './ViewerInformationPage.jsx';
import WhatsNewDialog from '../features/whats-new/components/WhatsNewDialog.jsx';
import WhatsNewButton from '../features/whats-new/components/WhatsNewButton.jsx';

export default function DashboardLayout() {
  useTranslation();
  const { profile, session, isManager, isAdmin, isDrafter, isViewer, logout } = useAuth();
  const { message, messageTone, setMessage } = useMessage();
  const ToastIcon = messageTone === 'error' ? AlertCircle : messageTone === 'info' ? Info : CheckCircle;
  const { unreadCount } = useNotifications();
  const { unreadChatCount, unreadProjectChatCount, totalUnreadChatCount } = useChat();
  const chatEntryPath = unreadChatCount === 0 && unreadProjectChatCount > 0
    ? '/app/chat?view=projects' : '/app/chat';
  const { language, setLanguage } = useLanguage();
  const { stats } = useProjectStats();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsPopoverPosition, setNotificationsPopoverPosition] = useState(null);
  const notificationBellRef = useRef(null);
  const mobileNotificationBellRef = useRef(null);
  const notificationsPopoverRef = useRef(null);

  useEffect(() => {
    if (!notificationsOpen) return;

    const updatePopoverPosition = () => {
      const isMobile = window.innerWidth <= 1180;
      const bellRect = (isMobile ? mobileNotificationBellRef : notificationBellRef).current?.getBoundingClientRect();
      if (!bellRect) return;

      const viewportPadding = isMobile ? 12 : 14;
      const width = Math.min(380, window.innerWidth - viewportPadding * 2);
      const preferredLeft = !isMobile && language !== 'he' ? bellRect.right - width : bellRect.left;
      const left = Math.max(
        viewportPadding,
        Math.min(preferredLeft, window.innerWidth - width - viewportPadding),
      );

      setNotificationsPopoverPosition({
        top: Math.ceil(bellRect.bottom + 8),
        left: Math.round(left),
        width: Math.floor(width),
      });
    };

    const closeOnOutsidePress = (event) => {
      if (notificationsPopoverRef.current?.contains(event.target) ||
          notificationBellRef.current?.contains(event.target) ||
          mobileNotificationBellRef.current?.contains(event.target)) return;
      setNotificationsOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      setNotificationsOpen(false);
      (window.innerWidth <= 1180 ? mobileNotificationBellRef : notificationBellRef).current?.focus();
    };

    updatePopoverPosition();
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    document.addEventListener('pointerdown', closeOnOutsidePress);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
      document.removeEventListener('pointerdown', closeOnOutsidePress);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [language, notificationsOpen]);

  function openTab(path) {
    navigate(path === '/app/chat' ? chatEntryPath : path);
  }

  function openWhatsNew(path) {
    setNotificationsOpen(false);
    navigate(path);
  }

  function toggleChat() {
    if (location.pathname === '/app/chat') {
      const returnTo = location.state?.chatReturnTo;
      navigate(
        typeof returnTo === 'string' && returnTo.startsWith('/app/') && returnTo !== '/app/chat'
          ? returnTo
          : '/app/attendance',
      );
    } else {
      navigate(chatEntryPath, {
        state: {
          chatReturnTo: `${location.pathname}${location.search}${location.hash}`,
        },
      });
    }
  }

  const isProjectWorkspace =
    location.pathname === '/app/projects' ||
    location.pathname.startsWith('/app/projects/') ||
    location.pathname === '/app/assignments';
  const navActive = (path) => location.pathname === path;

  const tabTitle = getTabTitle(location.pathname, searchParams, isManager || isViewer);
  const tabSubtitle = isViewer ? t('viewer.role') : getTabSubtitle(isManager, isDrafter);
  const projectDetailOpen = location.pathname === '/app/projects' && searchParams.has('project');
  const showHero = !isHeroSuppressed(location.pathname) && !projectDetailOpen && location.pathname !== '/app/viewer-information';

  return (
    <main
      className={`page${location.pathname === '/app/chat' ? ' chatPage' : ''}${
        location.pathname === '/app/attendance' ? ' attendanceClockShell' : ''
      }`}
    >
      <header className="topbar">
        <AppBrand />
        <div className="userRow">
          <label className="languageToggle" title={t('שפה')}>
            <Languages size={18} />
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              aria-label={t('שפה')}
            >
              {languageOptions.map(({ code, labelKey }) => (
                <option key={code} value={code} lang={code}>{t(labelKey)}</option>
              ))}
            </select>
          </label>
          <WhatsNewButton
            userId={session?.user?.id}
            role={profile?.role}
            pathname={location.pathname}
            onOpen={openWhatsNew}
          />
          <div className="notificationWrap">
            <button
              ref={notificationBellRef}
              className={`notificationBell ${notificationsOpen ? 'active' : ''}`}
              onClick={() => isViewer ? navigate('/app/notifications') : setNotificationsOpen((open) => !open)}
              title={t('התראות')}
              aria-expanded={notificationsOpen}
              aria-controls="notifications-popover"
            >
              <Bell size={18} />
              {unreadCount > 0 && <span>{unreadCount}</span>}
            </button>
          </div>
          <div className="avatar">{profile?.full_name?.[0] || t('ע')}</div>
          <div>
            <b>{profile?.full_name || session?.user?.email}</b>
            <p className="muted">{profile ? t(roleLabel[profile.role]) : t('משתמש')}</p>
          </div>
          <button className="secondary" onClick={logout}>
            <LogOut size={16} />{' '}
            {t('התנתקות')}
          </button>
        </div>
      </header>

      <button
        ref={mobileNotificationBellRef}
        type="button"
        className={`notificationBell mobileNotificationBell${notificationsOpen || navActive('/app/notifications') ? ' active' : ''}`}
        aria-label={unreadCount > 0 ? `${t('התראות')} (${unreadCount})` : t('התראות')}
        aria-expanded={notificationsOpen}
        aria-controls="notifications-popover"
        onClick={() => isViewer ? navigate('/app/notifications') : setNotificationsOpen((open) => !open)}
      >
        <Bell size={21} aria-hidden="true" />
        {unreadCount > 0 && <span aria-hidden="true">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
      <WhatsNewButton
        className="mobileNotificationBell mobileWhatsNewButton"
        size={21}
        userId={session?.user?.id}
        role={profile?.role}
        pathname={location.pathname}
        onOpen={openWhatsNew}
      />

      <GprInboxAlert onNavigate={navigate} />
      {notificationsOpen && (
        <NotificationsPopover
          containerRef={notificationsPopoverRef}
          position={notificationsPopoverPosition}
          onClose={() => setNotificationsOpen(false)}
          onOpenFullPage={() => {
            openTab('/app/notifications');
            setNotificationsOpen(false);
          }}
          onNavigate={(path) => {
            setNotificationsOpen(false);
            navigate(path);
          }}
        />
      )}

      <section className="container layout">
        <aside id="main-navigation" className="sidebar sidebarCompact" aria-label={t('תפריט ראשי')}>
          <DashboardNavigation
            quoteUserId={session?.user?.id}
            isViewer={isViewer}
            role={profile ? t(roleLabel[profile.role]) : t('משתמש')}
            isManager={isManager}
            isAdmin={isAdmin}
            isDrafter={isDrafter}
            pathname={location.pathname}
            isProjectWorkspace={isProjectWorkspace}
            stats={stats}
            unreadCount={unreadCount}
            unreadChatCount={totalUnreadChatCount}
            onOpenTab={openTab}
          />
        </aside>
        <section className="mainContent">
          {isViewer && <p className="card" role="status">{t('viewer.readOnly')}</p>}
          {showHero && <DashboardHero title={tabTitle} subtitle={tabSubtitle} widget={isViewer ? null : undefined} />}

          {message && (
            <div
              className={`appToast ${messageTone}`}
              role={messageTone === 'error' ? 'alert' : 'status'}
              aria-live={messageTone === 'error' ? 'assertive' : 'polite'}
            >
              <span className="appToastIcon" aria-hidden="true">
                <ToastIcon size={18} />
              </span>
              <p>{message}</p>
              <button
                className="appToastClose"
                onClick={() => setMessage('')}
                aria-label={t('סגירת הודעה')}
              >
                <X size={16} />
              </button>
            </div>
          )}

          {isProjectWorkspace && !projectDetailOpen && <ProjectWorkspaceNavigation stats={stats} />}
          {isViewer && viewerDatasetForPath(location.pathname)
            ? <ViewerInformationPage initialDataset={viewerDatasetForPath(location.pathname)} />
            : <Outlet />}
        </section>
      </section>

      <button
        type="button"
        className={`floatingChatButton ${navActive('/app/chat') ? 'active' : ''}`}
        onClick={toggleChat}
        aria-pressed={navActive('/app/chat')}
        aria-label={
          totalUnreadChatCount > 0
            ? t('צ׳אט פנימי, {{value0}} הודעות חדשות', {
                value0: totalUnreadChatCount.toLocaleString(localeForLanguage(language)),
              })
            : t('צ׳אט פנימי')
        }
        title={t('צ׳אט פנימי')}
      >
        <MessageCircle size={27} aria-hidden="true" />
        {totalUnreadChatCount > 0 && (
          <span className="floatingChatBadge" aria-hidden="true">
            {unreadBadgeText(totalUnreadChatCount, localeForLanguage(language))}
          </span>
        )}
      </button>

      <MobileNavigation
        quoteUserId={session?.user?.id}
        isViewer={isViewer}
        role={profile ? t(roleLabel[profile.role]) : t('משתמש')}
        displayName={profile?.full_name || session?.user?.email}
        isManager={isManager}
        isAdmin={isAdmin}
        isDrafter={isDrafter}
        pathname={location.pathname}
        isProjectWorkspace={isProjectWorkspace}
        stats={stats}
        unreadChatCount={totalUnreadChatCount}
        onLogout={logout}
        onOpenMore={() => setNotificationsOpen(false)}
        onOpenTab={(path) => {
          setNotificationsOpen(false);
          if (path === '/app/chat' && location.pathname !== '/app/chat') {
            navigate(chatEntryPath, { state: { chatReturnTo: `${location.pathname}${location.search}${location.hash}` } });
          } else openTab(path);
        }}
      />
      <AttendanceEndDialog />
      <ProjectWorkEndDialog />
      <ExitWorkDiary />
      {session?.user?.id && profile?.role && (
        <WhatsNewDialog
          key={session.user.id}
          userId={session.user.id}
          role={profile.role}
          pathname={location.pathname}
        />
      )}
    </main>
  );
}
