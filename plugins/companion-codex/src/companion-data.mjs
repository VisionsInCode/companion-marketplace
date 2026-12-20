import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

export function companionDataRoot({ platform = process.platform, env = process.env, home = homedir() } = {}) {
  const parent = platform === 'win32' ? env.LOCALAPPDATA : platform === 'darwin' && isAbsolute(home) ?
    join(home, 'Library', 'Application Support') : null;
  return isAbsolute(parent ?? '') ? join(parent, 'VoiceCompanion-Codex') : null;
}
