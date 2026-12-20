import { createHash, randomUUID } from 'node:crypto';
import { closeSync, constants, fstatSync, fsyncSync, lstatSync, openSync, readFileSync, readSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, parse, sep } from 'node:path';

export const meetingPageSize = 20;
const maxReviewBytes = 16 * 1024 * 1024;
const rowPattern = /^\[(\d{2,}:\d{2}:\d{2})\] (.+)$/;
const labeledPattern = /^\*\*(.+?):\*\* (.+)$/;
export const meetingSpeakerName = /^(?:\?|[\p{L}\p{N}][\p{L}\p{M}\p{N} .’'\-]{0,59})$/u;

function safeNotePath(directory, file) {
  if (dirname(file) !== directory || !/^meeting-[0-9A-Fa-fTZ-]+\.md$/.test(basename(file))) throw new Error('Invalid meeting file.');
  let parent = parse(directory).root;
  for (const part of directory.slice(parent.length).split(sep).filter(Boolean)) {
    parent = join(parent, part);
    if (!lstatSync(parent).isDirectory()) throw new Error('Invalid meeting directory.');
  }
}

function identity(info) {
  if (!info.isFile() || info.nlink !== 1n) throw new Error('The saved meeting file changed.');
  return [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(':');
}

function pathStamp(file) { return identity(lstatSync(file, { bigint: true })); }
export function meetingNoteStamp(directory, file) { safeNotePath(directory, file); return pathStamp(file); }

function writeNote(fd, words) {
  writeFileSync(fd, words);
  fsyncSync(fd);
  return fstatSync(fd, { bigint: true });
}

function closedStamp(file, written) {
  // Windows can update write timestamps when the last write handle closes.
  const found = lstatSync(file, { bigint: true });
  if (found.ino !== written.ino || found.dev !== written.dev || found.size !== written.size) throw new Error('The saved meeting file changed.');
  return identity(found);
}

function removeOwnedFile(file, created) {
  try {
    const found = lstatSync(file, { bigint: true });
    if (found.isFile() && found.nlink === 1n && found.dev === created.dev && found.ino === created.ino) unlinkSync(file);
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

export function createMeetingNote(directory, file, words) {
  safeNotePath(directory, file);
  const fd = openSync(file, 'wx', 0o600);
  let created, written;
  try {
    try { created = fstatSync(fd, { bigint: true }); written = writeNote(fd, words); }
    finally { closeSync(fd); }
    return closedStamp(file, written);
  } catch (error) {
    if (created) removeOwnedFile(file, created);
    throw error;
  }
}

export function discardMeetingNote(directory, file, stamp) {
  try { if (meetingNoteStamp(directory, file) === stamp) unlinkSync(file); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

function noteDigest(file, stamp, suffix = '') {
  const hash = createHash('sha256');
  const fd = openSync(file, 'r');
  try {
    if (identity(fstatSync(fd, { bigint: true })) !== stamp) throw new Error('The saved meeting file changed.');
    const buffer = Buffer.allocUnsafe(256 * 1024);
    let bytes;
    while ((bytes = readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, bytes));
    if (identity(fstatSync(fd, { bigint: true })) !== stamp) throw new Error('The saved meeting file changed.');
    return hash.update(suffix).digest('hex');
  } finally { closeSync(fd); }
}

function appendMeetingNote(directory, record, words) {
  const { file, noteStamp } = record;
  const stamp = meetingNoteStamp(directory, file);
  if (stamp !== noteStamp) throw new Error('The saved meeting file changed.');
  const fd = openSync(file, constants.O_WRONLY | constants.O_APPEND);
  let written;
  try {
    if (identity(fstatSync(fd, { bigint: true })) !== stamp) throw new Error('The saved meeting file changed.');
    written = writeNote(fd, words);
  } finally { closeSync(fd); }
  return closedStamp(file, written);
}

export function planMeetingAppend(directory, record, words, changes) {
  if (meetingNoteStamp(directory, record.file) !== record.noteStamp) throw new Error('The saved meeting file changed.');
  const digest = noteDigest(record.file, record.noteStamp, words);
  return { digest, changes, write: () => appendMeetingNote(directory, record, words) };
}

export function reconcileMeetingNote(directory, record) {
  const { pendingNote, file, noteStamp } = record;
  try {
    const stamp = meetingNoteStamp(directory, file);
    if (stamp === noteStamp) return { ...record, pendingNote: undefined };
    if (noteDigest(file, stamp) === pendingNote.digest) {
      return completeMeetingNote(record, stamp);
    }
  } catch { /* Missing or changed notes stay on disk as found. */ }
  return { ...record, pendingNote: undefined, noteConflict: true };
}

export function completeMeetingNote(record, noteStamp) {
  const { changes } = record.pendingNote;
  return { ...record, ...changes, elapsedMs: Math.max(record.elapsedMs ?? 0, changes.elapsedMs ?? 0), pendingNote: undefined, noteStamp };
}

export function meetingLine(time, speaker, text) { return `[${time}] **${speaker}:** ${text}`; }

function readNote(directory, record) {
  const { file, noteStamp, lines, firstLabeledLine = 1, lineVersions = {} } = record;
  if (meetingNoteStamp(directory, file) !== noteStamp) throw new Error('The saved meeting file changed.');
  const fd = openSync(file, 'r');
  let source;
  try {
    const info = fstatSync(fd, { bigint: true });
    if (identity(info) !== noteStamp || info.size > maxReviewBytes) throw new Error('The saved meeting file cannot be reviewed.');
    source = readFileSync(fd, 'utf8').split('\n');
    if (identity(fstatSync(fd, { bigint: true })) !== noteStamp) throw new Error('The saved meeting file changed.');
  } finally { closeSync(fd); }
  const rows = [];
  for (const [index, line] of source.entries()) {
    const match = rowPattern.exec(line);
    if (!match) continue;
    const id = rows.length + 1, version = lineVersions[id] ?? 0;
    const label = id >= firstLabeledLine || version ? labeledPattern.exec(match[2]) : null;
    if ((id >= firstLabeledLine || version) && (!label || !meetingSpeakerName.test(label[1]))) throw new Error('Invalid meeting line.');
    rows.push({ id, version, time: match[1], speaker: label?.[1] ?? '?', text: label?.[2] ?? match[2], index });
  }
  if (rows.length !== lines) throw new Error('The saved meeting file changed.');
  return { source, rows };
}

export function reviewMeetingLines(directory, record, requestedPage) {
  const { rows } = readNote(directory, record);
  const pages = Math.max(1, Math.ceil(rows.length / meetingPageSize));
  const page = Math.min(requestedPage ?? pages, pages);
  const start = (page - 1) * meetingPageSize;
  const speakers = [...new Set(rows.map(row => row.speaker).filter(speaker => speaker !== '?'))].slice(0, 40);
  return { page, pages, speakers, rows: rows.slice(start, start + meetingPageSize).map(({ id, version, time, speaker, text }) =>
    ({ id, version, time, speaker, text: text.length > 800 ? `${text.slice(0, 800)}…` : text })) };
}

export function planMeetingSpeaker(directory, record, { lineId, version, speaker }) {
  const { source, rows } = readNote(directory, record);
  const row = rows[lineId - 1];
  if (!row || row.version !== version) return null;
  if (row.speaker === speaker) return {};
  source[row.index] = meetingLine(row.time, speaker, row.text);
  const words = source.join('\n');
  const changes = { lineVersions: { ...record.lineVersions, [lineId]: version + 1 } };
  return { changes, digest: createHash('sha256').update(words).digest('hex'), write: () => replaceMeetingNote(directory, record, words) };
}

function replaceMeetingNote(directory, record, words) {
  const temporary = join(directory, `.speaker-${randomUUID()}.tmp`);
  const fd = openSync(temporary, 'wx', 0o600);
  try {
    try { writeNote(fd, words); }
    finally { closeSync(fd); }
    if (meetingNoteStamp(directory, record.file) !== record.noteStamp) throw new Error('The saved meeting file changed.');
    renameSync(temporary, record.file);
    return pathStamp(record.file);
  } finally {
    try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}
