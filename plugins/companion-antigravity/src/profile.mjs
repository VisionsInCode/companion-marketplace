import { join } from 'node:path';
import { readJsonSafe, writeJsonAtomic } from './storage.mjs';
import { DEFAULT_WARDROBE, normalizeWardrobe } from './wardrobe-style.mjs';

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

export const MAX_REPLY_STYLE_LENGTH = 1000;
export const DEFAULT_REPLY_STYLE_TEXT = 'Before each reply in this chat, consider two or three ways to answer. Take into account what I just said, what we already know, and what I’m trying to do. Give me the one answer that feels most natural, useful, and honest. Be warm when it helps and direct when you disagree.';

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const REPLY_CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/g;

export function cleanLabel(value, max = 40) {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
  const chars = [...cleaned];
  return chars.length > max ? chars.slice(0, max).join('').trimEnd() : cleaned;
}

export function cleanReplyText(value, max = MAX_REPLY_STYLE_LENGTH) {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(/\r\n?/g, '\n').replace(REPLY_CONTROL_CHARS, '');
  const chars = [...cleaned];
  return chars.length > max ? chars.slice(0, max).join('') : cleaned;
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
    wardrobe: { ...DEFAULT_WARDROBE },
    replyStyle: { enabled: false, text: DEFAULT_REPLY_STYLE_TEXT },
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
  const baseReply = base.replyStyle && typeof base.replyStyle === 'object'
    ? base.replyStyle
    : { enabled: false, text: DEFAULT_REPLY_STYLE_TEXT };
  const rawReply = input.replyStyle && typeof input.replyStyle === 'object' && !Array.isArray(input.replyStyle)
    ? input.replyStyle
    : null;
  const replyEnabled = rawReply && typeof rawReply.enabled === 'boolean' ? rawReply.enabled : Boolean(baseReply.enabled);
  const rawReplyText = rawReply && typeof rawReply.text === 'string'
    ? cleanReplyText(rawReply.text)
    : cleanReplyText(baseReply.text ?? DEFAULT_REPLY_STYLE_TEXT);
  const replyText = replyEnabled && !rawReplyText.trim()
    ? (cleanReplyText(baseReply.text ?? '') || DEFAULT_REPLY_STYLE_TEXT)
    : rawReplyText;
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
    wardrobe: input.wardrobe && typeof input.wardrobe === 'object' && !Array.isArray(input.wardrobe)
      ? normalizeWardrobe(input.wardrobe)
      : input.wardrobe === null
        ? { ...DEFAULT_WARDROBE }
        : normalizeWardrobe(base.wardrobe),
    replyStyle: { enabled: replyEnabled, text: replyText },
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
