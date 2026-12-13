import {
  allowedOrigins,
  randomSecret,
  digest,
  seal,
  unseal,
  secureEqual,
  tokenRequest,
} from '../gpr-microsoft/core.js';
import {
  MAILBOX,
  initialState,
  importRows,
  saveRecord,
  addPayment,
  linkDocument,
  balance,
  reminderDate,
  localClock,
} from '../../../src/features/finance/model.js';
import { mailText } from '../../../src/features/finance/mailTranslations.js';
import {
  config,
  connectUrl,
  hasScopes,
  graph,
  plainText,
  completionMessage,
  recipients,
  draftBody,
  marker,
  validScanCursor,
  IntakeError,
} from './core.js';
const W = 'finance_workspaces',
  C = 'finance_mailbox_connections',
  O = 'finance_oauth_states',
  J = 'finance_drafts',
  M = 'finance_processed_messages';
const checked = (result) => {
  if (result.error)
    throw new IntakeError(result.error.code === '23505' ? 'duplicate' : 'database_error', 503);
  return result.data;
};
const safeConnection = (c) =>
  c
    ? Object.fromEntries(
        [
          'mailbox',
          'enabled',
          'drafts_enabled',
          'scan_since',
          'scan_until',
          'last_sync_at',
          'connected_at',
          'last_error',
        ].map((key) => [key, c[key]]),
      )
    : null;
export function createFinanceHandler({ client, env, fetcher = fetch, extractPdf }) {
  const origins = () => allowedOrigins(env),
    cfg = () => config(env);
  const json = (body, status = 200, origin = '') =>
    Response.json(body, {
      status,
      headers: {
        ...(origins().has(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}),
        'Access-Control-Allow-Headers': 'authorization,apikey,content-type,x-client-info',
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      },
    });
  async function profile(id) {
    const p = checked(await client.from('profiles').select('id,role').eq('id', id).maybeSingle());
    if (p?.role !== 'finance_collections') throw new IntakeError('unauthorized', 403);
    return p;
  }
  async function authenticate(req) {
    const auth = req.headers.get('authorization') || '';
    if (!auth.startsWith('Bearer ')) throw new IntakeError('unauthorized', 401);
    const { data, error } = await client.auth.getUser(auth.slice(7));
    if (error || !data.user) throw new IntakeError('unauthorized', 401);
    return profile(data.user.id);
  }
  const connection = async (owner) =>
    checked(await client.from(C).select('*').eq('owner_id', owner).maybeSingle());
  async function ensure(owner) {
    checked(
      await client
        .from(W)
        .upsert(
          { owner_id: owner, data: initialState() },
          { onConflict: 'owner_id', ignoreDuplicates: true },
        ),
    );
    return checked(await client.from(W).select('data,revision').eq('owner_id', owner).single());
  }
  async function withLease(owner, work) {
    const token = crypto.randomUUID(),
      rows = checked(
        await client.rpc('claim_finance_workspace', { p_owner: owner, p_lock: token }),
      );
    if (!rows?.length) throw new IntakeError('busy', 409);
    const lease = { owner, token, data: rows[0].data, revision: rows[0].revision };
    try {
      return await work(lease);
    } finally {
      await client
        .from(W)
        .update({ lock_token: null, lock_until: null })
        .eq('owner_id', owner)
        .eq('lock_token', token);
    }
  }
  async function commit(lease, data) {
    if (
      data.records.length > 10000 ||
      data.documents.length > 5000 ||
      JSON.stringify(data).length > 8_000_000
    )
      throw new IntakeError('limit', 413);
    const rows = checked(
      await client.rpc('commit_finance_workspace', {
        p_owner: lease.owner,
        p_lock: lease.token,
        p_revision: lease.revision,
        p_data: data,
      }),
    );
    if (!rows?.length) throw new IntakeError('conflict', 409);
    lease.data = data;
    lease.revision = rows[0].revision;
    return { state: data, revision: lease.revision };
  }
  const jobs = async (owner) =>
    checked(
      await client
        .from(J)
        .select('*')
        .eq('owner_id', owner)
        .order('created_at', { ascending: false })
        .limit(1000),
    );
  const jobUpdate = async (id, values) =>
    checked(await client.from(J).update(values).eq('id', id).select('*').single());
  async function access(c) {
    if (!c?.enabled || !c.refresh_cipher) throw new IntakeError('reconnect', 409);
    const conf = cfg();
    if (conf.missing.length) throw new IntakeError('not_configured', 503);
    const tokens = await tokenRequest(
      conf,
      { grant_type: 'refresh_token', refresh_token: await unseal(c.refresh_cipher, conf.key) },
      fetcher,
    );
    if (!hasScopes(tokens.scope)) throw new IntakeError('permission_missing', 409);
    if (tokens.refresh_token)
      checked(
        await client
          .from(C)
          .update({ refresh_cipher: await seal(tokens.refresh_token, conf.key) })
          .eq('owner_id', c.owner_id)
          .eq('config_version', c.config_version),
      );
    return tokens.access_token;
  }
  const g = (path, token, options = {}) => graph(path, token, { ...options, fetcher });
  async function readAttachments(messageId, token) {
    let url = `/me/messages/${encodeURIComponent(messageId)}/attachments?$select=id,name,contentType,size,isInline`,
      all = [];
    do {
      const page = await g(url, token);
      all.push(...(page.value || []));
      url = page['@odata.nextLink'];
      if (all.length > 100) throw new IntakeError('limit');
    } while (url);
    return all;
  }
  async function intake(c, lease, token, deadline) {
    const since = c.scan_since || '2025-12-31T22:00:00Z',
      until = c.scan_until || new Date().toISOString();
    let url = c.cursor_url
      ? validScanCursor(c.cursor_url)
      : `/me/messages?${new URLSearchParams({ $filter: `receivedDateTime ge ${since} and receivedDateTime le ${until} and hasAttachments eq true`, $orderby: 'receivedDateTime desc', $select: 'id,internetMessageId,subject,body,from,replyTo,toRecipients,ccRecipients,receivedDateTime,hasAttachments,isDraft,webLink,conversationId', $top: '5' })}`;
    let received = 0,
      scanned = 0;
    while (url && Date.now() < deadline) {
      const page = await g(url, token);
      let complete = true;
      for (const message of page.value || []) {
        if (Date.now() > deadline - 2500) {
          complete = false;
          break;
        }
        const key = String(message.internetMessageId || message.id);
        if (
          checked(
            await client
              .from(M)
              .select('message_key')
              .eq('owner_id', c.owner_id)
              .eq('message_key', key)
              .maybeSingle(),
          )
        )
          continue;
        scanned++;
        if (completionMessage(message)) {
          const attachments = await readAttachments(message.id, token);
          for (const attachment of attachments.filter(
            (a) =>
              !a.isInline && (a.contentType === 'application/pdf' || /\.pdf$/i.test(a.name || '')),
          )) {
            if (Date.now() > deadline - 3000) {
              complete = false;
              break;
            }
            const sourceKey = await digest(`${key}\n${attachment.id}`);
            if (lease.data.documents.some((row) => row.sourceKey === sourceKey)) continue;
            if (attachment.size > 10_000_000) {
              const document = {
                id: crypto.randomUUID(),
                sourceKey,
                status: 'pending',
                fileName: String(attachment.name || '').slice(0, 250),
                extracted: {},
                error: 'pdf_limit',
                messageId: message.id,
                messageLink: message.webLink || '',
                subject: message.subject || '',
                recipients: recipients(message),
                receivedAt: message.receivedDateTime,
              };
              await commit(lease, {
                ...lease.data,
                documents: [...lease.data.documents, document],
              });
              received++;
              continue;
            }
            const full = await g(
              `/me/messages/${encodeURIComponent(message.id)}/attachments/${encodeURIComponent(attachment.id)}`,
              token,
            );
            if (!full.contentBytes) continue;
            const bytes = Uint8Array.from(atob(full.contentBytes), (v) => v.charCodeAt(0));
            const pdfHash = await digest(full.contentBytes);
            if (lease.data.documents.some((row) => row.pdfHash === pdfHash)) continue;
            if (
              bytes.length > 10_000_000 ||
              new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-'
            )
              continue;
            let extracted = {},
              error = '';
            try {
              extracted = await extractPdf(bytes);
            } catch {
              error = 'pdf_read';
            }
            // Other project PDFs are not imported. Unreadable files remain reviewable.
            if (!error && !extracted.recognized) continue;
            const id = crypto.randomUUID(),
              path = `${c.owner_id}/${id}.pdf`;
            checked(
              await client.storage
                .from('finance-accounts')
                .upload(path, bytes, { contentType: 'application/pdf', upsert: false }),
            );
            const document = {
              id,
              sourceKey,
              status: 'pending',
              fileName: String(attachment.name || '').slice(0, 250),
              pdfPath: path,
              pdfHash,
              extracted,
              error,
              messageId: message.id,
              messageLink: message.webLink || '',
              subject: String(message.subject || '').slice(0, 500),
              recipients: recipients(message),
              receivedAt: message.receivedDateTime,
            };
            await commit(lease, { ...lease.data, documents: [...lease.data.documents, document] });
            received++;
          }
        }
        if (!complete) break;
        checked(
          await client
            .from(M)
            .upsert(
              { owner_id: c.owner_id, message_key: key },
              { onConflict: 'owner_id,message_key' },
            ),
        );
      }
      if (!complete) break;
      url = page['@odata.nextLink'] ? validScanCursor(page['@odata.nextLink']) : '';
      checked(
        await client
          .from(C)
          .update(
            url
              ? { cursor_url: url, scan_until: until }
              : {
                  cursor_url: null,
                  scan_until: null,
                  scan_since: new Date(Date.parse(until) - 300000).toISOString(),
                  last_sync_at: new Date().toISOString(),
                  last_error: null,
                },
          )
          .eq('owner_id', c.owner_id),
      );
    }
    return { received, scanned, more: !!url };
  }
  async function reconcileDraft(job, token) {
    let message;
    if (job.graph_id) {
      try {
        message = await g(
          `/me/messages/${encodeURIComponent(job.graph_id)}?$select=id,isDraft,body,toRecipients,ccRecipients,subject,webLink`,
          token,
          { html: true },
        );
      } catch (error) {
        if (error.code !== 'not_found') throw error;
        return jobUpdate(job.id, { status: 'missing', last_error: 'draft_missing' });
      }
    } else if (['creating', 'unknown'].includes(job.status)) {
      const page = await g(
        `/me/mailFolders/drafts/messages?${new URLSearchParams({ $filter: `createdDateTime ge ${job.created_at}`, $select: 'id,isDraft,body,toRecipients,ccRecipients,subject,webLink', $top: '50' })}`,
        token,
        { html: true },
      );
      const matches = (page.value || []).filter((row) =>
        String(row.body?.content || '').includes(marker(job.id)),
      );
      if (matches.length === 1) message = matches[0];
      else return job;
    }
    if (!message) return job;
    if (message.isDraft && job.status === 'unknown' && job.last_error === 'send_unknown')
      return job;
    return jobUpdate(job.id, {
      graph_id: message.id,
      status: message.isDraft ? 'draft' : 'sent',
      ...(message.isDraft ? {} : { sent_at: job.sent_at || new Date().toISOString() }),
      web_link: message.webLink || job.web_link,
      etag: message['@odata.etag'] || null,
      subject: message.subject || job.subject,
      body: plainText(message.body?.content || job.body),
      recipients: {
        toRecipients: message.toRecipients || [],
        ccRecipients: message.ccRecipients || [],
      },
      last_error: null,
    });
  }
  async function createDraft(c, lease, record, scheduledOn, token, language = 'he') {
    if (!balance(record)) throw new IntakeError('paid');
    const document = lease.data.documents.find(
      (row) => row.id === record.documentId && row.status === 'linked',
    );
    if (!document?.messageId || !record.dueOn || !record.number)
      throw new IntakeError('draft_source');
    const active = (await jobs(c.owner_id)).find(
      (row) =>
        row.record_id === record.id &&
        ['creating', 'draft', 'sending', 'unknown'].includes(row.status),
    );
    if (active) return active;
    const old = checked(
      await client
        .from(J)
        .select('*')
        .eq('owner_id', c.owner_id)
        .eq('record_id', record.id)
        .eq('scheduled_on', scheduledOn)
        .maybeSingle(),
    );
    if (old) return old;
    const targets = document.recipients;
    if (!targets?.toRecipients?.length) throw new IntakeError('recipients');
    let job = checked(
      await client
        .from(J)
        .insert({
          owner_id: c.owner_id,
          record_id: record.id,
          scheduled_on: scheduledOn,
          amount: balance(record),
          body: mailText(language, record),
          recipients: targets,
        })
        .select('*')
        .single(),
    );
    try {
      const message = await g(
        `/me/messages/${encodeURIComponent(document.messageId)}/createReplyAll`,
        token,
        {
          method: 'POST',
          body: { message: { body: draftBody(job.body, job.id, language), ...targets } },
        },
      );
      job = await jobUpdate(job.id, {
        graph_id: message.id,
        status: 'draft',
        subject: message.subject || '',
        web_link: message.webLink || null,
        etag: message['@odata.etag'] || null,
      });
      return job;
    } catch (error) {
      await jobUpdate(job.id, { status: 'unknown', last_error: error.code || 'delivery_unknown' });
      throw new IntakeError('delivery_unknown', 409);
    }
  }
  async function runOwner(c) {
    await profile(c.owner_id);
    return withLease(c.owner_id, async (lease) => {
      const token = await access(c),
        deadline = Date.now() + 38000;
      const draftJobs = await jobs(c.owner_id);
      for (const job of draftJobs
        .filter((row) => ['draft', 'creating', 'unknown', 'sending'].includes(row.status))
        .slice(0, 8)) {
        const record = lease.data.records.find((row) => row.id === job.record_id);
        if (!record || !balance(record)) {
          await jobUpdate(job.id, { status: 'paid' });
          continue;
        }
        await reconcileDraft(job, token);
        if (Date.now() > deadline - 10000) break;
      }
      const clock = localClock();
      let drafts = 0;
      if (c.drafts_enabled && clock.hour >= 9) {
        for (const record of lease.data.records) {
          if (Date.now() > deadline - 10000) break;
          const day = reminderDate(record, clock.date);
          if (day) {
            await createDraft(c, lease, record, day, token, c.language || 'he');
            drafts++;
          }
        }
      }
      const scan =
        Date.now() < deadline - 5000
          ? await intake(c, lease, token, deadline)
          : { received: 0, scanned: 0, more: true };
      return { ...scan, drafts };
    });
  }
  async function callback(req) {
    const url = new URL(req.url),
      state = url.searchParams.get('state') || '';
    if (!/^f_[A-Za-z0-9_-]{43}$/.test(state)) return json({ error: 'expired_state' }, 400);
    const pending = checked(
      await client
        .from(O)
        .delete()
        .eq('state_hash', await digest(state))
        .gt('expires_at', new Date().toISOString())
        .select('*')
        .maybeSingle(),
    );
    if (!pending || !origins().has(pending.return_origin))
      return json({ error: 'expired_state' }, 400);
    const target = new URL('/app/finance', pending.return_origin);
    try {
      await profile(pending.owner_id);
      if (url.searchParams.has('error')) throw new IntakeError('consent_cancelled');
      const c = await connection(pending.owner_id),
        conf = cfg(),
        code = url.searchParams.get('code');
      if (
        !c ||
        c.enabled ||
        c.config_version !== pending.config_version ||
        !code ||
        code.length > 10000
      )
        throw new IntakeError('expired_state');
      const tokens = await tokenRequest(
        conf,
        {
          grant_type: 'authorization_code',
          code,
          code_verifier: await unseal(pending.verifier_cipher, conf.key),
        },
        fetcher,
      );
      if (!tokens.refresh_token || !hasScopes(tokens.scope))
        throw new IntakeError('permission_missing');
      const me = await g('/me?$select=id,mail,userPrincipalName', tokens.access_token);
      if (
        ![me.mail, me.userPrincipalName].some(
          (value) => String(value || '').toLowerCase() === MAILBOX,
        )
      )
        throw new IntakeError('mailbox_mismatch');
      const changed = checked(
        await client
          .from(C)
          .update({
            enabled: true,
            refresh_cipher: await seal(tokens.refresh_token, conf.key),
            mailbox_object_id: me.id,
            connected_at: new Date().toISOString(),
            last_error: null,
            config_version: crypto.randomUUID(),
          })
          .eq('owner_id', c.owner_id)
          .eq('enabled', false)
          .eq('config_version', pending.config_version)
          .select('owner_id'),
      );
      if (!changed.length) throw new IntakeError('expired_state');
      target.searchParams.set('finance_m365', 'connected');
    } catch (error) {
      target.searchParams.set('finance_m365', error.code || 'connection_failed');
    }
    return new Response(null, {
      status: 302,
      headers: {
        Location: target.href,
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      },
    });
  }
  return async (req) => {
    const url = new URL(req.url),
      origin = req.headers.get('origin') || '';
    try {
      if (req.method === 'GET' && url.searchParams.get('callback') === '1') return callback(req);
      if (req.method === 'OPTIONS') return json({}, origins().has(origin) ? 200 : 403, origin);
      if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, origin);
      if (origin && !origins().has(origin)) throw new IntakeError('origin_denied', 403);
      const raw = await req.text();
      if (raw.length > 8_000_000) throw new IntakeError('limit', 413);
      let input;
      try {
        input = JSON.parse(raw);
      } catch {
        throw new IntakeError('request');
      }
      if (input.action === 'run') {
        if (!secureEqual(env('CRON_SECRET') || '', req.headers.get('x-cron-secret') || ''))
          throw new IntakeError('unauthorized', 401);
        if (cfg().missing.length) return json({ configured: false });
        const connections = checked(
            await client
              .from(C)
              .select('*')
              .eq('enabled', true)
              .order('last_sync_at', { ascending: true, nullsFirst: true })
              .limit(1),
          ),
          results = [];
        for (const c of connections) {
          try {
            results.push(await runOwner(c));
          } catch (error) {
            await client
              .from(C)
              .update({
                last_error: error.code || 'sync_failed',
                ...(error.code === 'reconnect' ? { enabled: false } : {}),
              })
              .eq('owner_id', c.owner_id);
            results.push({ error: error.code || 'sync_failed' });
          }
        }
        return json({ results });
      }
      const user = await authenticate(req),
        owner = user.id,
        workspace = await ensure(owner),
        c = await connection(owner);
      if (input.action === 'load')
        return json(
          {
            state: workspace.data,
            revision: workspace.revision,
            connection: safeConnection(c),
            configured: cfg().missing.length === 0,
            drafts: await jobs(owner),
          },
          200,
          origin,
        );
      if (input.action === 'connect') {
        if (!origins().has(origin)) throw new IntakeError('origin_denied', 403);
        if (cfg().missing.length) throw new IntakeError('not_configured', 503);
        if (c?.enabled) throw new IntakeError('disconnect_first', 409);
        const version = crypto.randomUUID(),
          state = `f_${randomSecret()}`,
          verifier = randomSecret();
        checked(
          await client.from(C).upsert({
            owner_id: owner,
            mailbox: MAILBOX,
            enabled: false,
            config_version: version,
            refresh_cipher: null,
            language: ['he', 'en', 'el'].includes(input.language) ? input.language : 'he',
          }),
        );
        checked(await client.from(O).delete().eq('owner_id', owner));
        checked(
          await client.from(O).insert({
            state_hash: await digest(state),
            owner_id: owner,
            config_version: version,
            verifier_cipher: await seal(verifier, cfg().key),
            return_origin: origin,
            expires_at: new Date(Date.now() + 600000).toISOString(),
          }),
        );
        return json({ url: connectUrl(cfg(), state, await digest(verifier)) }, 200, origin);
      }
      if (input.action === 'disconnect')
        return withLease(owner, async () => {
          checked(
            await client
              .from(C)
              .update({ enabled: false, refresh_cipher: null, config_version: crypto.randomUUID() })
              .eq('owner_id', owner),
          );
          checked(await client.from(O).delete().eq('owner_id', owner));
          return json({ ok: true }, 200, origin);
        });
      if (input.action === 'settings')
        return withLease(owner, async () => {
          if (!c) throw new IntakeError('reconnect');
          checked(
            await client
              .from(C)
              .update({
                drafts_enabled: input.draftsEnabled === true,
                language: ['he', 'en', 'el'].includes(input.language) ? input.language : 'he',
              })
              .eq('owner_id', owner),
          );
          return json({ ok: true }, 200, origin);
        });
      if (input.action === 'sync') {
        if (!c?.enabled) throw new IntakeError('reconnect');
        return json(await runOwner(c), 200, origin);
      }
      if (input.action === 'document') {
        const document = workspace.data.documents.find((row) => row.id === input.id);
        if (!document?.pdfPath) throw new IntakeError('not_found', 404);
        const signed = checked(
          await client.storage.from('finance-accounts').createSignedUrl(document.pdfPath, 120),
        );
        return json({ url: signed.signedUrl }, 200, origin);
      }
      return await withLease(owner, async (lease) => {
        if (
          ['import', 'save-record', 'payment', 'link-document', 'ignore-document'].includes(
            input.action,
          )
        ) {
          if (input.revision !== lease.revision) throw new IntakeError('conflict', 409);
          let state;
          if (input.action === 'import')
            state = importRows(lease.data, input.rows, input.name).state;
          if (input.action === 'save-record') state = saveRecord(lease.data, input.record || {});
          if (input.action === 'payment')
            state = addPayment(lease.data, input.recordId, input.payment || {});
          if (input.action === 'link-document')
            state = linkDocument(lease.data, input.documentId, input.record || {});
          if (input.action === 'ignore-document') {
            if (
              !lease.data.documents.some((row) => row.id === input.id && row.status === 'pending')
            )
              throw new IntakeError('not_found');
            state = {
              ...lease.data,
              documents: lease.data.documents.map((row) =>
                row.id === input.id ? { ...row, status: 'ignored' } : row,
              ),
            };
          }
          const result = await commit(lease, state);
          if (input.action === 'payment')
            for (const job of (await jobs(owner)).filter(
              (row) =>
                row.record_id === input.recordId &&
                ['draft', 'creating', 'unknown'].includes(row.status),
            )) {
              await jobUpdate(job.id, {
                ...(balance(state.records.find((row) => row.id === input.recordId))
                  ? { last_error: 'balance_changed' }
                  : { status: 'paid' }),
              });
            }
          return json(result, 200, origin);
        }
        if (!c?.enabled) throw new IntakeError('reconnect', 409);
        const token = await access(c);
        if (input.action === 'prepare-draft') {
          const record = lease.data.records.find((row) => row.id === input.recordId);
          if (!record) throw new IntakeError('not_found');
          return json(
            {
              draft: await createDraft(c, lease, record, localClock().date, token, input.language),
            },
            200,
            origin,
          );
        }
        const job = checked(
          await client.from(J).select('*').eq('id', input.id).eq('owner_id', owner).maybeSingle(),
        );
        if (!job) throw new IntakeError('not_found', 404);
        if (input.action === 'refresh-draft')
          return json({ draft: await reconcileDraft(job, token) }, 200, origin);
        if (input.action === 'save-draft') {
          if (job.status !== 'draft' || !job.graph_id || !input.etag || input.etag !== job.etag)
            throw new IntakeError('conflict', 409);
          const content = String(input.body || '').trim();
          if (!content || content.length > 50000) throw new IntakeError('request');
          await g(`/me/messages/${encodeURIComponent(job.graph_id)}`, token, {
            method: 'PATCH',
            etag: input.etag,
            body: { body: draftBody(content, job.id, input.language) },
          });
          return json({ draft: await reconcileDraft(job, token) }, 200, origin);
        }
        if (input.action === 'regenerate-draft') {
          const record = lease.data.records.find((row) => row.id === job.record_id);
          if (!record || !balance(record)) throw new IntakeError('paid');
          if (job.status !== 'draft' || !job.graph_id || !input.etag || input.etag !== job.etag)
            throw new IntakeError('conflict', 409);
          const body = mailText(input.language, record);
          await g(`/me/messages/${encodeURIComponent(job.graph_id)}`, token, {
            method: 'PATCH',
            etag: input.etag,
            body: { body: draftBody(body, job.id, input.language) },
          });
          await jobUpdate(job.id, { amount: balance(record), body, last_error: null });
          return json({ draft: await reconcileDraft(job, token) }, 200, origin);
        }
        if (input.action === 'send-draft') {
          if (input.explicitApproval !== true) throw new IntakeError('draft_review', 409);
          const record = lease.data.records.find((row) => row.id === job.record_id);
          if (!record || !balance(record)) throw new IntakeError('paid');
          if (
            job.status !== 'draft' ||
            !input.etag ||
            job.etag !== input.etag ||
            balance(record) !== input.approvedBalance ||
            job.amount !== input.approvedBalance
          )
            throw new IntakeError('draft_review', 409);
          const current = await g(
            `/me/messages/${encodeURIComponent(job.graph_id)}?$select=id,isDraft`,
            token,
          );
          if (!current.isDraft || current['@odata.etag'] !== input.etag)
            throw new IntakeError('conflict', 409);
          await jobUpdate(job.id, { status: 'sending' });
          try {
            await g(`/me/messages/${encodeURIComponent(job.graph_id)}/send`, token, {
              method: 'POST',
            });
            await jobUpdate(job.id, {
              status: 'sent',
              sent_at: new Date().toISOString(),
              last_error: null,
            });
          } catch {
            await jobUpdate(job.id, { status: 'unknown', last_error: 'send_unknown' });
            throw new IntakeError('delivery_unknown', 409);
          }
          return json({ ok: true }, 200, origin);
        }
        throw new IntakeError('request');
      });
    } catch (error) {
      return json({ error: error.code || 'service_unavailable' }, error.status || 400, origin);
    }
  };
}
