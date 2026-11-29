import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import i18next from 'i18next';
import { attendanceCorrectionChanges, attendanceDateTimeInput, attendanceDateTimeISO, correctAttendanceSession } from './attendanceCorrection.js';
import { personalAttendanceRows } from './personalReport.js';
import { createPersonalAttendanceWorkbook } from './exportPersonalAttendance.js';
import { heTranslations, enTranslations, elTranslations } from '../../language/resources.js';
import { heAttendanceCorrection } from '../correctionTranslations.js';

const session = { id: 'entry-1', worker_id: 'me', started_at: '2026-11-12T06:00:24.123Z', ended_at: '2026-11-12T14:00:45Z', attendance_date: '2026-11-12', attendance_type: 'office', is_all_day: false, end_note: 'Original note Ω', started_lat: 31.5 };
const now = new Date('2026-11-29T12:00:00Z');

test('Israel wall times roundtrip across winter, summer, midnight and repeated autumn hours', () => {
  for (const [instant, input] of [
    ['2026-11-12T06:00:24.123Z', '2026-11-12T08:00'],
    ['2026-06-12T05:00:00Z', '2026-06-12T08:00'],
    ['2026-11-12T22:30:00Z', '2026-11-13T00:30'],
    ['2026-10-24T22:30:00Z', '2026-10-25T01:30'],
    ['2026-10-24T23:30:00Z', '2026-10-25T01:30'],
  ]) {
    assert.equal(attendanceDateTimeInput(instant), input);
    assert.equal(attendanceDateTimeISO(input, instant), instant);
  }
  assert.equal(attendanceDateTimeISO('2026-06-12T08:15'), '2026-06-12T05:15:00.000Z');
  assert.equal(attendanceDateTimeISO('2026-11-12T08:15'), '2026-11-12T06:15:00.000Z');
});

test('reject invalid dates and the Israel daylight-saving gap', () => {
  for (const value of ['', 'bad', '2026-02-30T08:00', '2026-11-12T24:00', '2026-03-27T02:30']) {
    assert.equal(attendanceDateTimeISO(value), null, value);
  }
});

test('corrections support overnight shifts and keep precise unchanged timestamps', () => {
  assert.deepEqual(attendanceCorrectionChanges(session, '2026-11-12T08:00', '2026-11-12T16:00', now), {
    started_at: session.started_at, ended_at: session.ended_at, attendance_date: session.attendance_date,
  });
  const changes = attendanceCorrectionChanges(session, '2026-11-13T23:00', '2026-11-14T02:00', now);
  assert.equal(changes.attendance_date, '2026-11-13');
  assert.equal(Date.parse(changes.ended_at) - Date.parse(changes.started_at), 3 * 3600000);
});

test('prevent reversed times, reopening closed entries and future attendance', () => {
  assert.throws(() => attendanceCorrectionChanges(session, '2026-11-12T08:00', '', now), /endRequired/);
  for (const end of ['2026-11-12T07:59', '2026-11-12T08:00']) {
    assert.throws(() => attendanceCorrectionChanges(session, '2026-11-12T08:01', end, now), /endBeforeStart/);
  }
  assert.throws(() => attendanceCorrectionChanges(session, '2026-11-30T08:00', '2026-11-30T16:00', now), /future/);
  assert.throws(() => attendanceCorrectionChanges(session, '2026-11-12T08:00', '2026-11-30T16:00', now), /future/);
  assert.equal(attendanceCorrectionChanges({ ...session, ended_at: null }, '2026-11-12T08:00', '', now).ended_at, null);
  assert.ok(attendanceCorrectionChanges({ ...session, ended_at: null }, '2026-11-12T08:00', '2026-11-12T16:00', now).ended_at);
});

function database(response = 'success') {
  const calls = [];
  const client = createClient('https://attendance-test.invalid', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url: new URL(url), method: init.method, body });
      if (response === 'denied') return new Response(JSON.stringify({ code: '42501', message: 'denied' }), { status: 403 });
      return new Response(JSON.stringify(response === 'conflict' ? [] : [{ ...session, ...body }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } },
  });
  return { client, calls };
}

test('actual Supabase client emits an owner-scoped optimistic PATCH and updates report and Excel totals', async () => {
  const { client, calls } = database();
  const updated = await correctAttendanceSession(client, { session, userId: 'me', start: '2026-11-12T09:00', end: '2026-11-12T15:30', now });
  assert.equal(calls.length, 1);
  const { url, method, body } = calls[0];
  assert.equal(url.pathname, '/rest/v1/attendance_sessions');
  assert.equal(method, 'PATCH');
  for (const [key, value] of Object.entries({ id: 'eq.entry-1', worker_id: 'eq.me', is_all_day: 'eq.false', started_at: `eq.${session.started_at}`, ended_at: `eq.${session.ended_at}`, select: '*' })) {
    assert.equal(url.searchParams.get(key), value);
  }
  assert.deepEqual(Object.keys(body).sort(), ['attendance_date', 'ended_at', 'started_at']);
  assert.equal(updated.end_note, session.end_note);
  assert.equal(updated.started_lat, session.started_lat);
  assert.equal(personalAttendanceRows([updated], 'me', '2026-11-01', '2026-11-30', now)[0].minutes, 390);
  for (const language of ['he', 'en', 'el']) {
    const workbook = await createPersonalAttendanceWorkbook({ attendance: [updated], work: [], userId: 'me', from: '2026-11-01', to: '2026-11-30', now, language });
    assert.equal(workbook.worksheets[0].getCell('E7').value, 6.5);
    assert.equal(workbook.worksheets[0].getCell('E4').value.result, 6.5);
    assert.equal(workbook.worksheets[0].getCell('G7').value, session.end_note);
  }
});

test('open entries use a null comparison and cannot overwrite a concurrent checkout', async () => {
  const { client, calls } = database('conflict');
  await assert.rejects(correctAttendanceSession(client, { session: { ...session, ended_at: null }, userId: 'me', start: '2026-11-12T09:00', end: '', now }), /conflict/);
  assert.equal(calls[0].url.searchParams.get('ended_at'), 'is.null');
});

test('permission failures and stale entries never report success', async () => {
  for (const [response, error] of [['conflict', /conflict/], ['denied', /saveFailed/]]) {
    const { client } = database(response);
    await assert.rejects(correctAttendanceSession(client, { session, userId: 'me', start: '2026-11-12T09:00', end: '2026-11-12T16:00', now }), error);
  }
});

test('reject other workers, leave and unsynced entries without sending requests', async () => {
  const { client, calls } = database();
  for (const item of [{ ...session, worker_id: 'other' }, { ...session, is_all_day: true }, { ...session, pending_sync: true }]) {
    await assert.rejects(correctAttendanceSession(client, { session: item, userId: 'me', start: '2026-11-12T09:00', end: '2026-11-12T16:00', now }), /unavailable/);
  }
  assert.equal(calls.length, 0);
});

test('all correction UI, alerts and accessibility labels are translated in Hebrew, English and Greek', async () => {
  const sources = ['../components/AttendanceCorrectionDialog.jsx', '../../../routes/PersonalAttendancePage.jsx'].map((path) => readFileSync(new URL(path, import.meta.url), 'utf8')).join('\n');
  const usedKeys = [...sources.matchAll(/['"](attendanceCorrection\.[a-zA-Z]+)['"]/g)].map((match) => match[1]);
  for (const key of usedKeys) assert.ok(heAttendanceCorrection[key], key);
  for (const [language, dictionary] of [['he', heTranslations], ['en', enTranslations], ['el', elTranslations]]) {
    const instance = i18next.createInstance();
    await instance.init({ lng: language, fallbackLng: false, keySeparator: false, resources: { [language]: { translation: dictionary } } });
    for (const key of Object.keys(heAttendanceCorrection)) {
      assert.ok(Object.hasOwn(dictionary, key), `${language}: ${key}`);
      const translated = instance.t(key, { date: '12/11/2026' });
      assert.doesNotMatch(translated, /{{|attendanceCorrection\./);
      if (language !== 'he') assert.doesNotMatch(translated, /[\u0590-\u05ff]/);
    }
  }
});
