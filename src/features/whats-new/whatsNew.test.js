import test from 'node:test';
import assert from 'node:assert/strict';
import { releases } from './releases.js';
import {
  latestReleaseId, localizedText, markOpened, markSeen, readLastOpened, readLastSeen, releasesForRole,
  showUpdateDot, unseenReleases,
} from './model.js';
import { heWhatsNew, enWhatsNew, elWhatsNew, ptWhatsNew } from './translations.js';
import { heTranslations, enTranslations, elTranslations, ptTranslations } from '../language/resources.js';

const roles = ['field_worker', 'drafter', 'manager', 'admin', 'viewer'];
const languages = ['he', 'en', 'el', 'pt'];
const text = (value) => ({ he: value, en: value, el: value, pt: value });
const sample = [
  { id: '2026-01-10', items: [{ id: 'a', path: '/app/a', title: text('a'), description: text('a') }] },
  {
    id: '2026-03-01',
    items: [
      { id: 'b', audience: ['manager'], path: '/app/b', title: text('b'), description: text('b') },
      { id: 'c', path: '/app/c', title: text('c'), description: text('c') },
    ],
  },
  { id: '2026-02-05', items: [{ id: 'd', audience: ['admin'], path: '/app/d', title: text('d'), description: text('d') }] },
];

function memoryStorage() {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) };
}

test('items are filtered by role, empty releases dropped, newest first', () => {
  const worker = releasesForRole(sample, 'field_worker');
  assert.deepEqual(worker.map((release) => release.id), ['2026-03-01', '2026-01-10']);
  assert.deepEqual(worker[0].items.map((item) => item.id), ['c']);
  const manager = releasesForRole(sample, 'manager');
  assert.deepEqual(manager[0].items.map((item) => item.id), ['b', 'c']);
  assert.equal(sample[1].items.length, 2, 'source data is not mutated');
});

test('unseen releases: everything newer than last seen, only the newest for first-timers', () => {
  const visible = releasesForRole(sample, 'admin');
  assert.deepEqual(unseenReleases(visible, null).map((release) => release.id), ['2026-03-01']);
  assert.deepEqual(unseenReleases(visible, '2026-01-10').map((release) => release.id), ['2026-03-01', '2026-02-05']);
  assert.deepEqual(unseenReleases(visible, '2026-03-01'), []);
  assert.equal(latestReleaseId(sample), '2026-03-01');
  assert.equal(latestReleaseId([]), null);
});

test('localized text falls back to English, then Hebrew', () => {
  assert.equal(localizedText({ he: 'שלום', en: 'Hi', el: '', pt: 'Olá' }, 'el'), 'Hi');
  assert.equal(localizedText({ he: 'שלום' }, 'pt'), 'שלום');
  assert.equal(localizedText({ he: 'שלום', pt: 'Olá' }, 'pt'), 'Olá');
  assert.equal(localizedText(undefined, 'he'), '');
});

test('last seen is stored per user and never moves backwards', () => {
  const storage = memoryStorage();
  assert.equal(readLastSeen('u1', storage), null);
  markSeen('u1', '2026-03-01', storage);
  markSeen('u1', '2026-01-10', storage);
  assert.equal(readLastSeen('u1', storage), '2026-03-01');
  assert.equal(readLastSeen('u2', storage), null);
  markSeen(null, '2026-03-01', storage);
  assert.equal(readLastSeen(null, storage), null);
});

test('header dot: two weeks after the newest visible release, until the page is opened', () => {
  const admin = releasesForRole(sample, 'admin');
  assert.equal(showUpdateDot(admin, null, new Date('2026-03-01T08:00:00Z')), true);
  assert.equal(showUpdateDot(admin, null, new Date('2026-03-14T23:59:00Z')), true);
  assert.equal(showUpdateDot(admin, null, new Date('2026-03-15T00:00:00Z')), false);
  assert.equal(showUpdateDot(admin, '2026-03-01', new Date('2026-03-02T00:00:00Z')), false);
  assert.equal(showUpdateDot(admin, '2026-02-05', new Date('2026-03-02T00:00:00Z')), true);
  assert.equal(showUpdateDot([], null, new Date('2026-03-02T00:00:00Z')), false);
});

test('opening the page is tracked separately from dismissing the popup', () => {
  const storage = memoryStorage();
  markSeen('u1', '2026-03-01', storage);
  assert.equal(readLastOpened('u1', storage), null);
  markOpened('u1', '2026-03-01', storage);
  markOpened('u1', '2026-01-10', storage);
  assert.equal(readLastOpened('u1', storage), '2026-03-01');
});

test('storage failures are swallowed', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(readLastSeen('u1', broken), null);
  assert.doesNotThrow(() => markSeen('u1', '2026-03-01', broken));
});

test('release data is complete and well formed', () => {
  const releaseIds = new Set();
  for (const release of releases) {
    assert.match(release.id, /^\d{4}-\d{2}-\d{2}$/, release.id);
    assert.ok(!Number.isNaN(Date.parse(release.id)), release.id);
    assert.ok(!releaseIds.has(release.id), `duplicate release ${release.id}`);
    releaseIds.add(release.id);
    assert.ok(release.items.length > 0 && release.items.length <= 5, `${release.id}: 1–5 items`);
    const itemIds = new Set();
    for (const item of release.items) {
      const label = `${release.id}/${item.id}`;
      assert.ok(item.id && !itemIds.has(item.id), label);
      itemIds.add(item.id);
      assert.match(item.path, /^\/app\//, label);
      if (item.audience !== undefined) {
        assert.ok(item.audience.length > 0, label);
        for (const role of item.audience) assert.ok(roles.includes(role), `${label}: unknown role ${role}`);
      }
      for (const field of ['title', 'description']) {
        for (const language of languages) {
          const value = item[field]?.[language];
          assert.ok(typeof value === 'string' && value.trim(), `${label}.${field}.${language}`);
          if (language !== 'he') assert.doesNotMatch(value, /[֐-׿]/, `${label}.${field}.${language}`);
        }
      }
    }
  }
  const sorted = [...releases].sort((a, b) => b.id.localeCompare(a.id));
  assert.deepEqual(releases.map((release) => release.id), sorted.map((release) => release.id), 'newest release first');
});

for (const [language, dictionary, resources] of [
  ['he', heWhatsNew, heTranslations], ['en', enWhatsNew, enTranslations],
  ['el', elWhatsNew, elTranslations], ['pt', ptWhatsNew, ptTranslations],
]) test(`interface copy is complete and registered in ${language}`, () => {
  assert.deepEqual(Object.keys(dictionary), Object.keys(heWhatsNew));
  for (const [key, value] of Object.entries(dictionary)) {
    assert.ok(value.trim(), key);
    assert.equal(resources[key], value, key);
    if (language !== 'he') assert.doesNotMatch(value, /[֐-׿]/, key);
    assert.deepEqual(value.match(/{{\w+}}/g), heWhatsNew[key].match(/{{\w+}}/g), key);
  }
});
