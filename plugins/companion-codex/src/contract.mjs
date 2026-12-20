import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { stat } from 'node:fs/promises';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MODEL = /^[a-z0-9][a-z0-9._:-]{0,127}$/i;
export const PROTECTED_THREAD = '01a1c55b-f545-7eb3-b3e2-4186358e4061';
const rawResponseUsageFields = ['type', 'response_id', 'guardian', 'token_usage', 'usage_metadata'];
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function isRawResponseUsage(payload) {
  return record(payload) && payload.type === 'raw_response_completed' &&
    Object.keys(payload).length === rawResponseUsageFields.length &&
    rawResponseUsageFields.every(key => Object.hasOwn(payload, key)) &&
    typeof payload.response_id === 'string' && payload.response_id.length > 0 &&
    record(payload.guardian) && record(payload.token_usage) && payload.usage_metadata === null;
}

export function threadId(value) {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error('A full thread UUID is required.');
  return value.toLowerCase();
}
export function assertSendAllowed(value) {
  const thread = threadId(value);
  if (thread === PROTECTED_THREAD) throw new Error('This diagnostic chat is protected from further sends. Observation only.');
  return thread;
}
export function expectedModel(value) {
  if (typeof value !== 'string' || !MODEL.test(value)) throw new Error('An explicit model ID is required.');
  return value;
}
export function waitSeconds(value = '30') {
  if (!/^\d+$/.test(String(value)) || Number(value) > 60) throw new Error('wait-seconds must be an integer from 0 to 60.');
  return Number(value);
}
export function promptFor(nonce) {
  if (!UUID.test(nonce)) throw new Error('Invalid diagnostic nonce.');
  return `VoiceCompanion-Codex transport diagnostic ${nonce}. Please acknowledge ${nonce} in a short commentary message and continue the ongoing task. This diagnostic requests no file edits, commands, or change of model.`;
}
export function queueArgs(thread, prompt) {
  return ['queue', '--thread', threadId(thread), '--message', prompt];
}
export async function executable(path) {
  if (!isAbsolute(path ?? '') || !(await stat(path)).isFile()) throw new Error('codex must name an existing absolute executable path.');
  return path;
}
const failureHints = new Set(['permission', 'authentication', 'thread-missing', 'connection', 'unknown']);
const signals = new Set(['SIGHUP', 'SIGINT', 'SIGQUIT', 'SIGILL', 'SIGTRAP', 'SIGABRT', 'SIGBUS', 'SIGFPE',
  'SIGKILL', 'SIGUSR1', 'SIGSEGV', 'SIGUSR2', 'SIGPIPE', 'SIGALRM', 'SIGTERM', 'SIGCHLD', 'SIGCONT',
  'SIGSTOP', 'SIGTSTP', 'SIGTTIN', 'SIGTTOU', 'SIGBREAK', 'SIGWINCH']);
const countOrNull = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
export function safeCliDiagnostics(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return { elapsedMs: countOrNull(value.elapsedMs), signal: signals.has(value.signal) ? value.signal : null,
    killed: typeof value.killed === 'boolean' ? value.killed : null,
    stdoutBytes: countOrNull(value.stdoutBytes), stderrBytes: countOrNull(value.stderrBytes),
    failureHint: value.failureHint === null ? null : (failureHints.has(value.failureHint) ? value.failureHint : 'unknown') };
}
export function validCliDiagnostics(value) {
  const safe = safeCliDiagnostics(value);
  return safe !== null && Object.keys(value).length === Object.keys(safe).length &&
    Object.entries(safe).every(([key, field]) => value[key] === field);
}
function failureHint(stderr) {
  // Warnings can accompany an unrelated failure; never classify them as its cause.
  const errors = stderr.split(/\r?\n/).filter(line => !/\bwarn(?:ing)?\b/i.test(line)).join('\n');
  const matches = [
    ['permission', /\b(?:permission denied|access (?:is )?denied|EACCES|EPERM|os error (?:5|13))\b/i],
    ['authentication', /\b(?:not logged in|authentication (?:failed|required)|unauthorized|invalid (?:api key|authentication token)|token (?:has )?expired)\b/i],
    ['thread-missing', /\b(?:thread(?:\s+['"]?[0-9a-f-]{36}['"]?)?\s+(?:was\s+)?not found|no such thread|unknown thread)\b/i],
    ['connection', /\b(?:connection (?:refused|reset|closed)|failed to connect|could not connect|network (?:is )?unreachable|ECONNREFUSED|ECONNRESET|ETIMEDOUT)\b/i],
  ].filter(([, pattern]) => pattern.test(errors)).map(([hint]) => hint);
  return matches.length === 1 ? matches[0] : 'unknown';
}
export function runCodex(path, args) {
  const started = performance.now();
  return new Promise(resolve => {
    execFile(path, args, { shell: false, windowsHide: true, timeout: 10_000, maxBuffer: 1_048_576, encoding: 'utf8' }, (error, stdout, stderr) => {
      const exitCode = error ? (Number.isInteger(error.code) ? error.code : null) : 0;
      resolve({ exitCode,
        errorCode: error ? (error.killed ? 'TIMEOUT' : (typeof error.code === 'string' ? error.code : 'CLI_ERROR')) : null,
        diagnostics: safeCliDiagnostics({ elapsedMs: Math.round(performance.now() - started),
          signal: error?.signal, killed: error?.killed === true,
          stdoutBytes: Buffer.byteLength(stdout ?? '', 'utf8'), stderrBytes: Buffer.byteLength(stderr ?? '', 'utf8'),
          failureHint: exitCode === 0 ? null : failureHint(stderr ?? '') }),
        stdout, stderr });
    });
  });
}
export async function doctor(path) {
  await executable(path);
  const version = await runCodex(path, ['--version']);
  const help = await runCodex(path, ['queue', '--help']);
  const status = await runCodex(path, ['login', 'status']);
  return { version: version.stdout.match(/codex-cli\s+[\w.+-]+/)?.[0] ?? 'unavailable',
    queueSupported: help.exitCode === 0 && help.stdout.includes('--thread') && help.stdout.includes('--message'),
    authentication: status.exitCode === 0 && /logged in/i.test(status.stdout + status.stderr) ? 'logged-in' : 'unavailable',
    commands: [version, help, status].map(result => ({ exitCode: result.exitCode, errorCode: result.errorCode })),
    connectionVerified: false };
}
