import { dirname, join } from 'node:path';
import { ChatBindingError, hostThreadId } from './chat-binding.mjs';
import { companionDataRoot } from './companion-data.mjs';
import { UUID } from './contract.mjs';
import { createDiaryCollector } from './diary-events.mjs';
import { createDiaryStore } from './diary-store.mjs';

const unavailable = 'The local Companion diary is unavailable in this chat.';
const topLevelSources = new Set(['cli', 'vscode', 'exec', 'appServer']);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const annotations = { destructiveHint: false, idempotentHint: true, openWorldHint: false };
export const diaryToolNames = { status: 'handsfree_diary_status', facts: 'handsfree_diary_facts' };
export const diaryTools = [
  { name: diaryToolNames.status, title: 'Read the local Companion diary',
    description: 'App-only local diary status. A diary preference can be saved only after an explicit panel toggle.',
    inputSchema: { type: 'object', properties: { enabled: { type: 'boolean' }, explicitUser: { type: 'boolean', const: true } },
      additionalProperties: false },
    annotations: { ...annotations, readOnlyHint: false }, _meta: { ui: { visibility: ['app'] } } },
  { name: diaryToolNames.facts, title: 'Read a short Companion diary summary',
    description: 'Use only when the user asks about time or days together or today’s training. Returns only those three local statistics. Never volunteer them in unrelated requests.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { ...annotations, readOnlyHint: true }, _meta: { ui: { visibility: ['model'] } } },
];

export function validDiaryArguments(name, args) {
  return object(args) && (Object.keys(args).length === 0 ||
    name === diaryToolNames.status && Object.keys(args).length === 2 && typeof args.enabled === 'boolean' && args.explicitUser === true);
}

const result = (text, meta) => ({ content: [{ type: 'text', text }], ...(meta ? { _meta: meta } : {}) });

export function createDiaryProtocol({ readThread, home, discover, dataRoot = companionDataRoot(), store, now } = {}) {
  if (!dataRoot && !store) return null;
  if (!store) {
    const localRoot = join(dataRoot, '.local');
    store = createDiaryStore({ localRoot, storageRoot: dirname(dataRoot), dir: join(localRoot, 'user', 'league'),
      ...(now ? { now: () => new Date(now()) } : {}) });
  }
  const collector = createDiaryCollector({ store, home, discover, now });
  const verified = new Map();
  async function verify(request) {
    const id = hostThreadId(request);
    if (!verified.has(id)) {
      if (verified.size >= 128) verified.delete(verified.keys().next().value);
      const check = Promise.resolve().then(() => readThread(id)).then(thread =>
        typeof thread?.id === 'string' && UUID.test(thread.id) && thread.id.toLowerCase() === id &&
        topLevelSources.has(thread.source) && thread.parentThreadId == null).catch(() => false);
      verified.set(id, check);
    }
    if (!await verified.get(id)) {
      verified.delete(id);
      throw new ChatBindingError(unavailable);
    }
  }
  return {
    start: collector.start,
    close: collector.close,
    async status(request, args) {
      await verify(request);
      if (Object.hasOwn(args, 'enabled')) await store.setEnabled(args.enabled);
      const page = await store.forPage();
      return result('Local Companion diary status.', { diary: { ...page, error: collector.error() ?? page.error } });
    },
    async facts(request) {
      try {
        await verify(request);
        return result(!collector.error() && await store.contextForPrompt() || unavailable);
      } catch { return result(unavailable); }
    },
  };
}
