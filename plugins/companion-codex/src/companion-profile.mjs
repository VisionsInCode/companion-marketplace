import { watchFile, unwatchFile } from 'node:fs';
import { lstat, mkdir, readdir } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { prepareLeagueDirectory, readLeagueJson, withLeagueLock } from './battle-marks.mjs';
import { UUID } from './contract.mjs';
import { APPEARANCE_SEASONS } from './seasonal-appearance.mjs';
import { replaceJson } from './voice-core.mjs';
import { KOKORO_VOICES } from './kokoro-catalog.mjs';
import { KITTEN_VOICES } from './kitten-catalog.mjs';
import { verifyKokoroManifest } from './kokoro.mjs';
import { verifyKittenManifest } from './kitten.mjs';
import { hasEnrolledLoyalVoice } from './loyal-core.mjs';
import { normalizeWardrobe, WARDROBE_ACCENT_IDS, WARDROBE_AURA_IDS, WARDROBE_COAT_IDS } from './handsfree/wardrobe-style.mjs';

export const HANDSFREE_AVATARS = Object.freeze(['dog', 'cat', 'owl', 'rabbit', 'lion', 'bear', 'tiger', 'panda', 'octopus', 'mouse', 'penguin']);
export const APPEARANCE_LOOKS = Object.freeze(['classic', 'illustrated']);
export const APPEARANCE_FIELDS = Object.freeze(['avatarId', 'view', 'season', 'look', 'wardrobe']);
const WARDROBE_KEYS = new Set(['accent', 'coat', 'aura']);
export const validWardrobe = value => object(value)
  && Object.keys(value).every(k => WARDROBE_KEYS.has(k))
  && (value.accent === undefined || WARDROBE_ACCENT_IDS.includes(value.accent))
  && (value.coat === undefined || WARDROBE_COAT_IDS.includes(value.coat))
  && (value.aura === undefined || WARDROBE_AURA_IDS.includes(value.aura));
const animalLookKeys = Object.freeze({ owl: 'owlLook', dog: 'dogLook', octopus: 'octopusLook', bear: 'bearLook', rabbit: 'rabbitLook', tiger: 'tigerLook', panda: 'pandaLook', mouse: 'mouseLook', lion: 'lionLook', penguin: 'penguinLook' });
const animalLookFields = Object.values(animalLookKeys);
export const APPEARANCE_PREFERENCE_FIELDS = Object.freeze([...APPEARANCE_FIELDS, ...animalLookFields]);
export const validCompanionName = value => typeof value === 'string' && !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value) && [...value.trim()].length <= 40;
export const MAX_REPLY_STYLE_LENGTH = 1000;
export const DEFAULT_REPLY_STYLE_TEXT = 'Before each reply in this chat, consider two or three ways to answer. Take into account what I just said, what we already know, and what I’m trying to do. Give me the one answer that feels most natural, useful, and honest. Be warm when it helps and direct when you disagree.';
export const explicitProfileActions = new Set(['save-profile', 'set-avatar-enabled', 'set-voice-enabled', 'set-reply-style']);
export const profileActions = new Set([...explicitProfileActions, 'select-appearance', 'select-names']);
export const revokesVoice = args => args?.action === 'set-voice-enabled' && args.enabled === false;
export const voiceActions = new Set(['start', 'resume', 'mic-test', 'saved', 'audio', 'playback-started', 'select-voice', 'setup-start',
  'setup-check', 'loyal-enroll', 'loyal-check', 'loyal-toggle', 'loyal-threshold', 'live-start', 'live-mic', 'live-assistant',
  'live-interrupt', 'live-confirm', 'select-conversation']);

const defaultAppearance = Object.freeze({ avatarId: 'cat', view: 'head', season: 'auto' });
const freshAppearance = Object.freeze({ ...defaultAppearance, look: 'illustrated',
  ...Object.fromEntries(animalLookFields.map(key => [key, 'illustrated'])) });
const defaultNames = Object.freeze({ userName: '', companionName: '' });
const defaultReplyStyle = Object.freeze({ enabled: false, text: DEFAULT_REPLY_STYLE_TEXT });
const maxProfileBytes = 16 * 1024;
const voiceKey = 'voice-spike-voice-enabled';
const blank = Object.freeze({ schemaVersion: 1, onboarded: false, avatarEnabled: false, voiceEnabled: false, voiceRevision: 0,
  appearance: freshAppearance, names: defaultNames, replyStyle: defaultReplyStyle });
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const validAppearance = value => object(value) && HANDSFREE_AVATARS.includes(value.avatarId) && ['head', 'upper'].includes(value.view) &&
  (value.season === undefined || APPEARANCE_SEASONS.includes(value.season)) &&
  (value.look === undefined || APPEARANCE_LOOKS.includes(value.look)) &&
  (value.wardrobe === undefined || validWardrobe(value.wardrobe));
export const validAppearancePreference = value => validAppearance(value) &&
  animalLookFields.every(key => value[key] === undefined || APPEARANCE_LOOKS.includes(value[key]));
const namesValid = value => object(value) && validCompanionName(value.userName) && validCompanionName(value.companionName) && value.companionName.trim() !== '';
const replyStyleValid = value => {
  if (!object(value)) return false;
  const { enabled, text } = value;
  return typeof enabled === 'boolean' && typeof text === 'string' && text.length <= 2 * MAX_REPLY_STYLE_LENGTH &&
    [...text].length <= MAX_REPLY_STYLE_LENGTH && (!enabled || text.trim() !== '') &&
    !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text.replace(/\r?\n|\t/g, ''));
};
const profileValid = value => object(value) && value.schemaVersion === 1 && value.onboarded === true && typeof value.avatarEnabled === 'boolean' &&
  typeof value.voiceEnabled === 'boolean' && Number.isSafeInteger(value.voiceRevision) && value.voiceRevision >= 0 && validAppearancePreference(value.appearance) && namesValid(value.names);
const unavailable = () => new Error('The local companion profile could not be read or saved. Voice stays off.');

export function updateAppearance(current, { avatarId, view, season, look, wardrobe }) {
  // The original look field belongs to Cat even when a different animal was active.
  return { ...current, avatarId, view,
    ...(season === undefined ? {} : { season }),
    ...(look === undefined ? {} : { [animalLookKeys[avatarId] ?? 'look']: look }),
    ...(wardrobe === undefined ? {} : { wardrobe: normalizeWardrobe(wardrobe) }) };
}

export function appearanceStatus(appearance) {
  const { avatarId, view, season, wardrobe } = appearance;
  const look = appearance[animalLookKeys[avatarId] ?? 'look'];
  return {
    avatarId,
    view,
    ...(season === undefined ? {} : { season }),
    ...(look === undefined ? {} : { look }),
    ...(wardrobe === undefined ? {} : { wardrobe: normalizeWardrobe(wardrobe) }),
  };
}

export function validProfileCommand(args) {
  if (!object(args) || !profileActions.has(args.action)) return false;
  let keys, valid;
  if (args.action === 'save-profile') {
    keys = ['avatarId', 'companionName', 'look', 'explicitUser'];
    valid = args.explicitUser === true && HANDSFREE_AVATARS.includes(args.avatarId) && validCompanionName(args.companionName) && args.companionName.trim() !== '' &&
      (args.look === undefined || APPEARANCE_LOOKS.includes(args.look));
  } else if (args.action === 'set-reply-style') {
    keys = ['enabled', 'text', 'explicitUser'];
    valid = args.explicitUser === true && replyStyleValid(args);
  } else if (explicitProfileActions.has(args.action)) {
    keys = ['enabled', 'explicitUser'];
    valid = args.explicitUser === true && typeof args.enabled === 'boolean';
  } else if (args.action === 'select-appearance') {
    keys = APPEARANCE_FIELDS;
    valid = validAppearance(args);
  } else {
    keys = ['userName', 'companionName'];
    valid = namesValid(args);
  }
  return valid && Object.keys(args).every(key => key === 'action' || keys.includes(key));
}

export function explicitProfileCommand(args) {
  if (!object(args) || !explicitProfileActions.has(args.action)) throw new Error('Invalid companion profile action.');
  const { sessionId, operationId, ...command } = args;
  if (!validProfileCommand(command) || [sessionId, operationId].some(id => id !== undefined && (typeof id !== 'string' || !UUID.test(id))))
    throw new Error('Invalid companion profile action.');
  return command;
}

export function profileStatus(profile = blank) {
  const { onboarded, avatarEnabled, voiceEnabled, appearance, names } = profile;
  // A missing or damaged optional setting can use the default without affecting the existing profile.
  const { enabled, text } = replyStyleValid(profile.replyStyle) ? profile.replyStyle : defaultReplyStyle;
  const legacyLooks = !onboarded && profile.legacyAppearance ? HANDSFREE_AVATARS
    .filter(avatarId => avatarId !== appearance.avatarId)
    .map(avatarId => [avatarId, appearance[animalLookKeys[avatarId] ?? 'look']])
    .filter(([, look]) => APPEARANCE_LOOKS.includes(look)) : [];
  return { onboarded, avatarEnabled, voiceEnabled, appearance: appearanceStatus(appearance),
    names: { userName: names.userName, companionName: names.companionName }, replyStyle: { enabled, text },
    ...(profile.legacyAppearance ? { legacyAppearance: true } : {}),
    ...(legacyLooks.length ? { legacyLooks: Object.fromEntries(legacyLooks) } : {}),
    ...(profile.unavailable ? { unavailable: true } : {}) };
}

async function privateDirectory(path) {
  try { if (!(await lstat(path)).isDirectory()) throw unavailable(); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

export function createCompanionProfile(projectRoot, legacyProject = projectRoot) {
  if (!isAbsolute(projectRoot ?? '') || !isAbsolute(legacyProject ?? '')) return null;
  const local = join(projectRoot, '.local'), directory = join(local, 'handsfree'), file = join(directory, 'profile.json');
  const legacyLocal = join(legacyProject, '.local'), runtime = join(legacyLocal, 'handsfree', 'runtime'), chats = join(runtime, 'chats');
  let legacyHint = blank;
  async function readProfile() {
    for (const path of [projectRoot, local, directory]) if (!await privateDirectory(path)) return null;
    try {
      const stored = await readLeagueJson(file, maxProfileBytes).catch(error => {
        // A concurrent atomic rename can occur between the path and handle checks.
        if (error.message !== 'League file changed before it could be read.') throw error;
        return readLeagueJson(file, maxProfileBytes);
      });
      if (!object(stored)) throw unavailable();
      const { [voiceKey]: explicit, ...fields } = stored;
      const profile = { ...fields, voiceEnabled: Object.hasOwn(stored, voiceKey) ? explicit : fields.voiceEnabled };
      if (!profileValid(profile)) throw unavailable();
      return profile;
    } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }
  async function legacyDirectories(threadId) {
    for (const path of [legacyProject, legacyLocal, join(runtime, '..'), runtime]) {
      try { if (!await privateDirectory(path)) return []; } catch { return []; }
    }
    const candidates = [runtime];
    if (await privateDirectory(chats).catch(() => false)) {
      const entries = await readdir(chats, { withFileTypes: true });
      const ids = entries.filter(entry => entry.isDirectory() && UUID.test(entry.name)).map(entry => entry.name).sort();
      if (ids.includes(threadId)) candidates.push(join(chats, threadId));
      candidates.push(...ids.filter(id => id !== threadId).map(id => join(chats, id)));
    }
    return candidates;
  }
  async function legacyVoiceEnabled(roots) {
    for (const root of roots) {
      const speech = await readLeagueJson(join(root, 'voice-preference.json'), 4096).catch(() => null);
      if (speech?.schemaVersion === 1 && (KOKORO_VOICES.some(voice => voice.id === speech.voiceId) ||
          KITTEN_VOICES.some(voice => voice.id === speech.voiceId) || /^(windows|macos):[a-f0-9]{24}$/.test(speech.voiceId ?? ''))) return true;
      const current = await readLeagueJson(join(root, 'current.json'), 4096).catch(() => null);
      if (current?.mode === true && UUID.test(current.sessionId ?? '') && UUID.test(current.operationId ?? '') &&
          ['armed', 'preparing-input', 'listening', 'checking', 'transcribing', 'sending', 'waiting', 'synthesizing', 'ready', 'speaking', 'buffering', 'paused'].includes(current.phase)) return true;
      if (current?.mode === false && UUID.test(current.sessionId ?? '') && UUID.test(current.operationId ?? '')) {
        const resume = await readLeagueJson(join(root, 'renderer-resume.json'), 4096).catch(() => null);
        if (resume?.schemaVersion === 1 && resume.available === true && UUID.test(resume.threadId ?? '') &&
            resume.sessionId === current.sessionId && resume.operationId === current.operationId) return true;
      }
    }
    const checks = await Promise.allSettled([
      verifyKokoroManifest(join(legacyLocal, 'kokoro-deps', 'manifest.json'), legacyLocal),
      verifyKittenManifest(join(legacyLocal, 'kitten-deps', 'manifest.json'), legacyLocal),
      hasEnrolledLoyalVoice(legacyProject),
    ]);
    return checks.some(check => check.status === 'fulfilled' && Boolean(check.value));
  }
  async function legacyProfile(threadId) {
    const candidates = await legacyDirectories(threadId);
    let savedAppearance;
    for (const root of candidates) {
      const appearance = await readLeagueJson(join(root, 'appearance-preference.json'), 4096).catch(() => null);
      const selected = appearance?.schemaVersion === 1 && validAppearancePreference(appearance) ?
        Object.fromEntries(APPEARANCE_PREFERENCE_FIELDS.filter(key => Object.hasOwn(appearance, key)).map(key => [key, appearance[key]])) : null;
      if (!savedAppearance && selected) savedAppearance = selected;
      const names = await readLeagueJson(join(root, 'name-preference.json'), 4096).catch(() => null);
      if (names?.schemaVersion === 1 && namesValid(names)) {
        return { ...blank, onboarded: true, avatarEnabled: true, voiceEnabled: await legacyVoiceEnabled(candidates),
          appearance: selected ?? savedAppearance ?? defaultAppearance,
          names: { userName: names.userName.trim(), companionName: names.companionName.trim() } };
      }
    }
    return savedAppearance ? { ...blank, appearance: savedAppearance, legacyAppearance: true } : blank;
  }
  async function writable() {
    await mkdir(projectRoot, { recursive: true, mode: 0o700 });
    await prepareLeagueDirectory(directory, projectRoot);
  }
  function save(profile) {
    const { voiceEnabled, ...fields } = profile;
    const stored = { ...fields, [voiceKey]: voiceEnabled };
    if (Buffer.byteLength(JSON.stringify(stored, null, 2) + '\n') > maxProfileBytes) throw unavailable();
    return replaceJson(file, stored);
  }
  async function load(threadId, { migrate = false } = {}) {
    try {
      const stored = await readProfile();
      if (stored || !migrate) return stored ?? legacyHint;
      const legacy = await legacyProfile(threadId);
      if (!legacy.onboarded) { legacyHint = legacy; return legacyHint; }
      await writable();
      return await withLeagueLock(file, async () => {
        const current = await readProfile();
        if (current) return current;
        await save(legacy);
        return legacy;
      });
    } catch { return { ...blank, unavailable: true }; }
  }
  async function update(args, threadId) {
    if (!validProfileCommand(args)) throw new Error('Invalid companion profile action.');
    const initial = await load(threadId, { migrate: true });
    if (initial.unavailable) throw unavailable();
    if (args.action === 'save-profile' ? initial.onboarded : !initial.onboarded) throw new Error('Refresh the companion profile before editing it.');
    const inheritedVoice = args.action === 'save-profile' && !initial.onboarded && await legacyVoiceEnabled(await legacyDirectories(threadId));
    await writable();
    return withLeagueLock(file, async () => {
      const current = await readProfile() ?? initial;
      if (args.action === 'save-profile' ? current.onboarded : !current.onboarded) throw new Error('Refresh the companion profile before editing it.');
      const next = { ...current };
      if (args.action === 'save-profile') {
        delete next.legacyAppearance;
        next.onboarded = true;
        next.avatarEnabled = true;
        next.voiceEnabled = inheritedVoice;
        next.appearance = updateAppearance(current.appearance, { ...args, view: current.appearance.view });
        next.names = { ...current.names, companionName: args.companionName.trim() };
      } else if (args.action === 'set-avatar-enabled') next.avatarEnabled = args.enabled;
      else if (args.action === 'set-voice-enabled') {
        next.voiceEnabled = args.enabled;
        if (current.voiceEnabled && !args.enabled) next.voiceRevision++;
      } else if (args.action === 'set-reply-style') {
        next.replyStyle = { ...(object(current.replyStyle) ? current.replyStyle : {}), enabled: args.enabled, text: args.text };
      } else if (args.action === 'select-appearance') {
        next.appearance = updateAppearance(current.appearance, args);
      } else {
        next.names = { ...current.names, userName: args.userName.trim(), companionName: args.companionName.trim() };
      }
      if (!profileValid(next)) throw unavailable();
      await save(next);
      return next;
    });
  }
  return { load, update,
    watch(callback) { const listener = () => callback(); watchFile(file, { persistent: false, interval: 200 }, listener); return () => unwatchFile(file, listener); },
    async withVoice(revision, invoke) {
      await prepareLeagueDirectory(directory, projectRoot);
      return withLeagueLock(file, async () => {
        const current = await readProfile();
        if (!current?.voiceEnabled || current.voiceRevision !== revision) throw new Error('Voice permission changed before dispatch.');
        await invoke();
      });
    },
  };
}
