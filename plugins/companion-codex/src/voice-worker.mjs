import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { open, readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyWhisperManifest, exactText, exactUtf8, MAX_TEXT_BYTES, sha256, writeNew, writeJson } from './voice-core.mjs';
import { assertLocalDestination } from './companion-core.mjs';

export async function runWorker(executable, args, options = {}) {
  const { stderrFile, ...workerOptions } = options;
  // Optional evidence stays local and is reserved exclusively before execution.
  // This private option is never forwarded to child_process.execFile.
  if (stderrFile !== undefined) await assertLocalDestination(stderrFile);
  const stderrEvidence = stderrFile === undefined ? null : await open(stderrFile, 'wx', 0o600);
  try { return await new Promise((resolve, reject) => {
    execFile(executable, args, { shell: false, windowsHide: true, timeout: 180000, maxBuffer: 1048576,
      encoding: 'utf8', ...workerOptions }, async (error, stdout, stderr) => {
      // Never return raw subprocess streams to the browser or terminal.
      const result = { exitCode: error ? (Number.isInteger(error.code) ? error.code : null) : 0,
        errorCode: error ? (error.killed ? 'TIMEOUT' : (typeof error.code === 'string' ? error.code : 'PROCESS_ERROR')) : null,
        stdoutBytes: Buffer.byteLength(stdout ?? ''), stderrBytes: Buffer.byteLength(stderr ?? '') };
      if (stderrEvidence) {
        try {
          const bytes = Buffer.isBuffer(stderr) ? stderr : Buffer.from(stderr ?? '', 'utf8');
          await stderrEvidence.writeFile(bytes.subarray(0, 1048576)); await stderrEvidence.sync();
        } catch {
          const failure = new Error('Local worker diagnostics could not be retained.');
          failure.diagnostics = { ...result, errorCode: 'EVIDENCE_ERROR' }; reject(failure); return;
        }
      }
      if (error) { const failure = new Error(`Local worker failed (${result.errorCode}; exit ${result.exitCode}).`); failure.diagnostics = result; reject(failure); }
      else resolve({ ...result, stdout });
    });
  }); } finally { await stderrEvidence?.close(); }
}
export function whisperLanguage(language = 'auto') {
  if (!Object.hasOwn({ auto: 'auto', 'en-US': 'en', 'da-DK': 'da' }, language)) throw new Error('Choose auto, en-US, or da-DK for transcription.');
  return { auto: 'auto', 'en-US': 'en', 'da-DK': 'da' }[language];
}
export async function transcribe(manifestPath, localRoot, wav, outputPrefix, run = runWorker, language = 'auto') {
  const selectedLanguage = whisperLanguage(language);
  const manifest = await verifyWhisperManifest(manifestPath, localRoot);
  const args = ['--model', manifest.model.path, '--file', wav, '--output-txt', '--output-file', outputPrefix,
    '--language', selectedLanguage, '--no-gpu', '--no-prints'];
  let result;
  try { result = await run(manifest.executable.path, args, { cwd: dirname(manifest.executable.path) }); }
  catch (error) { await writeJson(`${outputPrefix}.worker.json`, { ok: false, diagnostics: error.diagnostics ?? null }); throw error; }
  await writeJson(`${outputPrefix}.worker.json`, { ok: true, executableSha256: manifest.executable.sha256,
    modelSha256: manifest.model.sha256, release: manifest.release, language, whisperLanguage: selectedLanguage,
    diagnostics: { ...result, stdout: undefined } });
  const file = `${outputPrefix}.txt`;
  if ((await stat(file)).size > MAX_TEXT_BYTES) throw new Error('Transcription exceeds the 256 KiB input limit; raw evidence is retained.');
  return { file, text: exactText(await readFile(file)) };
}
const speechScript = fileURLToPath(new URL('./voice/speech.ps1', import.meta.url));
function powershell() {
  if (process.platform !== 'win32' || !process.env.SystemRoot) throw new Error('System.Speech requires Windows PowerShell and an enabled installed SAPI voice.');
  return join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}
export async function listVoices(run = runWorker) {
  try {
    const result = await run(powershell(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', speechScript, '-Action', 'List']);
    const parsed = JSON.parse(result.stdout.replace(/^\uFEFF/, ''));
    if (!Array.isArray(parsed.voices) || !parsed.voices.length) return { available: false, voices: [], error: 'No enabled System.Speech voices are installed.' };
    if (parsed.voices.length > 128 || new Set(parsed.voices).size !== parsed.voices.length || parsed.voices.some(name =>
      typeof name !== 'string' || !name.length || name.length > 256 || /[\0\r\n]/.test(name))) throw new Error('Invalid enabled voice inventory.');
    return { available: true, voices: parsed.voices };
  } catch { return { available: false, voices: [], error: 'Windows System.Speech voice enumeration failed. No spoken output is available.' }; }
}
export async function synthesize(text, prefix, voice = null, run = runWorker, { signal, localRoot } = {}) {
  if (!exactUtf8(text)) throw new Error('Speech input cannot be represented exactly as UTF-8; synthesis is blocked.');
  if (!text.length || text.includes('\0')) throw new Error('Speech requires nonempty exact text without NUL.');
  if (voice !== null && (typeof voice !== 'string' || !voice.length || voice.length > 256 || /[\0\r\n]/.test(voice))) throw new Error('Invalid Windows voice name.');
  if (localRoot) await assertLocalDestination(prefix, localRoot);
  const input = `${prefix}.txt`, output = `${prefix}.wav`;
  // The original string goes to a file, never into a shell command or SSML.
  await writeNew(input, text);
  try {
    signal?.throwIfAborted();
    const result = await run(powershell(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', speechScript,
      '-Action', 'Speak', '-TextFile', input, '-WaveFile', output, ...(voice ? ['-Voice', voice] : [])], { signal });
    signal?.throwIfAborted();
    if ((await stat(output)).size <= 44) throw new Error('System.Speech produced no WAV audio.');
    await writeJson(`${prefix}.worker.json`, { ok: true, engine: 'windows', voice, textBytes: Buffer.byteLength(text),
      textSha256: createHash('sha256').update(text, 'utf8').digest('hex'), audioSha256: await sha256(output), diagnostics: { ...result, stdout: undefined } });
    return output;
  } catch (error) { await writeJson(`${prefix}.worker.json`, { ok: false, diagnostics: error.diagnostics ?? null }); throw error; }
}
