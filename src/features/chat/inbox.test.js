import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { transformSync } from 'esbuild';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18next from 'i18next';
import { createClient } from '@supabase/supabase-js';
import { heTranslations, enTranslations, elTranslations } from '../language/resources.js';
import { localeForLanguage } from '../language/locale.js';
import { languageOptions } from '../language/languages.js';
import { newestMessageFirst, unreadBadgeText, unreadMessageTotal } from './inbox.js';
import * as chatEvents from './chatEvents.js';
import * as drafts from './drafts.js';
import * as receipts from './receipts.js';
import { initials } from './initials.js';

const require = createRequire(import.meta.url);
const Empty = () => null;

// Render the real navigation and chat list with controlled inbox responses.
// API/auth dependencies are replaced; no live messages are sent or marked read.
function component(file, imports, exportName = 'default') {
  const state = [];
  const effects = [];
  let mounted = false;
  let index = 0;
  const react = { ...React,
    useState(initial) {
      const slot = index++;
      if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial;
      return [state[slot], (next) => { state[slot] = typeof next === 'function' ? next(state[slot]) : next; }];
    },
    useEffect(effect) { if (!mounted) effects.push(effect); },
    useMemo: (callback) => callback(), useRef(current) {
      const slot = index++;
      if (!(slot in state)) state[slot] = { current };
      return state[slot];
    },
  };
  const source = readFileSync(new URL(file, import.meta.url), 'utf8');
  const module = { exports: {} };
  new Function('require', 'module', 'exports', transformSync(source,
    { loader: 'jsx', jsx: 'automatic', format: 'cjs' }).code)((name) => {
    if (name === 'react') return react;
    if (name === 'react-i18next') return { useTranslation() {} };
    if (name.endsWith('.css')) return {};
    if (name in imports) return { __esModule: true, ...imports[name] };
    if (name.endsWith('.jsx')) return { __esModule: true, default: Empty };
    return require(name);
  }, module, module.exports);
  const render = (props) => { index = 0; return module.exports[exportName](props); };
  render.mount = () => { mounted = true; effects.splice(0).forEach((effect) => effect()); };
  return render;
}

function elements(tree, predicate) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap((child) => elements(child, predicate));
  return [...(predicate(tree) ? [tree] : []), ...elements(tree.props?.children, predicate)];
}

test('unread totals include personal and project messages and exclude muted rooms', () => {
  const personal = [{ unread_count: '2' }, { unread_count: 1 }, {}];
  const rooms = [{ unread_count: '4' }, { unread_count: 20, muted: true }];
  assert.equal(unreadMessageTotal(personal), 3);
  assert.equal(unreadMessageTotal(rooms, { excludeMuted: true }), 4);
  assert.equal(unreadMessageTotal([]), 0);
  assert.equal(unreadMessageTotal([{ unread_count: 0 }]), 0);
});

test('newest messages sort by actual instant with quiet projects last', () => {
  const rooms = [
    { id: 'old', last_message_at: '2026-12-06T09:00:00Z' },
    { id: 'quiet' },
    { id: 'new', last_message_at: '2026-12-06T10:30:00+00:00' },
    { id: 'offset', last_message_at: '2026-12-06T12:00:00+02:00' },
  ];
  assert.deepEqual([...rooms].sort(newestMessageFirst).map((room) => room.id), ['new', 'offset', 'old', 'quiet']);
  rooms[0] = { ...rooms[0], last_message_at: '2026-12-06T11:00:00Z' };
  assert.equal([...rooms].sort(newestMessageFirst)[0].id, 'old', 'incoming message moves its project first');
});

test('inbox refresh and marking conversations read update the shared total', async () => {
  const personal = [{ id: 'personal', unread_count: 2 }];
  const rooms = [{ conversation_id: 'project', unread_count: 3 },
    { conversation_id: 'muted', unread_count: 9, muted: true }];
  let refresh;
  const Provider = component('./ChatContext.jsx', {
    '../auth/useAuth.js': { useAuth: () => ({ profile: { id: 'me' } }) },
    '../../context/MessageContext.jsx': { useMessage: () => ({ setMessage() {} }) },
    '../../hooks/useRealtimeRefresh.js': { useRealtimeRefresh: ({ onRefresh }) => { refresh = onRefresh; } },
    '../../services/api/chat.js': {
      getChatConversations: async () => ({ data: structuredClone(personal) }),
      getProjectChatInbox: async () => ({ data: structuredClone(rooms) }),
      markChatConversationRead: async () => ({ error: null }),
    },
    './chatEvents.js': chatEvents,
    './inbox.js': { unreadMessageTotal },
    '../notifications/NotificationsContext.jsx': { useNotifications: () => ({ unreadCount: 0 }) },
  }, 'ChatProvider');
  const snapshot = () => Provider({ children: null }).props.value;
  assert.equal(snapshot().totalUnreadChatCount, 0);
  await refresh();
  assert.equal(snapshot().totalUnreadChatCount, 5);
  await snapshot().markConversationRead('project');
  assert.equal(snapshot().totalUnreadChatCount, 2);
  assert.equal(snapshot().projectRooms[1].unread_count, 9, 'muted counts stay available on the room');
  await snapshot().markConversationRead('personal');
  assert.equal(snapshot().totalUnreadChatCount, 0);
  rooms[0].unread_count = 4;
  await refresh();
  assert.equal(snapshot().totalUnreadChatCount, 6, 'new server counts arrive on refresh');
});

test('bulk read request targets only the current user, without the displayed inbox limit', async () => {
  const requests = [];
  const supabase = createClient('https://chat-test.supabase.co', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, options) => {
      requests.push({ url: new URL(url), options });
      return new Response(null, { status: 204 });
    } },
  });
  const module = { exports: {} };
  const source = transformSync(readFileSync(new URL('../../services/api/chat.js', import.meta.url), 'utf8'), { format: 'cjs' }).code;
  new Function('require', 'module', 'exports', source)(
    (name) => name === '../supabase.js' ? { supabase } : {}, module, module.exports,
  );
  const cutoff = '2026-12-06T10:00:00.000Z';
  assert.equal((await module.exports.markAllChatConversationsRead('me', cutoff)).error, null);
  assert.equal(requests.length, 1);
  const { url, options } = requests[0];
  assert.equal(url.pathname, '/rest/v1/chat_members');
  assert.equal(options.method, 'PATCH');
  assert.equal(url.searchParams.get('user_id'), 'eq.me');
  assert.equal(url.searchParams.get('or'), `(last_read_at.is.null,last_read_at.lt.${cutoff})`);
  assert.equal(url.searchParams.has('conversation_id'), false);
  assert.equal(url.searchParams.has('limit'), false);
  assert.deepEqual(JSON.parse(options.body), { last_read_at: cutoff });
});

test('mark all read clears both lists, preserves incoming messages and reports failures', async (context) => {
  context.mock.method(console, 'warn', () => {});
  let personal = [{ id: 'personal', unread_count: 2 }];
  let rooms = [{ conversation_id: 'project', unread_count: 3 }, { conversation_id: 'muted', unread_count: 8, muted: true }];
  let refresh;
  let finish;
  let calls = 0;
  let failure;
  const messages = [];
  const Provider = component('./ChatContext.jsx', {
    '../auth/useAuth.js': { useAuth: () => ({ profile: { id: 'me' } }) },
    '../language/LanguageContext.jsx': { t: (key) => enTranslations[key] },
    '../../context/MessageContext.jsx': { useMessage: () => ({ setMessage: (...args) => messages.push(args) }) },
    '../../hooks/useRealtimeRefresh.js': { useRealtimeRefresh: ({ onRefresh }) => { refresh = onRefresh; } },
    '../../services/api/chat.js': {
      getChatConversations: async () => ({ data: structuredClone(personal) }),
      getProjectChatInbox: async () => ({ data: structuredClone(rooms) }),
      markAllChatConversationsRead: async (id, cutoff) => {
        calls++;
        assert.equal(id, 'me');
        assert.ok(Number.isFinite(Date.parse(cutoff)));
        if (failure === 'throw') throw new Error('offline');
        if (failure === 'result') return { error: new Error('denied') };
        await new Promise((resolve) => { finish = resolve; });
        personal = personal.map((item) => ({ ...item, unread_count: 0 }));
        rooms = rooms.map((item) => ({ ...item, unread_count: 0 }));
        // A new message arrives after the captured cutoff, before the refresh.
        rooms.push({ conversation_id: 'incoming', unread_count: 1, last_message_at: new Date(Date.parse(cutoff) + 1000).toISOString() });
        return { error: null };
      },
    },
    './chatEvents.js': chatEvents, './inbox.js': { unreadMessageTotal },
    '../notifications/NotificationsContext.jsx': { useNotifications: () => ({ unreadCount: 0 }) },
  }, 'ChatProvider');
  const snapshot = () => Provider({ children: null }).props.value;
  snapshot();
  await refresh();
  const pending = snapshot().markAllChatsRead();
  assert.equal(snapshot().markAllChatsReadBusy, true);
  assert.equal(await snapshot().markAllChatsRead(), false, 'double click does not submit twice');
  assert.equal(calls, 1);
  finish();
  assert.equal(await pending, true);
  assert.equal(snapshot().markAllChatsReadBusy, false);
  assert.equal(snapshot().totalUnreadChatCount, 1, 'the incoming message remains unread');
  assert.equal(snapshot().conversations[0].unread_count, 0);
  assert.equal(snapshot().projectRooms[1].unread_count, 0, 'muted rooms are included');
  assert.deepEqual(messages.at(-1), [enTranslations['chat.markAllReadSuccess'], 'success']);
  for (failure of ['result', 'throw']) {
    assert.equal(await snapshot().markAllChatsRead(), false);
    assert.equal(snapshot().totalUnreadChatCount, 1, 'failed requests do not clear unread counts');
    assert.equal(snapshot().markAllChatsReadBusy, false, 'failure allows retry');
    assert.deepEqual(messages.at(-1), [enTranslations['chat.markAllReadError'], 'error']);
  }
});

test('desktop, mobile, project ordering and language changes use the real components', async () => {
  let language = 'he';
  const i18n = i18next.createInstance();
  await i18n.init({ lng: language, fallbackLng: false, keySeparator: false, nsSeparator: false,
    interpolation: { escapeValue: false }, resources: {
      he: { translation: heTranslations }, en: { translation: enTranslations }, el: { translation: elTranslations },
    } });
  const languageModule = { t: (key, options) => i18n.t(key, { defaultValue: key, ...options }),
    useLanguage: () => ({ language, setLanguage() {} }) };
  let chat;
  let markAllCalls = 0;
  const navigations = [];
  let pathname = '/app/chat';
  const params = new URLSearchParams('view=projects');
  const router = { useNavigate: () => (...args) => navigations.push(args),
    useSearchParams: () => [params, () => {}],
    useLocation: () => ({ pathname, search: '', hash: '' }) };
  const user = { profile: { id: 'me', full_name: 'Test user', role: 'manager' },
    session: { user: { id: 'me' } }, isManager: true, isAdmin: false, isDrafter: false, logout() {} };
  const projects = [
    { id: 'older', name: 'Project Older', status: 'חדש' },
    { id: 'newest', name: 'Project Newest Ω', status: 'חדש', is_archived: true },
    { id: 'muted', name: 'Project Muted', status: 'חדש' },
    { id: 'quiet', name: 'Project Quiet', status: 'חדש' },
  ];
  const common = {
    'react-router-dom': router,
    '../features/language/LanguageContext.jsx': languageModule,
    '../features/language/locale.js': { localeForLanguage },
    '../features/language/languages.js': { languageOptions },
    '../features/auth/useAuth.js': { useAuth: () => user },
    '../features/chat/inbox.js': { newestMessageFirst, unreadBadgeText },
    '../features/chat/ChatContext.jsx': { useChat: () => chat },
    '../features/projects/ProjectsContext.jsx': { useProjects: () => ({ projects, workers: [] }) },
    '../context/MessageContext.jsx': { useMessage: () => ({ setMessage() {} }) },
    '../services/supabase.js': { roleLabel: { manager: 'מנהל' } },
  };
  const Navigation = component('../../components/DashboardNavigation.jsx', {
    ...common, '../features/quotes/access.js': { canUseQuotes: () => false },
  });
  const Mobile = component('../../components/MobileNavigation.jsx', {
    ...common, './DashboardNavigation.jsx': { default: Navigation },
    '../features/attendance/AttendanceContext.jsx': { useAttendance: () => ({ myAttendanceSessions: [] }) },
  });
  const Page = component('../../routes/ChatPage.jsx', {
    ...common, '../features/chat/drafts.js': drafts, '../features/chat/chatEvents.js': chatEvents,
    '../features/chat/initials.js': { initials }, '../features/chat/receipts.js': receipts,
    '../components/StatusPill.jsx': { getStatusClass: () => 'new' },
    '../features/projects/utils/projectName.js': { projectName: (project) => project?.name },
    '../utils/navigation.js': { projectDiscussionPath: (id) => `/app/projects?project=${id}&tab=discussion` },
  });
  router.Outlet = function ChatOutlet() { return React.createElement(Page); };
  const Layout = component('../../routes/DashboardLayout.jsx', {
    ...common, '../components/DashboardNavigation.jsx': { default: Navigation },
    '../components/MobileNavigation.jsx': { default: Mobile },
    '../features/notifications/NotificationsContext.jsx': { useNotifications: () => ({ unreadCount: 0 }) },
    '../features/projects/hooks/useProjectStats.js': { useProjectStats: () => ({ stats: { openTasks: 0 } }) },
    './dashboardTabs.js': { getTabTitle: () => '', getTabSubtitle: () => '', isHeroSuppressed: () => true },
    './ViewerInformationPage.jsx': { default: Empty, viewerDatasetForPath: () => null },
  });
  function setInbox(personal, project) {
    const rooms = [
      { project_id: 'older', project_name: projects[0].name, last_message_at: '2026-12-05T10:00:00Z', unread_count: 0 },
      { project_id: 'newest', project_name: projects[1].name, last_message_at: '2026-12-06T10:00:00Z', unread_count: project },
      { project_id: 'muted', project_name: projects[2].name, last_message_at: '2026-12-04T10:00:00Z', unread_count: 12, muted: true },
    ].map((room) => ({ ...room, last_message_kind: 'message', last_message_body: 'Test message', project_status: 'חדש' }));
    chat = { conversations: [{ id: 'personal', title: 'Personal chat', unread_count: personal }],
      listReadStates: new Map(), chatAvailable: true, chatLoading: false,
      projectRooms: rooms, projectRoomsLoaded: true, projectChatAvailable: true,
      projectRoomsByProjectId: new Map(rooms.map((room) => [room.project_id, room])),
      unreadChatCount: personal, unreadProjectChatCount: unreadMessageTotal(rooms, { excludeMuted: true }),
      totalUnreadChatCount: personal + unreadMessageTotal(rooms, { excludeMuted: true }) };
    chat.markAllChatsRead = () => { markAllCalls++; };
  }
  for (const nextLanguage of ['he', 'en', 'el']) {
    language = nextLanguage;
    await i18n.changeLanguage(language);
    const locale = localeForLanguage(language);
    for (const [scenario, personal, project] of [['project', 0, 3], ['personal', 2, 0], ['combined', 2, 3], ['large', 2, 123], ['read', 0, 0]]) {
      setInbox(personal, project);
      const total = personal + project;
      const markAllButton = elements(Page(), (el) => el.props?.className === 'secondary chatMarkAllReadButton')[0];
      assert.equal(markAllButton.props.disabled, false, 'muted unread messages also enable mark all');
      assert.equal(renderToStaticMarkup(markAllButton).includes(languageModule.t('chat.markAllRead')), true);
      markAllButton.props.onClick();
      assert.ok(markAllCalls > 0);
      for (const key of ['chat.markAllRead', 'chat.markAllReadBusy', 'chat.markAllReadSuccess', 'chat.markAllReadError']) {
        assert.ok(i18n.exists(key));
        if (language !== 'he') assert.doesNotMatch(languageModule.t(key), /[\u0590-\u05ff]/);
      }
      const tree = Layout();
      const floating = elements(tree, (el) => el.props?.className?.startsWith('floatingChatButton'))[0];
      const expectedLabel = total ? languageModule.t('צ׳אט פנימי, {{value0}} הודעות חדשות', {
        value0: total.toLocaleString(locale),
      }) : languageModule.t('צ׳אט פנימי');
      assert.equal(floating.props['aria-label'], expectedLabel);
      assert.equal(elements(floating, (el) => el.props?.className === 'floatingChatBadge').length, total ? 1 : 0);
      const html = renderToStaticMarkup(tree);
      assert.ok(!html.includes('{{'), 'all labels interpolate');
      if (language !== 'he') assert.doesNotMatch(expectedLabel, /[\u0590-\u05ff]/);
      assert.ok(html.includes(`class="sidebarNavText">${languageModule.t('צ׳אט')}</span>`), 'desktop sidebar has a chat entry');
      if (total) assert.match(html, /class="navBtn[^"]*"[^>]*aria-label=/, 'sidebar announces unread messages');
      const mobileStart = html.indexOf('<nav class="mobileBottomNav"');
      const mobileHtml = html.slice(mobileStart, html.indexOf('</nav>', mobileStart));
      assert.equal(mobileHtml.includes('mobileBottomBadge'), total > 0, 'mobile badge reflects the combined count');
      if (total) {
        assert.ok(mobileHtml.includes(`aria-label="${expectedLabel}"`));
        assert.ok(mobileHtml.includes(`>${unreadBadgeText(total, locale)}</span>`));
        assert.ok(html.includes(`class="floatingChatBadge" aria-hidden="true">${unreadBadgeText(total, locale)}`));
      }
      const preview = process.env.CHAT_PREVIEW_DIR;
      if (preview) {
        mkdirSync(preview, { recursive: true });
        const styles = ['styles/tokens.css', 'styles/globals.css', 'styles/ui.css', 'styles/navigation.css',
          'styles/mobile-navigation.css', 'features/projects/project-workspace.css', 'features/chat/chat.css']
          .map((path) => `<link rel="stylesheet" href="/src/${path}">`).join('');
        writeFileSync(`${preview}/${language}-${scenario}.html`, `<!doctype html><html lang="${language}" dir="${language === 'he' ? 'rtl' : 'ltr'}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Chat unread check</title>${styles}</head><body class="${language === 'he' ? '' : 'language-en'}">${html}</body></html>`);
      }
    }
    setInbox(0, 3);
    chat.markAllChatsReadBusy = true;
    const busyButton = elements(Page(), (el) => el.props?.className === 'secondary chatMarkAllReadButton')[0];
    assert.equal(busyButton.props.disabled, true);
    assert.equal(busyButton.props['aria-busy'], true);
    assert.ok(renderToStaticMarkup(busyButton).includes(languageModule.t('chat.markAllReadBusy')));
    chat.markAllChatsReadBusy = false;
    const rows = () => elements(Page(), (el) => el.props?.className?.includes('chatProjectRow'));
    assert.deepEqual(rows().map((row) => row.key), ['newest', 'older', 'muted']);
    const search = elements(Page(), (el) => el.type === 'input')[0];
    search.props.onChange({ target: { value: 'Project' } });
    assert.deepEqual(rows().map((row) => row.key), ['newest', 'older', 'muted', 'quiet'], 'search uses recency before archive status');
    search.props.onChange({ target: { value: '' } });
    chat.projectRooms[0].last_message_at = '2026-12-06T11:00:00Z';
    assert.equal(rows()[0].key, 'older', 'refresh moves the newly active project to the top');
    pathname = '/app/overview';
    elements(Layout(), (el) => el.props?.className?.startsWith('floatingChatButton'))[0].props.onClick();
    assert.equal(navigations.at(-1)[0], '/app/chat?view=projects', 'project-only unread opens project chats');
    pathname = '/app/chat';
    setInbox(0, 0);
    chat.projectRooms.forEach((room) => { room.unread_count = 0; });
    assert.equal(elements(Page(), (el) => el.props?.className === 'secondary chatMarkAllReadButton')[0].props.disabled, true);
  }
});
