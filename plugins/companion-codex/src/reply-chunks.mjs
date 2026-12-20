import { createHash } from 'node:crypto';
import { exactUtf8 } from './voice-core.mjs';

export const MAX_REPLY_CHUNKS = 256;
export function planReplyChunks(text) {
  if (typeof text !== 'string' || !text.length || !exactUtf8(text)) throw new Error('Reply chunks require exact UTF-8 text.');
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    const limit = chunks.length === 0 ? 320 : 1200;
    let end = start, count = 0, sentence = 0, space = 0;
    while (end < text.length && count < limit) {
      const point = text.codePointAt(end), character = String.fromCodePoint(point);
      end += character.length; count++;
      if (count >= limit / 2) {
        if (/[.!?。！？\r\n]/u.test(character)) sentence = end;
        if (/\s/u.test(character)) space = end;
      }
    }
    if (end < text.length) end = sentence || space || end;
    const slice = text.slice(start, end);
    chunks.push({ index: chunks.length, start, end, text: slice,
      textSha256: createHash('sha256').update(slice).digest('hex') });
    if (chunks.length > MAX_REPLY_CHUNKS) throw new Error('The exact reply exceeds the bounded speech chunk count. Nothing was truncated.');
    start = end;
  }
  if (chunks.map(chunk => chunk.text).join('') !== text || chunks.some(chunk => !exactUtf8(chunk.text))) throw new Error('Reply partition changed the exact canonical text.');
  return chunks.map(chunk => ({ ...chunk, count: chunks.length, final: chunk.index === chunks.length - 1 }));
}
