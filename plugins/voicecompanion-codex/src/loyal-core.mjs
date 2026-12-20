import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { renameSync } from 'node:fs';
import { lstat, mkdir, open, readFile, readdir, stat, unlink } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertLocalDestination } from './companion-core.mjs';
import { KOKORO_ORIGINAL_DOWNLOADS } from './kokoro-catalog.mjs';
import { sha256, under, validateWav, writeJson, writeNew } from './voice-core.mjs';

// Speaker filtering is a convenience, not authentication. These are the original Loyal to me settings.
export const MODEL_NAME = 'nemo_en_titanet_small';
export const DEFAULT_THRESHOLD = 0.45;
export const MIN_THRESHOLD = 0.2;
export const MAX_THRESHOLD = 0.9;
export const MAX_SAMPLES = 5;
export const ENROL_MIN_VOICED_SEC = 8;
export const ENROL_MIN_CONSISTENCY = 0.5;
export const LOYAL_DOWNLOADS = Object.freeze([
  ...KOKORO_ORIGINAL_DOWNLOADS.slice(0, 2),
  Object.freeze({ id: 'titanet-small', file: 'nemo_en_titanet_small.onnx',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/nemo_en_titanet_small.onnx',
    size: 40257283, sha256: 'ad4a1802485d8b34c722d2a9d04249662f2ece5d28a7a039063ca22f515a789e',
    licence: 'Apache-2.0 (NVIDIA NeMo licence)', licenceUrl: 'https://catalog.ngc.nvidia.com/orgs/nvidia/teams/nemo/models/titanet_small',
    target: 'models/nemo_en_titanet_small.onnx' }),
]);
const RELEASE = 'nemo_en_titanet_small/sherpa-onnx-2.0.1';
const round = (value, places = 3) => Math.round(value * 10 ** places) / 10 ** places;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const abort = signal => { if (signal?.aborted) throw Object.assign(new Error('Voice check cancelled.'), { name: 'AbortError' }); };
const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
function unit(vector) {
  if (!Array.isArray(vector) && !ArrayBuffer.isView(vector)) return null;
  if (!vector.length || vector.length > 4096 || !Array.from(vector).every(Number.isFinite)) return null;
  const length = Math.sqrt(dot(vector, vector));
  return length > 0 ? Array.from(vector, value => value / length) : null;
}
function centroid(samples) {
  const result = Array(samples[0].vector.length).fill(0);
  for (const sample of samples) unit(sample.vector).forEach((value, index) => { result[index] += value; });
  return unit(result);
}
function validProfile(value) {
  if (!object(value) || value.schemaVersion !== 1 || typeof value.model !== 'string' ||
      Object.keys(value).some(key => !['schemaVersion', 'model', 'threshold', 'samples'].includes(key)) ||
      !Number.isFinite(value.threshold) || value.threshold < MIN_THRESHOLD || value.threshold > MAX_THRESHOLD ||
      !Array.isArray(value.samples) || !value.samples.length || value.samples.length > MAX_SAMPLES) return null;
  const dim = value.samples[0]?.vector?.length;
  if (value.samples.some(sample => !object(sample) || !Array.isArray(sample.vector) || sample.vector.length !== dim || !unit(sample.vector) ||
      Object.keys(sample).some(key => !['vector', 'voicedSec', 'consistency', 'at'].includes(key)) ||
      !Number.isFinite(sample.voicedSec) || sample.voicedSec < ENROL_MIN_VOICED_SEC || sample.voicedSec > 120 ||
      !Number.isFinite(sample.consistency) || sample.consistency < ENROL_MIN_CONSISTENCY || sample.consistency > 1 ||
      typeof sample.at !== 'string' || !Number.isFinite(Date.parse(sample.at)))) return null;
  return centroid(value.samples) ? value : null;
}

export async function loyalRuntimeFiles(root) {
  const files = [];
  const walk = async folder => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile()) files.push(path);
      else throw new Error('Loyal dependencies must contain regular files and directories only.');
    }
  };
  await walk(join(root, 'node_modules')); await walk(join(root, 'models'));
  return files.sort();
}

export async function verifyLoyalManifest(file, localRoot) {
  const root = join(localRoot, 'loyal-deps');
  if (resolve(file) !== resolve(root, 'manifest.json')) throw new Error('Loyal requires the pinned project .local/loyal-deps manifest.');
  await assertLocalDestination(file, localRoot);
  const manifest = JSON.parse(await readFile(file, 'utf8'));
  if (manifest.schemaVersion !== 1 || manifest.release !== RELEASE || resolve(manifest.root ?? '') !== resolve(root) ||
      !Array.isArray(manifest.downloads) || manifest.downloads.length !== LOYAL_DOWNLOADS.length ||
      !Array.isArray(manifest.runtimeFiles) || !manifest.runtimeFiles.length) throw new Error('Invalid pinned Loyal manifest.');
  for (const pin of LOYAL_DOWNLOADS) {
    const artifact = manifest.downloads.find(value => value.id === pin.id);
    if (!artifact || artifact.sha256 !== pin.sha256 || artifact.size !== pin.size || artifact.url !== pin.url ||
        resolve(artifact.path ?? '') !== resolve(root, 'downloads', pin.file)) throw new Error('Loyal download pins differ from the original catalog.');
    await assertLocalDestination(artifact.path, localRoot);
    if (!(await lstat(artifact.path)).isFile() || (await stat(artifact.path)).size !== pin.size || await sha256(artifact.path) !== pin.sha256) {
      throw new Error('Loyal download size or SHA-256 mismatch.');
    }
  }
  const inventory = new Map();
  for (const artifact of manifest.runtimeFiles) {
    if (!artifact || !under(root, artifact.path) || !/^[a-f0-9]{64}$/.test(artifact.sha256 ?? '') || inventory.has(resolve(artifact.path))) {
      throw new Error('Invalid Loyal runtime inventory.');
    }
    await assertLocalDestination(artifact.path, root);
    if (!(await lstat(artifact.path)).isFile() || await sha256(artifact.path) !== artifact.sha256) throw new Error('Loyal runtime SHA-256 mismatch.');
    inventory.set(resolve(artifact.path), artifact);
  }
  const actual = await loyalRuntimeFiles(root);
  if (actual.length !== inventory.size || actual.some(path => !inventory.has(resolve(path)))) throw new Error('Loyal runtime dependency closure changed.');
  for (const required of ['node_modules/sherpa-onnx-node/addon.js', 'node_modules/sherpa-onnx-node/package.json',
    'node_modules/sherpa-onnx-win-x64/sherpa-onnx.node', 'node_modules/sherpa-onnx-win-x64/onnxruntime.dll', 'models/nemo_en_titanet_small.onnx']) {
    if (!inventory.has(resolve(root, required))) throw new Error('Loyal runtime dependency is missing.');
  }
  const model = join(root, LOYAL_DOWNLOADS[2].target);
  if ((await stat(model)).size !== LOYAL_DOWNLOADS[2].size || await sha256(model) !== LOYAL_DOWNLOADS[2].sha256) throw new Error('TitaNet-S model pin mismatch.');
  return manifest;
}

// No raw subprocess streams escape this boundary: stdout contains private embedding numbers.
export function runLoyalWorker(args, { signal, timeoutMs = 120000, exec = execFile } = {}) {
  abort(signal);
  return new Promise((resolvePromise, reject) => {
    let cancelled = false, timedOut = false;
    const worker = fileURLToPath(new URL('./loyal-worker.cjs', import.meta.url));
    const stop = () => { cancelled = true; child.kill(); };
    const child = exec(process.execPath, [worker, ...args], { shell: false, windowsHide: true, encoding: 'utf8', maxBuffer: 262144 }, (error, stdout, stderr) => {
      clearTimeout(timer); signal?.removeEventListener('abort', stop);
      if (cancelled || signal?.aborted) return reject(Object.assign(new Error('Voice check cancelled.'), { name: 'AbortError' }));
      if (timedOut) return reject(new Error('The local voice check timed out. No retry occurred.'));
      if (error || Buffer.byteLength(stderr ?? '') > 0) return reject(new Error('The local voice check worker failed. No retry occurred.'));
      try {
        const result = JSON.parse(stdout);
        if (result?.ok !== true || result.model !== MODEL_NAME) throw new Error();
        resolvePromise(result);
      } catch { reject(new Error('The local voice check returned invalid metadata.')); }
    });
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    signal?.addEventListener('abort', stop, { once: true });
    if (signal?.aborted) stop();
  });
}

export async function embedLoyal(wav, parts, { projectRoot, manifestPath, signal } = {}) {
  validateWav(wav); abort(signal);
  const local = join(projectRoot, '.local');
  await verifyLoyalManifest(manifestPath, local); abort(signal);
  const temporary = join(local, 'loyal', 'temporary');
  await assertLocalDestination(temporary, local); await mkdir(temporary, { recursive: true });
  const file = join(temporary, `${randomUUID()}.wav`);
  try {
    await writeNew(file, wav); abort(signal);
    return await runLoyalWorker(['--manifest', manifestPath, '--local-root', local, '--wav', file, '--parts', String(parts)], { signal });
  } finally { await unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
}

const chains = new Map();
function serial(file, action) {
  const before = chains.get(file) ?? Promise.resolve();
  const run = before.then(action), tail = run.catch(() => {});
  chains.set(file, tail);
  tail.finally(() => { if (chains.get(file) === tail) chains.delete(file); });
  return run;
}

export async function hasEnrolledLoyalVoice(projectRoot) {
  const local = join(projectRoot, '.local'), file = join(local, 'loyal', 'owner.json');
  try {
    await assertLocalDestination(file, local);
    const info = await lstat(file);
    if (!info.isFile() || info.nlink !== 1 || info.size > 524288) return false;
    const profile = validProfile(JSON.parse(await readFile(file, 'utf8')));
    return Boolean(profile && profile.model === MODEL_NAME);
  } catch { return false; }
}

export async function createLoyal({ projectRoot, manifestPath } = {}, dependencies = {}) {
  if (typeof projectRoot !== 'string' || !isAbsolute(projectRoot)) throw new Error('Loyal requires an absolute project root.');
  projectRoot = resolve(projectRoot);
  const local = join(projectRoot, '.local'), directory = join(local, 'loyal'), file = join(directory, 'owner.json');
  manifestPath ??= join(local, 'loyal-deps', 'manifest.json');
  if (resolve(manifestPath) !== resolve(local, 'loyal-deps', 'manifest.json')) throw new Error('Loyal requires the pinned local manifest.');
  await assertLocalDestination(file, local);
  let available = false, backendError = '', enabled = false;
  if (dependencies.embed) available = true;
  else {
    try { await verifyLoyalManifest(manifestPath, local); available = true; }
    catch { backendError = 'Local speaker recognition is not installed or could not be verified.'; }
  }
  const embed = dependencies.embed ?? ((wav, parts, options) => embedLoyal(wav, parts, { projectRoot, manifestPath, ...options }));
  async function load() {
    try {
      await assertLocalDestination(file, local);
      if (!(await lstat(file)).isFile() || (await stat(file)).size > 524288) throw new Error();
      const bytes = await readFile(file), profile = validProfile(JSON.parse(bytes.toString('utf8')));
      if (!profile) throw new Error();
      return { profile, revision: hash(bytes), error: '' };
    } catch (error) {
      enabled = false;
      return { profile: null, revision: null, error: error.code === 'ENOENT' ? '' : 'The saved voice profile is invalid. Forget it and teach your voice again.' };
    }
  }
  function summary({ profile, error }) {
    const stale = !!profile && profile.model !== MODEL_NAME;
    if (stale || !profile || !available) enabled = false;
    return { available, enabled, enrolled: !!profile, samples: profile?.samples.length ?? 0, maxSamples: MAX_SAMPLES,
      threshold: profile?.threshold ?? DEFAULT_THRESHOLD, defaultThreshold: DEFAULT_THRESHOLD, minThreshold: MIN_THRESHOLD, maxThreshold: MAX_THRESHOLD,
      voicedSec: round(profile?.samples.reduce((sum, sample) => sum + sample.voicedSec, 0) ?? 0, 1), model: MODEL_NAME, stale,
      enrolMinSec: ENROL_MIN_VOICED_SEC, ...(error || backendError ? { error: error || backendError } : {}) };
  }
  const status = async () => summary(await load());
  async function locked(action, signal) {
    abort(signal); await assertLocalDestination(file, local); await mkdir(directory, { recursive: true });
    const lock = join(directory, 'owner.lock'); let handle;
    try { handle = await open(lock, 'wx', 0o600); }
    catch (error) { if (error.code === 'EEXIST') throw new Error('Another voice-profile change is active or uncertain. No retry occurred.'); throw error; }
    try { abort(signal); return await action(await load()); }
    finally { await handle.close(); await unlink(lock); }
  }
  async function save(profile, signal) {
    const temporary = join(directory, `owner.${randomUUID()}.tmp`);
    // Commit synchronously after the last abort check: an abort callback cannot interleave
    // with an already queued asynchronous rename and publish a cancelled enrollment later.
    try { await writeJson(temporary, profile); abort(signal); renameSync(temporary, file); }
    finally { await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
  }
  async function setEnabled(value) {
    if (typeof value !== 'boolean') throw new Error('Loyal enabled must be a boolean.');
    return serial(file, async () => {
      const state = await load();
      if (value && (!available || !state.profile || state.profile.model !== MODEL_NAME)) { enabled = false; throw new Error('Teach a valid local voice profile before enabling Loyal to me.'); }
      enabled = value; return summary(state);
    });
  }
  function setThreshold(value) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < MIN_THRESHOLD || value > MAX_THRESHOLD) {
      return Promise.reject(new Error(`Threshold must be between ${MIN_THRESHOLD} and ${MAX_THRESHOLD}.`));
    }
    return serial(file, () => locked(async state => {
      if (!state.profile || state.profile.model !== MODEL_NAME) throw new Error('Teach a valid voice profile first.');
      await save({ ...state.profile, threshold: round(value, 2) }); return status();
    }));
  }
  function enrol(wav, { add = false, signal } = {}) {
    return serial(file, async () => {
      abort(signal); validateWav(wav);
      if (!available) throw new Error(backendError);
      if (typeof add !== 'boolean') throw new Error('Add sample must be a boolean.');
      const before = await load();
      if (add && (!before.profile || before.profile.model !== MODEL_NAME)) throw new Error('Teach a valid voice profile before adding a sample.');
      if (add && before.profile.samples.length >= MAX_SAMPLES) throw new Error(`There are already ${MAX_SAMPLES} voice samples. Forget them to start again.`);
      const result = await embed(wav, 3, { signal }); abort(signal);
      const voicedSec = result?.voicedSec, vector = unit(result?.vector);
      if (result?.tooShort || !vector || !Number.isFinite(voicedSec) || voicedSec < ENROL_MIN_VOICED_SEC || voicedSec > (wav.length - 44) / 32000) {
        throw new Error(`Read for at least ${ENROL_MIN_VOICED_SEC} seconds of clear speech to teach your voice.`);
      }
      const parts = Array.isArray(result.parts) ? result.parts.map(unit) : [];
      if (parts.length !== 3 || parts.some(part => !part || part.length !== vector.length)) throw new Error('The recording could not prove one consistent voice.');
      const consistency = Math.min(...parts.map(part => dot(part, vector)));
      if (consistency < ENROL_MIN_CONSISTENCY) throw new Error('The recording sounds like more than one voice or too much noise. Try somewhere quieter.');
      return locked(async current => {
        if (current.revision !== before.revision) throw new Error('The voice profile changed while listening. This sample was not saved.');
        let score;
        if (add) {
          if (!current.profile || current.profile.samples.length >= MAX_SAMPLES || vector.length !== current.profile.samples[0].vector.length) throw new Error('The saved voice profile changed. This sample was not added.');
          score = dot(vector, centroid(current.profile.samples));
          if (score < current.profile.threshold) throw new Error('This sample does not match the voice already taught. It was not added.');
        }
        const sample = { vector: vector.map(value => round(value, 6)), voicedSec: round(voicedSec, 2), consistency: round(Math.min(1, consistency)), at: new Date().toISOString() };
        await save({ schemaVersion: 1, model: MODEL_NAME, threshold: current.profile?.threshold ?? DEFAULT_THRESHOLD,
          samples: add ? [...current.profile.samples, sample] : [sample] }, signal);
        return { ...await status(), added: add, consistency: sample.consistency, ...(score === undefined ? {} : { score: round(score) }) };
      }, signal);
    });
  }
  async function check(wav, { signal } = {}) {
    abort(signal); validateWav(wav);
    const before = await load();
    const unsure = (reason, extra = {}) => ({ verdict: 'unsure', reason, threshold: before.profile?.threshold ?? DEFAULT_THRESHOLD, ...extra });
    if (!available) return unsure('unavailable');
    if (!before.profile) return unsure(before.error ? 'invalid-profile' : 'not-enrolled');
    if (before.profile.model !== MODEL_NAME) { enabled = false; return unsure('stale-profile'); }
    try {
      const result = await embed(wav, 1, { signal }); abort(signal);
      const vector = unit(result?.vector), voicedSec = result?.voicedSec;
      if (!Number.isFinite(voicedSec) || voicedSec < 0 || voicedSec > (wav.length - 44) / 32000) throw new Error('Invalid voice-check duration.');
      if (result.tooShort || voicedSec < 0.5) return unsure('too-short', { voicedSec: round(voicedSec, 1) });
      if (!vector || vector.length !== before.profile.samples[0].vector.length) throw new Error('Invalid speaker embedding.');
      const after = await load(); abort(signal);
      if (after.revision !== before.revision) { enabled = false; return unsure('profile-changed'); }
      const score = dot(vector, centroid(before.profile.samples));
      return { verdict: score >= before.profile.threshold ? 'owner' : 'other', score: round(score), voicedSec: round(voicedSec, 1),
        threshold: before.profile.threshold, ...(Number.isFinite(result.ms) ? { ms: result.ms } : {}) };
    } catch (error) { enabled = false; throw error; }
  }
  function forget() {
    enabled = false;
    return serial(file, () => locked(async () => { await unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; }); return status(); }));
  }
  return { status, setEnabled, setThreshold, enrol, check, forget };
}
