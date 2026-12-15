import { createClient } from 'jsr:@supabase/supabase-js@2';
import { sendEmail } from '../_shared/smtp.ts';
import webpush from 'npm:web-push@3.6.7';

const bucketName = 'project-permits';
const maxFileBytes = 50 * 1024 * 1024;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const shaPattern = /^[0-9a-f]{64}$/;
const reply = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store' },
});

function secureEquals(left: string, right: string) {
  if (!left || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

function client() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function hash(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function part(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 255 &&
    value !== '.' && value !== '..' && !/[\\/:\u0000-\u001f]/.test(value);
}

async function permit(projectId: string, payload: Record<string, unknown>) {
  const { relative, size, sha } = payload;
  if (typeof relative !== 'string' || relative.length > 2000 || typeof size !== 'number' ||
      !Number.isInteger(size) || size < 1 || size > maxFileBytes || typeof sha !== 'string' || !shaPattern.test(sha)) {
    return null;
  }
  const parts = relative.split('/');
  const name = parts.at(-1)!;
  if (parts.length < 2 || !parts.every(part) || !/\.pdf$/i.test(name)) return null;
  return {
    company: parts[0], source_path: relative, file_name: name, file_size: size,
    file_path: `${projectId}/${await hash(relative)}-${sha}.pdf`,
  };
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const copy = {
  he: { subject: 'מסמך היתר חדש', body: 'נוסף מסמך היתר בתיקיית החברה', project: 'פרויקט', open: 'פתיחת לשונית ההיתרים' },
  en: { subject: 'New permit document', body: 'A permit document was added to the company folder', project: 'Project', open: 'Open the permits tab' },
  el: { subject: 'Νέο έγγραφο άδειας', body: 'Προστέθηκε έγγραφο άδειας στον φάκελο της εταιρείας', project: 'Έργο', open: 'Άνοιγμα της καρτέλας αδειών' },
};

function isSupportedPushEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && (
      url.hostname === 'fcm.googleapis.com' ||
      url.hostname === 'updates.push.services.mozilla.com' ||
      url.hostname === 'push.apple.com' || url.hostname.endsWith('.push.apple.com') ||
      url.hostname.endsWith('.notify.windows.com')
    );
  } catch {
    return false;
  }
}

async function deliverPush(admin: ReturnType<typeof client>) {
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!publicKey || !privateKey) throw new Error('Permit push credentials are unavailable');
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') || 'mailto:office@maya-tm.com', publicKey, privateKey);
  const { data: jobs, error } = await admin.rpc('claim_project_permit_push');
  if (error) throw error;
  let sent = 0;
  for (let index = 0; index < jobs.length; index += 5) {
    await Promise.all(jobs.slice(index, index + 5).map(async (job: {
      id: string; notification_id: string; subscription_id: string; endpoint: string;
      p256dh: string; auth: string; project_id: string; project_name: string; company: string;
      language?: keyof typeof copy; attempts: number;
    }) => {
      const language = job.language && Object.hasOwn(copy, job.language) ? job.language : 'he';
      const labels = copy[language];
      let status = 'skipped';
      let providerStatus: number | null = null;
      if (isSupportedPushEndpoint(job.endpoint)) {
        try {
          const result = await webpush.sendNotification({
            endpoint: job.endpoint,
            keys: { p256dh: job.p256dh, auth: job.auth },
          }, JSON.stringify({
            title: `${labels.subject} · ${job.project_name}`,
            body: `${labels.body} — ${job.company}`,
            tag: `permit-${job.notification_id}`,
            lang: language,
            renotify: false,
            url: `/app/projects?project=${encodeURIComponent(job.project_id)}&tab=permits`,
          }), { TTL: 3600, urgency: 'high', timeout: 10_000 });
          providerStatus = result.statusCode;
          status = 'sent';
          sent++;
        } catch (cause) {
          const code = Number((cause as { statusCode?: number } | null)?.statusCode);
          if (Number.isInteger(code)) providerStatus = code;
          if (code === 404 || code === 410) status = 'expired';
          else if ([429, 500, 502, 503, 504].includes(code) && job.attempts < 4) status = 'queued';
          else status = 'failed';
        }
      }
      const { error: saveError } = await admin.from('project_permit_push_queue').update({
        status,
        provider_status: providerStatus,
        finished_at: status === 'queued' ? null : new Date().toISOString(),
        available_at: new Date(Date.now() + 2 * 60_000).toISOString(),
      }).eq('id', job.id).eq('status', 'sending');
      if (saveError) console.error('Permit push result could not be recorded', job.id);
    }));
  }
  if (jobs.length) console.log(JSON.stringify({ event: 'permit_push', processed: jobs.length, sent }));
  return sent;
}

async function deliverNotifications(admin: ReturnType<typeof client>) {
  const [mail, push] = await Promise.allSettled([deliverMail(admin), deliverPush(admin)]);
  if (mail.status === 'rejected') console.error('Permit email worker failed');
  if (push.status === 'rejected') console.error('Permit push worker failed');
  return reply({ mail: mail.status, push: push.status }, mail.status === 'fulfilled' && push.status === 'fulfilled' ? 200 : 503);
}

async function deliverMail(admin: ReturnType<typeof client>) {
  const appUrl = 'https://maya-tasks.online';
  const { data: jobs, error } = await admin.rpc('claim_project_permit_emails');
  if (error) throw error;
  for (let index = 0; index < jobs.length; index += 3) {
    await Promise.all(jobs.slice(index, index + 3).map(async (job: {
      id: string; email: string; project_name: string; company: string; file_name: string; project_id: string;
      language?: keyof typeof copy;
    }) => {
      const language = job.language && Object.hasOwn(copy, job.language) ? job.language : 'he';
      const labels = copy[language];
      const url = new URL('/app/projects', appUrl);
      url.searchParams.set('project', job.project_id);
      url.searchParams.set('tab', 'permits');
      const subject = `${labels.subject} · ${job.company} · ${job.project_name}`.replace(/[\r\n]/g, ' ');
      const text = `${labels.body} — ${job.company}\n${labels.project} — ${job.project_name}\n${job.file_name}\n${url.href}`;
      try {
        const result = await sendEmail({
          to: [job.email], subject, text, messageId: `<permit-${job.id}@maya-tm.com>`,
          html: `<div lang="${language}" dir="${language === 'he' ? 'rtl' : 'ltr'}"><h2>${escapeHtml(subject)}</h2><p>${escapeHtml(labels.body)} — ${escapeHtml(job.company)}</p><p>${escapeHtml(job.file_name)}</p><a href="${escapeHtml(url.href)}">${escapeHtml(labels.open)}</a></div>`,
        });
        if (!result.accepted.length) throw new Error('Email was rejected');
      } catch (cause) {
        // Retry a temporary explicit rejection or an error before message data.
        // An uncertain SMTP acceptance remains claimed to avoid sending twice.
        const smtp = cause as { responseCode?: number; command?: string };
        const code = Number(smtp.responseCode);
        if ((code >= 400 && code < 500) || (!code && /^(CONN|EHLO|HELO|STARTTLS)$/.test(smtp.command || ''))) {
          const { error: retryError } = await admin.from('project_permit_email_queue').update({
            claimed_at: null, available_at: new Date(Date.now() + 10 * 60_000).toISOString(),
          }).eq('id', job.id);
          if (retryError) console.error('Permit email retry could not be scheduled', job.id);
        } else {
          console.error('Permit email delivery requires review', job.id);
        }
        return;
      }
      const { error: sentError } = await admin.from('project_permit_email_queue')
        .update({ sent_at: new Date().toISOString() }).eq('id', job.id);
      if (sentError) console.error('Permit email delivery could not be recorded', job.id);
    }));
  }
  console.log(JSON.stringify({ event: 'permit_mail', processed: jobs.length }));
  return jobs.length;
}

async function reuseSharedOrder(admin: ReturnType<typeof client>, projectId: string, payload: Record<string, unknown>) {
  const { sourceProjectId, offset } = payload;
  const batchSize = 20;
  if (typeof sourceProjectId !== 'string' || !uuidPattern.test(sourceProjectId) || sourceProjectId === projectId ||
      typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) {
    return reply({ error: 'invalid_shared_order' }, 400);
  }
  const [orders, baseline] = await Promise.all([
    admin.rpc('active_project_permit_orders'),
    admin.from('project_permit_sync_baselines').select('project_id').eq('project_id', sourceProjectId).maybeSingle(),
  ]);
  if (orders.error || baseline.error) throw orders.error || baseline.error;
  const order = orders.data.find((project: { project_id: string }) => project.project_id === projectId)?.order_number;
  if (!order || !baseline.data || !orders.data.some((project: { project_id: string; order_number: string }) =>
    project.project_id === sourceProjectId && project.order_number === order)) {
    return reply({ error: 'unavailable_shared_order' }, 409);
  }
  const source = await admin.from('project_permit_files').select('company,source_path,file_name,file_size,file_path')
    .eq('project_id', sourceProjectId).order('id').range(offset, offset + batchSize - 1);
  if (source.error) throw source.error;
  const storage = admin.storage.from(bucketName);
  const files = [];
  for (let index = 0; index < source.data.length; index += 5) {
    files.push(...await Promise.all(source.data.slice(index, index + 5).map(async (file) => {
      const target = projectId + file.file_path.slice(sourceProjectId.length);
      const size = Number(file.file_size);
      const existing = await storage.info(target);
      if (existing.data?.size !== size) {
        const copied = await storage.copy(file.file_path, target);
        if (copied.error) {
          const retry = await storage.info(target);
          if (retry.data?.size !== size) throw copied.error;
        }
      }
      return { ...file, file_path: target };
    })));
  }
  const done = files.length < batchSize;
  const companies = new Set(files.map(file => file.company));
  if (done) {
    const catalog = await admin.from('project_permit_companies').select('name').eq('project_id', sourceProjectId);
    if (catalog.error) throw catalog.error;
    for (const { name } of catalog.data) companies.add(name);
  }
  const published = await admin.rpc('publish_project_permit_batch', {
    p_project_id: projectId, p_companies: [...companies], p_files: files, p_complete: done,
  });
  if (published.error) throw published.error;
  if (published.data === -1) return reply({ error: 'inactive_project' }, 409);
  return reply({ copied: files.length, nextOffset: offset + files.length, done });
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
  const token = request.headers.get('x-permit-sync-token') || '';
  const mailCron = secureEquals(Deno.env.get('CRON_SECRET') || '', request.headers.get('x-cron-secret') || '');
  if (!mailCron && !shaPattern.test(token)) return reply({ error: 'unauthorized' }, 401);
  const admin = client();
  try {
    if (mailCron) return await deliverNotifications(admin);
    const auth = await admin.from('project_permit_sync_tokens').select('digest')
      .eq('digest', await hash(token)).maybeSingle();
    if (auth.error) throw auth.error;
    if (!auth.data) return reply({ error: 'unauthorized' }, 401);
    const raw = await request.text();
    if (raw.length > 100_000) return reply({ error: 'payload_too_large' }, 413);
    let payload;
    try { payload = JSON.parse(raw); } catch { return reply({ error: 'invalid_json' }, 400); }
    if (!payload || typeof payload !== 'object') return reply({ error: 'invalid_request' }, 400);
    const { operation, projectId } = payload;

    if (operation === 'projects') {
      const { data, error } = await admin.rpc('active_project_permit_orders');
      if (error) throw error;
      return reply({ projects: data });
    }
    if (operation === 'mail') {
      return reply({ processed: await deliverMail(admin) });
    }
    if (typeof projectId !== 'string' || !uuidPattern.test(projectId)) return reply({ error: 'invalid_project' }, 400);
    const project = await admin.from('projects').select('id,is_archived').eq('id', projectId).maybeSingle();
    if (project.error) throw project.error;
    if (!project.data || project.data.is_archived) return reply({ error: 'inactive_project' }, 409);

    if (operation === 'reuseSharedOrder') return await reuseSharedOrder(admin, projectId, payload);
    if (operation === 'prepare') {
      const file = await permit(projectId, payload);
      if (!file) return reply({ error: 'invalid_permit' }, 400);
      const storage = admin.storage.from(bucketName);
      const existing = await storage.info(file.file_path);
      if (existing.data) {
        if (existing.data.size !== file.file_size) return reply({ error: 'unexpected_object_size' }, 409);
        return reply({ available: true });
      }
      const signed = await storage.createSignedUploadUrl(file.file_path, { upsert: false });
      if (signed.error) {
        const conflict = signed.error as { status?: number; statusCode?: string };
        if (conflict.status === 409 || ['409', 'KeyAlreadyExists', 'ResourceAlreadyExists'].includes(conflict.statusCode || '')) {
          const retry = await storage.info(file.file_path);
          if (retry.data?.size === file.file_size) return reply({ available: true });
          return reply({ error: 'object_pending' }, 409);
        }
        throw signed.error;
      }
      return reply({ uploadUrl: signed.data.signedUrl });
    }
    if (operation === 'publish') {
      const { companies, files, complete } = payload;
      if (!Array.isArray(companies) || companies.length > 250 || !companies.every(part) ||
          !Array.isArray(files) || files.length > 20 || typeof complete !== 'boolean') {
        return reply({ error: 'invalid_batch' }, 400);
      }
      const validated = await Promise.all(files.map(file => file && typeof file === 'object' ? permit(projectId, file) : null));
      if (validated.some(file => !file)) return reply({ error: 'invalid_permit' }, 400);
      const { data, error } = await admin.rpc('publish_project_permit_batch', {
        p_project_id: projectId, p_companies: companies, p_files: validated, p_complete: complete,
      });
      if (error) throw error;
      if (data === -1) return reply({ error: 'inactive_project' }, 409);
      return reply({ published: data });
    }
    return reply({ error: 'unknown_operation' }, 400);
  } catch (error) {
    const code = (error as { code?: string; status?: number }).code ||
      (error as { status?: number }).status || 'unknown';
    console.error('Permit synchronization failed', code);
    return reply({ error: 'sync_failed' }, 500);
  }
});
