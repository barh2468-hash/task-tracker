import { createHash } from 'node:crypto';
import { lstat, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProjectPermits } from '../../src/features/projects/utils/permitDirectory.js';

const maxFileBytes = 50 * 1024 * 1024;
const orderPrefix = /^([0-9]{7})(?=\s|[-–—]|$)/;
const projectOrder = /^[0-9]{7}$/;
const permitFolder = /(?:^|[\s_–—-])היתרים(?:$|[\s_–—-])/;
const hash = (value) => createHash('sha256').update(value).digest('hex');

export async function discoverLinkedFolders(roots, orders) {
  const found = new Map();
  const pending = roots.map(folder => ({ folder, depth: 0 }));
  let inspected = 0;
  for (const { folder, depth } of pending) {
    if (depth === 0 && !(await lstat(folder)).isDirectory()) throw new Error('Permit network root unavailable');
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (++inspected > 20_000) throw new Error('Permit discovery limit exceeded');
      const order = entry.name.match(orderPrefix)?.[1];
      if (order && orders.has(order) && (entry.isDirectory() || entry.isSymbolicLink())) {
        const paths = found.get(order) ?? new Set();
        paths.add(path.join(folder, entry.name));
        if (entry.isSymbolicLink()) paths.add(null);
        found.set(order, paths);
      } else if (!order && entry.isDirectory() && depth < 2) {
        pending.push({ folder: path.join(folder, entry.name), depth: depth + 1 });
      }
    }
  }
  return new Map([...found].flatMap(([order, folders]) => folders.size === 1 ? [[order, [...folders][0]]] : []));
}

function directoryHandle(directory, listed) {
  return {
    name: path.basename(directory),
    async *values() {
      for (const entry of listed ?? await readdir(directory, { withFileTypes: true })) {
        const entryPath = path.join(directory, entry.name);
        if (entry.isDirectory()) yield { kind: 'directory', ...directoryHandle(entryPath) };
        else if (entry.isFile()) yield { kind: 'file', name: entry.name, entryPath };
      }
    },
  };
}

async function getFileFingerprint(entryPath, cached) {
  const before = await lstat(entryPath);
  if (!before.isFile() || before.size === 0 || before.size > maxFileBytes) return { unsupported: true };
  if (Date.now() - before.mtimeMs < 20_000) return { pending: true };
  const stamp = `${before.size}:${before.mtimeMs}:${before.ctimeMs}`;
  if (cached?.stamp === stamp) return cached;
  const bytes = await readFile(entryPath);
  const after = await lstat(entryPath);
  if (!after.isFile() || before.size !== after.size || before.mtimeMs !== after.mtimeMs ||
      before.ctimeMs !== after.ctimeMs || bytes.length !== before.size) return { pending: true };
  if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') return { unsupported: true };
  return { stamp, size: before.size, sha: hash(bytes) };
}

export async function syncProjectFolders(config, state, api) {
  const { projects } = await api.request('projects');
  const activeByOrder = new Map();
  for (const project of projects) {
    if (!projectOrder.test(project.order_number)) continue;
    const group = activeByOrder.get(project.order_number) ?? [];
    group.push(project.project_id);
    activeByOrder.set(project.order_number, group);
  }
  const linked = await discoverLinkedFolders(config.roots, activeByOrder);
  const stats = {
    active: projects.length, linked: 0, scanned: 0, shared: 0, baselines: 0,
    missingPermitFolders: 0, unsupported: 0, pending: 0, failures: 0,
  };
  const jobs = [...linked];
  let next = 0;
  const oldOrders = state.orders ?? {};
  const nextOrders = {};
  const oldProjects = state.projects ?? {};
  // Cached records for inaccessible or unlinked projects are retained until access is restored.
  // Archived projects are pruned from the worker cache and never sent to the cloud.
  const nextProjects = Object.fromEntries(projects.flatMap(({ project_id }) =>
    oldProjects[project_id] ? [[project_id, oldProjects[project_id]]] : [],
  ));

  async function syncOrder() {
    while (next < jobs.length) {
      const [order, folder] = jobs[next++];
      const projectIds = activeByOrder.get(order);
      stats.linked += projectIds.length;
      try {
        const rootEntries = await readdir(folder, { withFileTypes: true });
        if (rootEntries.filter(entry => entry.isDirectory() && permitFolder.test(entry.name)).length !== 1) {
          stats.missingPermitFolders += projectIds.length;
          continue;
        }
        const catalog = await scanProjectPermits(directoryHandle(folder, rootEntries), order);
        const perOrder = { folder, files: {} };
        const previous = oldOrders[order]?.folder === folder ? oldOrders[order].files : {};
        const measured = [];
        let complete = true;
        for (const entry of catalog.files) {
          try {
            const fingerprint = await getFileFingerprint(entry.handle.entryPath, previous[entry.source_path]);
            if (fingerprint.unsupported) { stats.unsupported++; continue; }
            if (fingerprint.pending) { stats.pending++; complete = false; continue; }
            perOrder.files[entry.source_path] = fingerprint;
            measured.push({ relative: entry.source_path, entryPath: entry.handle.entryPath, sha: fingerprint.sha, size: fingerprint.size });
          } catch {
            stats.failures++;
            complete = false;
          }
        }
        nextOrders[order] = perOrder;
        for (const projectId of projectIds) {
          let projectComplete = complete;
          const previousProject = nextProjects[projectId] ?? { files: {}, companies: [], complete: false };
          const record = { ...previousProject, files: { ...previousProject.files } };
          nextProjects[projectId] = record;
          const existingCompanies = new Set(record.companies);
          const newCompanies = catalog.companies.filter(company => !existingCompanies.has(company));
          const filesToPublish = [];
          try {
            const changed = measured.filter(file => record.files[file.relative] !== file.sha);
            for (let offset = 0; offset < changed.length; offset += 6) {
              const outcomes = await Promise.allSettled(changed.slice(offset, offset + 6).map(async (file) => {
                const data = { relative: file.relative, sha: file.sha, size: file.size };
                const cloud = await api.request('prepare', { projectId, ...data });
                if (cloud.available) return data;
                const bytes = await readFile(file.entryPath);
                if (bytes.length !== file.size || hash(bytes) !== file.sha) return null;
                await api.upload(cloud.uploadUrl, bytes);
                return data;
              }));
              for (const outcome of outcomes) {
                if (outcome.status === 'rejected') {
                  if (outcome.reason.status === 409 && outcome.reason.code === 'inactive_project') throw outcome.reason;
                  stats.failures++;
                  projectComplete = false;
                } else if (!outcome.value) {
                  stats.pending++;
                  projectComplete = false;
                } else {
                  filesToPublish.push(outcome.value);
                }
              }
              if (filesToPublish.length >= 20) await publish(false);
            }
            const finishBaseline = projectComplete && !record.complete;
            if (filesToPublish.length || newCompanies.length || finishBaseline) await publish(finishBaseline);
            stats.scanned++;
          } catch (error) {
            if (error.status !== 409 || error.code !== 'inactive_project') stats.failures++;
          }

          async function publish(finishBaseline) {
            const companies = newCompanies.splice(0, 200);
            const files = filesToPublish.splice(0, 20);
            const batchCompanies = [...new Set([...companies, ...files.map(file => file.relative.split('/')[0])])];
            const completeNow = finishBaseline && newCompanies.length === 0;
            await api.request('publish', { projectId, companies: batchCompanies, files, complete: completeNow });
            for (const file of files) record.files[file.relative] = file.sha;
            record.companies = [...new Set([...record.companies, ...batchCompanies])];
            if (completeNow) { record.complete = true; stats.baselines++; }
            stats.shared += files.length;
            if (newCompanies.length) await publish(finishBaseline);
          }
        }
      } catch {
        stats.failures++;
        if (oldOrders[order]) nextOrders[order] = oldOrders[order];
      } finally {
        config.onProgress?.(stats);
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, syncOrder));
  return { state: { orders: nextOrders, projects: nextProjects }, stats };
}

export function createPermitSyncApi(endpoint, token, fetcher = fetch) {
  const origin = new URL(endpoint).origin;
  return {
    async request(operation, body = {}) {
      const response = await fetcher(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-permit-sync-token': token },
        body: JSON.stringify({ operation, ...body }),
        signal: AbortSignal.timeout(operation === 'mail' ? 120_000 : 35_000),
      });
      if (!response.ok) {
        const error = new Error('Permit synchronization request failed');
        error.status = response.status;
        const body = await response.json().catch(() => ({}));
        error.code = body.error;
        throw error;
      }
      return response.json();
    },
    async upload(uploadUrl, bytes) {
      const url = new URL(uploadUrl);
      if (url.origin !== origin || !url.pathname.startsWith('/storage/v1/object/upload/sign/project-permits/')) {
        throw new Error('Unexpected permit upload destination');
      }
      const response = await fetcher(url, {
        method: 'PUT', redirect: 'error',
        headers: { 'Content-Type': 'application/pdf' }, body: bytes,
        signal: AbortSignal.timeout(90_000),
      });
      if (response.ok || response.status === 409) return;
      const error = await response.json().catch(() => ({}));
      if (String(error.statusCode) !== '409' && error.error !== 'Duplicate') {
        throw new Error('Permit upload failed');
      }
    },
  };
}

async function run(configPath) {
  const readJson = async (file) => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
  const config = await readJson(configPath);
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/functions\/v1\/project-permit-sync$/.test(config.endpoint) ||
      !/^[0-9a-f]{64}$/.test(config.token) || !Array.isArray(config.roots) || !config.roots.length ||
      config.roots.some(root => typeof root !== 'string' || !/^\\\\[^\\]+\\[^\\]+/.test(root))) {
    throw new Error('Invalid permit worker settings');
  }
  const statePath = path.join(path.dirname(configPath), 'permits-sync-state.json');
  const oldState = await readJson(statePath).catch((error) => {
    if (error.code === 'ENOENT') return {};
    throw error;
  });
  const api = createPermitSyncApi(config.endpoint, config.token);
  let previousProgress = 0;
  const { state, stats } = await syncProjectFolders({
    ...config,
    onProgress(stats) {
      if (stats.scanned - previousProgress < 10) return;
      previousProgress = stats.scanned;
      console.log(JSON.stringify({ event: 'permit_sync_progress', ...stats }));
    },
  }, oldState, api);
  const tempFile = `${statePath}.${process.pid}.tmp`;
  await writeFile(tempFile, JSON.stringify(state));
  await rename(tempFile, statePath);
  console.log(JSON.stringify({ event: 'permit_sync', ...stats }));
  if (stats.failures) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('A local permit worker settings file is required');
  await run(process.argv[2]).catch(() => {
    console.error('Permit synchronization could not finish');
    process.exitCode = 1;
  });
}
