const israelClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function attendanceDateTimeInput(value) {
  if (!value) return '';
  const parts = Object.fromEntries(israelClock.formatToParts(new Date(value)).map(({ type, value: part }) => [type, part]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

// datetime-local has no time zone. Resolve it in Israel even on devices abroad,
// rejecting nonexistent daylight-saving times instead of silently moving them.
export function attendanceDateTimeISO(value, original) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  if (original && attendanceDateTimeInput(original) === value) return original;
  const wallTime = Date.parse(`${value}:00Z`);
  if (!Number.isFinite(wallTime)) return null;
  const candidates = [2, 3].map((offset) => new Date(wallTime - offset * 3600000).toISOString())
    .filter((candidate) => attendanceDateTimeInput(candidate) === value);
  // During the repeated autumn hour prefer the occurrence nearest the original.
  if (original) candidates.sort((left, right) => Math.abs(Date.parse(left) - Date.parse(original)) - Math.abs(Date.parse(right) - Date.parse(original)));
  return candidates[0] || null;
}

export function attendanceCorrectionChanges(session, start, end, now = new Date()) {
  const startedAt = attendanceDateTimeISO(start, session.started_at);
  const endedAt = end ? attendanceDateTimeISO(end, session.ended_at) : null;
  if (!startedAt || (end && !endedAt)) throw new Error('attendanceCorrection.invalidDate');
  if (session.ended_at && !endedAt) throw new Error('attendanceCorrection.endRequired');
  if (endedAt && Date.parse(endedAt) <= Date.parse(startedAt)) throw new Error('attendanceCorrection.endBeforeStart');
  if (Date.parse(startedAt) > Number(now) || (endedAt && Date.parse(endedAt) > Number(now))) throw new Error('attendanceCorrection.future');
  return { started_at: startedAt, ended_at: endedAt, attendance_date: start.slice(0, 10) };
}

export async function correctAttendanceSession(client, { session, userId, start, end, now }) {
  if (!userId || session.worker_id !== userId || session.is_all_day || session.pending_sync) {
    throw new Error('attendanceCorrection.unavailable');
  }
  const changes = attendanceCorrectionChanges(session, start, end, now);
  // Owner filtering complements RLS. Compare the original times so a stale form
  // cannot overwrite a checkout or another correction made on a different device.
  let request = client.from('attendance_sessions').update(changes)
    .eq('id', session.id).eq('worker_id', userId).eq('is_all_day', false)
    .eq('started_at', session.started_at);
  request = session.ended_at ? request.eq('ended_at', session.ended_at) : request.is('ended_at', null);
  const { data, error } = await request.select('*').maybeSingle();
  if (error) throw new Error('attendanceCorrection.saveFailed', { cause: error });
  if (!data) throw new Error('attendanceCorrection.conflict');
  return data;
}
