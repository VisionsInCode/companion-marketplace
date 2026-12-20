import { readFile } from 'node:fs/promises';
import { storyFrames } from './storybook.mjs';

// Accept only the fixed cast and its two sheets. No caller-supplied paths.
export async function storybookSheet(id, sheet) {
  if (typeof id !== 'string' || !Object.hasOwn(storyFrames, id) || !['poses','actions'].includes(sheet)) {
    throw new Error('Invalid artwork selection.');
  }
  const file = new URL('./assets/storybook/'+id+(sheet === 'actions' ? '-actions' : '')+'.webp', import.meta.url);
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
