const storagePrefix = 'maya.whatsNew.lastSeen.';
const openedPrefix = 'maya.whatsNew.lastOpened.';
const fallbackLanguages = ['en', 'he'];
const dayMs = 24 * 60 * 60 * 1000;
export const dotDays = 14;

function itemVisibleTo(item, role) {
  return !Array.isArray(item.audience) || item.audience.includes(role);
}

// Releases newest first, each keeping only the items this role should see.
// Releases with nothing left for the role are dropped.
export function releasesForRole(releases, role) {
  return releases
    .map((release) => ({ ...release, items: release.items.filter((item) => itemVisibleTo(item, role)) }))
    .filter((release) => release.items.length > 0)
    .sort((a, b) => b.id.localeCompare(a.id));
}

export function latestReleaseId(releases) {
  return releases.reduce((latest, release) => (!latest || release.id > latest ? release.id : latest), null);
}

// Releases the user has not seen yet. Someone who has never seen any release
// (new account, new device) gets only the newest one, not the whole history.
export function unseenReleases(visibleReleases, lastSeenId) {
  if (!lastSeenId) return visibleReleases.slice(0, 1);
  return visibleReleases.filter((release) => release.id > lastSeenId);
}

export function localizedText(text, language) {
  if (!text) return '';
  for (const code of [language, ...fallbackLanguages]) {
    if (typeof text[code] === 'string' && text[code].trim()) return text[code];
  }
  return '';
}

// The header button shows a dot for the first two weeks after a release the
// user can see, until they open the "What's new" page.
export function showUpdateDot(visibleReleases, lastOpenedId, now = new Date()) {
  const latest = visibleReleases[0]?.id;
  if (!latest || (lastOpenedId && latest <= lastOpenedId)) return false;
  const released = Date.parse(`${latest}T00:00:00Z`);
  return Number.isFinite(released) && now.getTime() - released < dotDays * dayMs;
}

function readId(prefix, userId, storage) {
  if (!userId) return null;
  try {
    return storage?.getItem(`${prefix}${userId}`) || null;
  } catch {
    return null;
  }
}

function writeId(prefix, userId, releaseId, storage) {
  if (!userId || !releaseId) return;
  try {
    const previous = storage?.getItem(`${prefix}${userId}`);
    if (!previous || releaseId > previous) storage?.setItem(`${prefix}${userId}`, releaseId);
  } catch {
    // Private mode or full storage: the popup or dot may show again, nothing breaks.
  }
}

export function readLastSeen(userId, storage = globalThis.localStorage) {
  return readId(storagePrefix, userId, storage);
}

export function markSeen(userId, releaseId, storage = globalThis.localStorage) {
  writeId(storagePrefix, userId, releaseId, storage);
}

export function readLastOpened(userId, storage = globalThis.localStorage) {
  return readId(openedPrefix, userId, storage);
}

export function markOpened(userId, releaseId, storage = globalThis.localStorage) {
  writeId(openedPrefix, userId, releaseId, storage);
}
