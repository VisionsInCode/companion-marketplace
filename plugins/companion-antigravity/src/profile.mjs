import { join } from 'node:path';
import { readJsonSafe, writeJsonAtomic } from './storage.mjs';

export const KNOWN_ANIMALS = Object.freeze([
  'cat', 'dog', 'owl', 'rabbit', 'lion', 'bear', 'tiger', 'panda', 'octopus', 'mouse', 'penguin',
]);

export const ILLUSTRATED_ANIMALS = Object.freeze([
  'bear', 'cat', 'dog', 'lion', 'mouse', 'octopus', 'owl', 'panda', 'penguin', 'rabbit', 'tiger',
]);

export const ANIMAL_LABELS = Object.freeze({
  cat: 'Cat',
  dog: 'Dog',
  owl: 'Owl',
  rabbit: 'Rabbit',
  lion: 'Lion',
  bear: 'Bear',
  tiger: 'Tiger',
  panda: 'Panda',
  octopus: 'Octopus',
  mouse: 'Mouse',
  penguin: 'Penguin',
});

export const VALID_LOOKS = new Set(['illustrated', 'classic']);
export const VALID_VIEWS = new Set(['upper', 'head']);
export const VALID_SEASONS = new Set([
  'auto', 'off', 'st-nicholas', 'christmas', 'lucia', 'new-year', 'valentine', 'easter', 'midsummer', 'halloween',
]);

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

export function cleanLabel(value, max = 40) {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
  const chars = [...cleaned];
  return chars.length > max ? chars.slice(0, max).join('').trimEnd() : cleaned;
}

export function defaultProfile() {
  return {
    companionName: 'Kiki',
    userName: '',
    avatarId: 'cat',
    look: 'illustrated',
    view: 'upper',
    season: 'auto',
    showAvatar: true,
    showMarks: true,
    keepDiary: true,
  };
}

export function sanitizeProfile(raw, base = defaultProfile()) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const avatarId = KNOWN_ANIMALS.includes(input.avatarId) ? input.avatarId : base.avatarId;
  const hasIllustrated = ILLUSTRATED_ANIMALS.includes(avatarId);
  const requestedLook = VALID_LOOKS.has(input.look) ? input.look : base.look;
  const look = hasIllustrated ? requestedLook : 'classic';
  const view = VALID_VIEWS.has(input.view) ? input.view : base.view;
  const season = VALID_SEASONS.has(input.season) ? input.season : base.season;
  const nameRaw = input.companionName !== undefined ? cleanLabel(input.companionName, 40) : base.companionName;
  const companionName = nameRaw || base.companionName || ANIMAL_LABELS[avatarId] || 'Kiki';
  const userName = input.userName !== undefined ? cleanLabel(input.userName, 40) : base.userName;
  return {
    companionName,
    userName,
    avatarId,
    look,
    view,
    season,
    showAvatar: typeof input.showAvatar === 'boolean' ? input.showAvatar : base.showAvatar,
    showMarks: typeof input.showMarks === 'boolean' ? input.showMarks : base.showMarks,
    keepDiary: typeof input.keepDiary === 'boolean' ? input.keepDiary : base.keepDiary,
  };
}

export function profileFile(dataDir) {
  return join(dataDir, 'profile.json');
}

export async function loadProfile(dataDir) {
  const res = await readJsonSafe(profileFile(dataDir), 32 * 1024);
  if (!res.ok || !res.data) return defaultProfile();
  return sanitizeProfile(res.data);
}

export async function updateProfile(dataDir, patch) {
  const current = await loadProfile(dataDir);
  const next = sanitizeProfile({ ...current, ...(patch && typeof patch === 'object' ? patch : {}) }, current);
  await writeJsonAtomic(profileFile(dataDir), next);
  return next;
}
