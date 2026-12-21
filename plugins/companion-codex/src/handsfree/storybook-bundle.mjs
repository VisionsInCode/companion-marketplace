import { readFile } from 'node:fs/promises';
import { storyFrames } from './storybook.mjs';
import { SPAR_ARENA_ANIMALS } from './spar-arena.mjs';

export const STORYBOOK_SHEETS = Object.freeze(['poses', 'actions', 'arena-fighter', 'arena-stadium']);
export const STORYBOOK_ARTWORK_IDS = Object.freeze([...Object.keys(storyFrames), 'stadium']);

function artworkFile(id, sheet) {
  if (sheet === 'arena-stadium' && id === 'stadium') return './assets/arena/stadium-bg.webp';
  if (sheet === 'arena-fighter' && SPAR_ARENA_ANIMALS.includes(id)) return './assets/arena/' + id + '.webp';
  if (typeof id === 'string' && Object.hasOwn(storyFrames, id) && (sheet === 'poses' || sheet === 'actions')) {
    return './assets/storybook/' + id + (sheet === 'actions' ? '-actions' : '') + '.webp';
  }
  return null;
}

export function validStorybookSelection(id, sheet) {
  return artworkFile(id, sheet) !== null;
}

// Each valid id and sheet pair identifies a fixed packaged WebP.
export async function storybookSheet(id, sheet) {
  const path = artworkFile(id, sheet);
  if (!path) throw new Error('Invalid artwork selection.');
  const file = new URL(path, import.meta.url);
  const data = await readFile(file);
  if (data.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Expected WebP artwork');
  return data.toString('base64');
}

export async function storybookBundle({ inline = false } = {}) {
  const script=async name=>(await readFile(new URL(name,import.meta.url),'utf8')).replace(/^export /gm,'');
  const code=(await script('story-kiki.js')).replace('(() => {','const storyKiki = (() => {')
    .replace('globalThis.Kiki=','return ')+ '\n'+await script('storybook.mjs');
  if (/<\/script/i.test(code)) throw new Error('Unexpected storybook script terminator.');
  if (!inline) return { code };
  const images=await Promise.all(Object.keys(storyFrames).map(async id=>{
    const encoded=await Promise.all(['poses','actions'].map(async sheet=>{
      const blob=await storybookSheet(id, sheet);
      return 'data:image/webp;base64,'+blob;
    }));
    return '<template id="art-'+id+'">'+encoded.join(' ')+'</template>';
  }));
  return {code,templates:images.join('\n')};
}
