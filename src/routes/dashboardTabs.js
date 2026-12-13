// Maps the old tab-state titles/subtitles onto the new route paths, since
// the sidebar/hero title logic in the original page.tsx switched on a local
// `tab` variable instead of a URL.
export function getTabTitle(pathname, searchParams, isManager) {
  if (pathname === '/app/petty-cash') return 'pettyCash.title';
  if (pathname === '/app/quotes') return 'quotes.title';
  if (pathname === '/app/whats-new') return 'whatsNew.title';
  if (pathname === '/app/overview') return 'סקירה כללית';
  if (pathname === '/app/work-plan') return 'workPlan.title';
  if (pathname === '/app/attendance') return 'שעון נוכחות';
  if (pathname === '/app/my-attendance') return 'דוח הנוכחות שלי';
  if (pathname === '/app/my-notes') return 'ההערות שלי';
  if (pathname === '/app/my-vehicle') return 'הרכב שלי';
  if (pathname === '/app/map') return 'מפה חיה';
  if (pathname === '/app/status-report') return 'דו״ח מצב פרויקטים';
  if (pathname === '/app/equipment') return 'ציוד עובדי שטח';
  if (pathname === '/app/manhole-layout') return 'פרישת שוחות';
  if (pathname === '/app/recent-status-changes') return 'שינויי סטטוס';
  if (pathname === '/app/assignments') return 'פרויקטים משויכים';
  if (pathname === '/app/tasks') return 'משימות פתוחות';
  if (pathname === '/app/gpr') return 'gpr.title';
  if (pathname === '/app/today') return 'היום בשטח';
  if (pathname === '/app/exceptions') return 'דוח חריגות';
  if (pathname === '/app/projects/new') return 'הוספת פרויקט';
  if (pathname === '/app/history') return 'היסטוריית שינויים';
  if (pathname === '/app/report') return 'דוח שעות עובדים';
  if (pathname === '/app/notifications') return 'התראות';
  if (pathname === '/app/chat') return 'צ׳אט פנימי';
  if (pathname === '/app/users') return 'ניהול משתמשים';
  if (pathname === '/app/projects') {
    const filter = searchParams.get('filter') || (isManager ? 'all' : 'mine');
    if (filter === 'all') return 'כל הפרויקטים';
    if (filter === 'unassigned') return 'פרויקטים ללא שיוך';
    if (filter === 'archive') return 'ארכיון פרויקטים';
    return 'הפרויקטים שלי';
  }
  return '';
}

export function getTabSubtitle(isManager, isDrafter) {
  if (isManager) return 'תצוגת ניהול מלאה לפרויקטים, משימות, עובדים והתראות';
  if (isDrafter) return 'תצוגת שרטט לפרויקטים שעברו לשרטוט ושליחה להגהה';
  return 'תצוגת עובד שטח לפרויקטים, שעות עבודה ומשימות';
}

export function isHeroSuppressed(pathname) {
  return (
    pathname === '/app/petty-cash' ||
    pathname === '/app/quotes' ||
    pathname === '/app/overview' ||
    pathname === '/app/work-plan' ||
    pathname === '/app/gpr' ||
    pathname === '/app/attendance' ||
    pathname === '/app/map' ||
    pathname === '/app/status-report' ||
    pathname === '/app/recent-status-changes' ||
    pathname === '/app/equipment' ||
    pathname === '/app/my-vehicle' ||
    pathname.startsWith('/app/vehicles') ||
    pathname === '/app/manhole-layout' ||
    pathname === '/app/chat'
  );
}
