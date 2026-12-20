// Explicit installed dependencies only. Importing this module never loads native code.
import { createHash } from 'node:crypto';
import { lstat, readFile, realpath, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

export const SPEECH_SDK_VERSION = '1.2.3';
export const SPEECH_MODEL_ID = 'nemotron-3.5-asr-streaming-0.6b-generic-cpu:3';
export const SPEECH_RUNTIME_HASH = 'ea98eddb22f5';
const CORE = 'Microsoft.AI.Foundry.Local.Core.dll';
const DLLS = [CORE, 'onnxruntime.dll', 'onnxruntime-genai.dll'];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export function validateSpeechConfig(value) {
  const keys = ['sdkPath', 'libraryPath', 'modelCacheDir', 'modelId'];
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key)) ||
      keys.slice(0, 3).some(key => typeof value[key] !== 'string' || !isAbsolute(value[key]) || value[key].includes('\0')) ||
      basename(value.sdkPath).toLowerCase() !== 'index.js' || basename(dirname(value.sdkPath)).toLowerCase() !== 'dist' ||
      basename(value.libraryPath).toLowerCase() !== CORE.toLowerCase() || value.modelId !== SPEECH_MODEL_ID) {
    throw new Error('Streaming speech requires explicit absolute SDK, runtime and cache paths, and the pinned cached Nemotron model ID.');
  }
  return Object.freeze({ sdkPath: value.sdkPath, libraryPath: value.libraryPath, modelCacheDir: value.modelCacheDir, modelId: value.modelId });
}

export async function verifySpeechDependencies(value) {
  const config = validateSpeechConfig(value), root = dirname(dirname(config.sdkPath));
  const packageBytes = await readFile(join(root, 'package.json'));
  const pkg = JSON.parse(packageBytes.toString('utf8'));
  const depsBytes = await readFile(join(root, 'deps_versions.json'));
  const deps = JSON.parse(depsBytes.toString('utf8'));
  const artifacts = [
    { name: 'Microsoft.AI.Foundry.Local.Core', version: deps['foundry-local-core']?.nuget },
    { name: 'Microsoft.ML.OnnxRuntime.Foundry', version: deps.onnxruntime?.version },
    { name: 'Microsoft.ML.OnnxRuntimeGenAI.Foundry', version: deps['onnxruntime-genai']?.version },
  ];
  if (pkg.name !== 'foundry-local-sdk' || pkg.version !== SPEECH_SDK_VERSION ||
      digest(JSON.stringify({ schema: 1, artifacts })).slice(0, 12) !== SPEECH_RUNTIME_HASH) {
    throw new Error('Installed streaming speech SDK/runtime pins differ from Foundry Local SDK 1.2.3. No fallback or download is permitted.');
  }
  const runtimeFiles = [];
  for (const file of [config.sdkPath, ...DLLS.map(name => join(dirname(config.libraryPath), name))]) {
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size <= 0) throw new Error('A configured streaming speech dependency is missing or invalid.');
    runtimeFiles.push({ path: file, bytes: info.size, modifiedMs: info.mtimeMs });
  }
  if (!(await stat(config.modelCacheDir)).isDirectory()) throw new Error('The configured streaming speech model cache is missing.');
  return { ...config, dependencyEvidence: { sdkVersion: SPEECH_SDK_VERSION, runtimeHash: SPEECH_RUNTIME_HASH,
    sdkPackageSha256: digest(packageBytes), sdkEntrySha256: digest(await readFile(config.sdkPath)),
    dependencyManifestSha256: digest(depsBytes), runtimeFiles } };
}

export async function verifyCachedModelPath(config, path) {
  if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('Cached speech model did not return an absolute local path.');
  const cache = await realpath(config.modelCacheDir), actual = await realpath(path), part = relative(cache, actual);
  if (!part || part === '..' || part.startsWith(`..${sep}`) || isAbsolute(part) || resolve(cache) === resolve(actual)) {
    throw new Error('The pinned speech model is outside the configured local cache.');
  }
  const info = await stat(actual);
  if (!info.isDirectory() && (!info.isFile() || info.size <= 0)) throw new Error('Cached speech model files are missing.');
  return actual;
}
