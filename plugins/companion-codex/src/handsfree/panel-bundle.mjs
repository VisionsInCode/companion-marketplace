import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { storybookBundle } from './storybook-bundle.mjs';
import { COMPANION_VERSION } from '../companion-version.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function trusted(path, expected, { normalizeLineEndings = false } = {}) {
  const bytes = await readFile(new URL(`./assets/${path}`, import.meta.url));
  const source = bytes.toString('utf8');
  const normalized = normalizeLineEndings ? source.replace(/\r\n?/g, '\n') : source;
  if (hash(normalizeLineEndings ? normalized : bytes) !== expected) throw new Error('Avatar source integrity check failed.');
  return normalized;
}
function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw new Error('Unexpected avatar source format.');
  return source.replace(before, () => after);
}

export async function renderHandsfreePanel() {
  const animalHashes = {
    cat: '41d8ca3f81d994b4b5364ea3cd537d990181306690e33a4dd6d5317ac22c1f7c',
    dog: '749252a41f24f8b76f6c49f46fcd51e5de6004c266909e7ae4ef9edd76b2b3bc',
    owl: 'cc5122cfd11d352e8edd0c3b4a52fd41ff3a2548e57602cc27e449fff0372925',
    rabbit: '170bfc3f73743a7129575a0384f448424d81686b3a13bd0438b3f797ec0613ed',
    lion: '85531a35d3b2e1f3e6a9c7d63f12aa4d3fd5e340da677b55930d2ff0fa1855e5',
    bear: '8d0b6567aa6f9c82fc0627caf451c70b2bfe2a967dd6688184a10b869c8aa1c5',
    tiger: '14a1f53c3695638fbd843c06151862a0dbd8239d520a2b874bbb3a20bda67222',
    panda: 'f3b94a66e8807118af66afd90ad7c7d908671fd09db0770b1a30b2146f497731',
    octopus: '711a16f475bf32cb5197317f3fc5edfe3ae60a877fb3e8e6f1224fe2ceba018c',
    mouse: '8b8f6837964757c861f309865db80ef2b7d996e9235b99d6be8fd93e151955b7',
    penguin: '5894afa06b5b1c34029cb7208b16dfa0facf9ad708d344ced22c248c42474641',
  };
  const [template, rawCartoon, rawAwards, rawAnimals, rawLips, rawGestures, rawPresentation, rawProps, rawIllustration, rawMotion,
    rawMossArt, rawMossMotion, rawDogArt, rawTulaArt, rawBrambleArt, rawPipArt, rawEmberArt, rawPebbleArt, rawLionArt, rawPenguinArt, rawPandaArt, rawWardrobeStyle, rawPlayModule, rawSparArena] = await Promise.all([
    readFile(new URL('./panel.html', import.meta.url), 'utf8'),
    trusted('cartoon/cartoon.mjs', '1fc5547bb4e1ba940b5519a2e8f49a1ef05198896b22941d1e486582ac5984af'),
    trusted('cartoon/awards.mjs', '16a7c7cefbc905297d4541b42af529dcaac6defe7adac3db0f82517026c19ae2'),
    Promise.all(Object.entries(animalHashes).map(async ([name, digest]) => [name, await trusted(`cartoon/${name}.mjs`, digest)])),
    trusted('talkinghead/modules/lipsync-en.mjs', 'a616b77f45597a5aa79d67cad98d3b0ce7be927f460966411e9cc68261eeb1f6'),
    readFile(new URL('../speech-gestures.mjs', import.meta.url), 'utf8'),
    Promise.all(['../helper-tree.mjs', '../seasonal-appearance.mjs', './characters.mjs', './diary-storybook.mjs', './comfort.mjs'].map(path => readFile(new URL(path, import.meta.url), 'utf8'))),
    trusted('illustrated/props.mjs', '936794173f2fcce441d905b003c1b9223be2eff0321bbfb14193d6752e57b8ea', { normalizeLineEndings: true }),
    trusted('illustrated/kiki.mjs', '57a82e71c8208fad9887017ba19cfaab5f2fe914435c72847f7c964419d56de2', { normalizeLineEndings: true }),
    readFile(new URL('./illustrated-motion.mjs', import.meta.url), 'utf8'),
    trusted('illustrated/moss.mjs', '12a8e9482f14d0e2605468bd0077e727a695c05eff9191af262342d0dd447ecf', { normalizeLineEndings: true }),
    readFile(new URL('./moss-motion.mjs', import.meta.url), 'utf8'),
    trusted('illustrated/dog.mjs', '0dbfdf10c70841f9c0c0286c0b866e1eb254201e96924f0e73d7f31005a9eb82', { normalizeLineEndings: true }),
    trusted('illustrated/tula.mjs', '634e908e8d93989adc2d874552702e5923648ffa5eaf520c4bfe3bb616cee49a', { normalizeLineEndings: true }),
    trusted('illustrated/bramble.mjs', '04fdeddcb0590127423925bcb5aa42a34f289c990355fb36778ee04af33a43a0', { normalizeLineEndings: true }),
    trusted('illustrated/pip.mjs', '6acdab6ae1c463215e33aa3d164c1503ed5a0fcfe15b44054cb16aa57c6de2cb', { normalizeLineEndings: true }),
    trusted('illustrated/ember.mjs', 'f5e3bae943928017f25dbac82ab7d347da90e6026418351d7926567c6c02bafc', { normalizeLineEndings: true }),
    trusted('illustrated/pebble.mjs', '3ef6f3d698c401875eb492eb038b7fb1cdd73c550e3f033b3bafa8f4a49fa047', { normalizeLineEndings: true }),
    trusted('illustrated/lion.mjs', 'c969192312cc0f84505305b9c393a4ec2d3869587f8f5e9c523bcc47f483ddb1', { normalizeLineEndings: true }),
    trusted('illustrated/penguin.mjs', '727ae5c23ce8b03b0e6539f91939315cb7c1109e6bb8b7b50d59b97c00403659', { normalizeLineEndings: true }),
    trusted('illustrated/panda.mjs', 'a6e5aef7fd1730539a46785624278b4bd6f8d7d5bebdeb3ea00a511224be0e98', { normalizeLineEndings: true }),
    readFile(new URL('./wardrobe-style.mjs', import.meta.url), 'utf8'),
    readFile(new URL('./play-module.mjs', import.meta.url), 'utf8'),
    readFile(new URL('./spar-arena.mjs', import.meta.url), 'utf8'),
  ]);
  let cartoon = replaceOnce(rawCartoon, 'import { LipsyncEn } from "../talkinghead/modules/lipsync-en.mjs";', '');
  cartoon = replaceOnce(cartoon, 'import { plasterArt } from "./awards.mjs";', '');
  cartoon = replaceOnce(cartoon, 'export class CartoonBase', 'class CartoonBase');
  cartoon = replaceOnce(cartoon, 'this.audioCtx = new AudioContext();', 'this.audioCtx = null; // Gesture-unlocked context belongs to the panel.');
  cartoon = replaceOnce(cartoon, 'this.svg.style.cssText = "display:block;width:100%;height:100%";', 'this.svg.setAttribute("class", "cartoon-svg");');
  const animals = rawAnimals.map(([name, raw]) => {
    const source = replaceOnce(replaceOnce(raw, 'import { CartoonBase } from "./cartoon.mjs";', ''), 'export class CartoonAvatar', 'class CartoonAvatar');
    return `${name}: (() => { ${source}\nreturn CartoonAvatar; })()`;
  }).join(',\n');
  const lips = replaceOnce(rawLips, 'export { LipsyncEn };', '');
  const awards = rawAwards.replace(/^export /gm, '');
  // Resolve static, integrity-checked modules at resource generation time. Nested
  // scopes preserve module-local names; the original text fallback is never used.
  const avatar = `const { awardIcon, plasterArt } = (() => { ${awards}\nreturn { awardIcon, plasterArt }; })();\nconst CartoonAvatars = (() => { const LipsyncEn = (() => { ${lips}\nreturn LipsyncEn; })(); const CartoonBase = (() => { ${cartoon}\nreturn CartoonBase; })(); return { ${animals} }; })();`;
  if (/<\/script/i.test(avatar)) throw new Error('Unexpected avatar script terminator.');
  let html = replaceOnce(template, '/* __TRUSTED_AVATAR__ */', avatar);
  html = replaceOnce(html, "'__COMPANION_VERSION__'", JSON.stringify(COMPANION_VERSION));
  const gestures = replaceOnce(rawGestures, 'export function planSpeechGesture', 'function planSpeechGesture');
  if (/<\/script/i.test(gestures)) throw new Error('Unexpected gesture script terminator.');
  html = replaceOnce(html, '/* __SPEECH_GESTURES__ */', `const planSpeechGesture = (() => { ${gestures}\nreturn planSpeechGesture; })();`);
  const presentation = rawPresentation.map(source => source.replace(/^export /gm, '')).join('\n');
  if (/<\/script/i.test(presentation)) throw new Error('Unexpected presentation script terminator.');
  html = replaceOnce(html, '/* __PANEL_PRESENTATION__ */', presentation);
  const stripPropsImport = source => replaceOnce(source, "import { illustratedProps } from './props.mjs';", '');
  const props = replaceOnce(rawProps, 'export const illustratedProps', 'const illustratedProps');
  const art = replaceOnce(stripPropsImport(rawIllustration), 'export class IllustratedKikiArt', 'class IllustratedKikiArt');
  const stripCharacterImport = source => replaceOnce(source, "import { companionGesture } from './characters.mjs';", '');
  const motion = stripCharacterImport(rawMotion).replace(/^export /gm, '');
  const illustrated = `const illustratedProps = (() => { ${props}\nreturn illustratedProps; })();\nconst IllustratedKikiArt = (() => { ${art}\nreturn IllustratedKikiArt; })();\n${motion}`;
  if (/<\/script/i.test(illustrated)) throw new Error('Unexpected illustration script terminator.');
  html = replaceOnce(html, '/* __ILLUSTRATED_KIKI__ */', illustrated);
  const mossArt = replaceOnce(stripPropsImport(rawMossArt), 'export class IllustratedMossArt', 'class IllustratedMossArt');
  let mossMotion = replaceOnce(stripCharacterImport(rawMossMotion), 'export const MOSS_TIMING', 'const MOSS_TIMING');
  mossMotion = replaceOnce(mossMotion, 'export function createMossMotion', 'function createMossMotion');
  const illustratedMoss = `const IllustratedMossArt = (() => { ${mossArt}\nreturn IllustratedMossArt; })();\nconst createMossMotion = (() => { ${mossMotion}\nreturn createMossMotion; })();`;
  if (/<\/script/i.test(illustratedMoss)) throw new Error('Unexpected illustration script terminator.');
  html = replaceOnce(html, '/* __ILLUSTRATED_MOSS__ */', illustratedMoss);
  const dogArt = replaceOnce(stripPropsImport(rawDogArt), 'export class IllustratedDogArt', 'class IllustratedDogArt');
  if (/<\/script/i.test(dogArt)) throw new Error('Unexpected illustration script terminator.');
  html = replaceOnce(html, '/* __ILLUSTRATED_DOG__ */', `const IllustratedDogArt = (() => { ${dogArt}\nreturn IllustratedDogArt; })();`);
  const tulaArt = replaceOnce(stripPropsImport(rawTulaArt), 'export class IllustratedTulaArt', 'class IllustratedTulaArt');
  if (/<\/script/i.test(tulaArt)) throw new Error('Unexpected illustration script terminator.');
  html = replaceOnce(html, '/* __ILLUSTRATED_TULA__ */', `const IllustratedTulaArt = (() => { ${tulaArt}\nreturn IllustratedTulaArt; })();`);
  const brambleArt = replaceOnce(stripPropsImport(rawBrambleArt), 'export class IllustratedBrambleArt', 'class IllustratedBrambleArt');
  if (/<\/script/i.test(brambleArt)) throw new Error('Unexpected illustration script terminator.');
  html = replaceOnce(html, '/* __ILLUSTRATED_BRAMBLE__ */', `const IllustratedBrambleArt = (() => { ${brambleArt}\nreturn IllustratedBrambleArt; })();`);
  const pipArt = replaceOnce(stripPropsImport(rawPipArt), 'export class IllustratedPipArt', 'class IllustratedPipArt');
  if (/<\/script/i.test(pipArt)) throw new Error('Unexpected illustration script terminator.');
  html = replaceOnce(html, '/* __ILLUSTRATED_PIP__ */', `const IllustratedPipArt = (() => { ${pipArt}\nreturn IllustratedPipArt; })();`);
  const emberArt = replaceOnce(stripPropsImport(rawEmberArt), 'export class IllustratedEmberArt', 'class IllustratedEmberArt');
  if (/<\/script/i.test(emberArt)) throw new Error('Unexpected illustration script terminator.');
  html = replaceOnce(html, '/* __ILLUSTRATED_EMBER__ */', `const IllustratedEmberArt = (() => { ${emberArt}\nreturn IllustratedEmberArt; })();`);
  const pebbleArt = replaceOnce(stripPropsImport(rawPebbleArt), 'export class IllustratedPebbleArt', 'class IllustratedPebbleArt');
  if (/<\/script/i.test(pebbleArt)) throw new Error('Unexpected illustration script terminator.');
  html = replaceOnce(html, '/* __ILLUSTRATED_PEBBLE__ */', `const IllustratedPebbleArt = (() => { ${pebbleArt}\nreturn IllustratedPebbleArt; })();`);
  const lionArt = replaceOnce(stripPropsImport(rawLionArt), 'export class IllustratedLionArt', 'class IllustratedLionArt');
  if (/<\/script/i.test(lionArt)) throw new Error('Unexpected illustration script terminator.');
  html = replaceOnce(html, '/* __ILLUSTRATED_LION__ */', `const IllustratedLionArt = (() => { ${lionArt}\nreturn IllustratedLionArt; })();`);
  const penguinArt = replaceOnce(stripPropsImport(rawPenguinArt), 'export class IllustratedPenguinArt', 'class IllustratedPenguinArt');
  if (/<\/script/i.test(penguinArt)) throw new Error('Unexpected illustration script terminator.');
  html = replaceOnce(html, '/* __ILLUSTRATED_PENGUIN__ */', `const IllustratedPenguinArt = (() => { ${penguinArt}\nreturn IllustratedPenguinArt; })();`);
  const pandaArt = replaceOnce(stripPropsImport(rawPandaArt), 'export class IllustratedPandaArt', 'class IllustratedPandaArt');
  if (/<\/script/i.test(pandaArt)) throw new Error('Unexpected illustration script terminator.');
  html = replaceOnce(html, '/* __ILLUSTRATED_PANDA__ */', `const IllustratedPandaArt = (() => { ${pandaArt}\nreturn IllustratedPandaArt; })();`);
  const wardrobeExports = '{ WARDROBE_ACCENTS, WARDROBE_COATS, WARDROBE_AURAS, WARDROBE_ACCENT_IDS, WARDROBE_COAT_IDS, WARDROBE_AURA_IDS, DEFAULT_WARDROBE, COAT_FILTER_CSS, normalizeWardrobe, wardrobeEquals, hasActiveWardrobe, toCompactWardrobe, getAccentPalette, getCoatStyle, isWardrobeAuraUnlocked, describeWardrobeSummary, renderIllustratedAuraSvg, renderAuraPreviewSvg, syncSvgAura, applySvgWardrobe, drawCanvasAura }';
  const wardrobeStyle = `const ${wardrobeExports} = (() => {\n${rawWardrobeStyle.replace(/^export /gm, '')}\nreturn ${wardrobeExports};\n})();`;
  if (/<\/script/i.test(wardrobeStyle)) throw new Error('Unexpected wardrobe style script terminator.');
  html = replaceOnce(html, '/* __WARDROBE_STYLE__ */', wardrobeStyle);
  const arena = replaceOnce(rawSparArena, "import { drawCanvasAura, getAccentPalette, getCoatStyle, normalizeWardrobe } from './wardrobe-style.mjs';", '').replace(/^export /gm, '');
  const playSource = replaceOnce(rawPlayModule, "import { SPAR_ARENA_ANIMALS, drawSparArena, prepareSparArena } from './spar-arena.mjs';", '');
  const arenaBindings = '{ SPAR_ARENA_ANIMALS, drawSparArena, prepareSparArena }';
  const playMod = `const ${arenaBindings} = (() => { ${arena}\nreturn ${arenaBindings}; })();\n${playSource.replace(/^export /gm, '')}`;
  if (/<\/script/i.test(playMod)) throw new Error('Unexpected play module script terminator.');
  html = replaceOnce(html, '/* __PLAY_MODULE__ */', playMod);
  const story = await storybookBundle();
  html = replaceOnce(html, '/* __STORYBOOK__ */', story.code);
  if (process.env.COMPANION_EXPERIMENTAL_FEATURES === '1') {
    html = replaceOnce(
      html,
      '<html lang="en" data-quiet-companion="true" data-experimental-features="off">',
      '<html lang="en" data-quiet-companion="true" data-experimental-features="on">',
    );
  }
  // Match the line endings used by the HTML parser when it checks inline CSP hashes.
  html = html.replace(/\r\n?/g, '\n');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)];
  if (scripts.length !== 1 || styles.length !== 1) throw new Error('Unexpected handsfree panel format.');
  html = replaceOnce(html, '__SCRIPT_SHA256__', createHash('sha256').update(scripts[0][1]).digest('base64'));
  html = replaceOnce(html, '__STYLE_SHA256__', createHash('sha256').update(styles[0][1]).digest('base64'));
  return html;
}
