import { readConfig, authorizeUrl, safeGraphUrl, IntakeError } from '../gpr-microsoft/core.js';
import { MAILBOX, normalize } from '../../../src/features/finance/model.js';
export { IntakeError };
export const config = (env) => readConfig(env);
export function connectUrl(cfg, state, challenge) {
  const url = new URL(authorizeUrl(cfg, state, challenge, MAILBOX));
  url.searchParams.set(
    'scope',
    'https://graph.microsoft.com/Mail.ReadWrite https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/User.Read offline_access',
  );
  return url.href;
}
export function hasScopes(scope) {
  const scopes = normalize(scope)
    .split(/\s+/)
    .map((s) => s.replace('https://graph.microsoft.com/', ''));
  return scopes.includes('mail.readwrite') && scopes.includes('mail.send');
}
export async function graph(
  path,
  token,
  { method = 'GET', body, etag, html = false, fetcher = fetch } = {},
) {
  const url = safeGraphUrl(
    path.startsWith('https:') ? path : `https://graph.microsoft.com/v1.0${path}`,
  );
  const response = await fetcher(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Prefer: `outlook.body-content-type="${html ? 'html' : 'text'}", IdType="ImmutableId"`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(etag ? { 'If-Match': etag } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  if (!response.ok)
    throw new IntakeError(
      response.status === 401
        ? 'reconnect'
        : response.status === 403
          ? 'permission_missing'
          : response.status === 404
            ? 'not_found'
            : response.status === 412
              ? 'conflict'
              : response.status === 429
                ? 'throttled'
                : 'microsoft_error',
      response.status === 412 ? 409 : 502,
    );
  return [202, 204].includes(response.status) ? null : response.json();
}
export function plainText(content = '') {
  return String(content)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?\s*>|<\/p>|<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim()
    .slice(0, 100000);
}
export function completionMessage(message) {
  if (message.isDraft || !message.hasAttachments) return false;
  const content = plainText(message.body?.content || message.bodyPreview || '')
    .replace(/["״׳']/g, '')
    .replace(/\s+/g, ' ');
  return (
    /חשבון/.test(content) &&
    /(?:עבודה\s*שבוצעה|עבודה\s*שבוצע|מצורפים\s*הקבצים|מצורפ[יםות]*\s*קבצים)/.test(content) &&
    /(?:תשלום|הנהח|בדיקתך|אישורך)/.test(content)
  );
}
const address = (r) => normalize(r?.emailAddress?.address || r?.address || '');
export function recipients(message, mailbox = MAILBOX) {
  const seen = new Set([normalize(mailbox)]),
    to = [],
    cc = [];
  // Respect Reply-To when present, and include the original To/Cc participants.
  for (const [group, values] of [
    [
      to,
      [
        ...(message.replyTo?.length ? message.replyTo : [message.from]),
        ...(message.toRecipients || []),
      ],
    ],
    [cc, message.ccRecipients || []],
  ]) {
    for (const recipient of values) {
      const email = address(recipient);
      if (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) && !seen.has(email)) {
        seen.add(email);
        group.push({
          emailAddress: {
            address: email,
            name: String(recipient?.emailAddress?.name || '').slice(0, 200),
          },
        });
      }
    }
  }
  if (!to.length && cc.length) to.push(cc.shift());
  return { toRecipients: to, ccRecipients: cc };
}
export const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export function draftBody(text, id, language = 'he') {
  return {
    contentType: 'HTML',
    content: `<div dir="${language === 'he' ? 'rtl' : 'ltr'}">${escapeHtml(text).replace(/\n/g, '<br>')}</div><!--maya-finance:${id}-->`,
  };
}
export const marker = (id) => `maya-finance:${id}`;
export function validScanCursor(raw) {
  const url = new URL(safeGraphUrl(raw));
  if (decodeURIComponent(url.pathname) !== '/v1.0/me/messages')
    throw new IntakeError('graph_url', 502);
  return url.href;
}
