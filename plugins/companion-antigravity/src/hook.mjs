import { recordHookEvent } from './activity.mjs';
import { loadProfile } from './profile.mjs';
import { resolveDataDir } from './storage.mjs';

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function isPreToolEvent(argEvent, payload) {
  if (argEvent === 'PreToolUse') return true;
  if (argEvent) return false;
  const name = String(payload?.hookEventName ?? '');
  if (name === 'PreToolUse' || name === 'pre_tool_use') return true;
  if (name && name !== 'PreToolUse') return false;
  return Boolean(payload?.toolCall && !Object.hasOwn(payload, 'error'));
}

async function main() {
  const argEvent = process.argv[2] || '';
  let payload = null;
  try {
    const raw = await readStdin();
    if (raw.trim()) {
      payload = JSON.parse(raw);
      const effectivePayload = argEvent ? { ...payload, hookEventName: argEvent } : payload;
      const dataDir = resolveDataDir();
      const profile = await loadProfile(dataDir);
      await recordHookEvent(dataDir, effectivePayload, { keepDiary: profile.keepDiary, mainAnimal: profile.avatarId });
    }
  } catch {
    // Hooks must fail open and never slow down or block the agent loop.
  }
  const reply = isPreToolEvent(argEvent, payload) ? { decision: 'allow' } : {};
  process.stdout.write(`${JSON.stringify(reply)}\n`);
}

await main();
