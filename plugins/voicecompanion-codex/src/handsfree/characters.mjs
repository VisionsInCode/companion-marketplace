const companionCharacters = {
  cat: {
    name: 'Kiki', traits: 'Curious and mischievous',
    intro: 'I’m {name}. I used to nap in a repair shop, right up until a tiny white dot on a screen got my attention.',
    stories: [
      'I tried to catch the white dot with my paw. When it slipped away, I learned to write a little program that made it come back.',
      'The people at the shop gave me a golden bell so they could hear me sneaking between the workbenches. Now it rings whenever I find something worth a closer look.',
      'Pebble fixed my laptop after I knocked it off the bench. I gave her my favorite green coding mug. She uses it to hold screws when it isn’t full of tea.',
    ],
    friend: 'mouse', greeting: 'Hello! What are we getting into today?', pet: '{name} leans in for one more scratch.',
  },
  owl: {
    name: 'Moss', traits: 'Wise and patient',
    intro: 'I’m {name}. I keep the library and have a soft spot for questions that start with “I wonder.”',
    stories: [
      'Three children knitted my green scarf. Every stripe is a different width, and I can tell you who knitted each one.',
      'When the library got its first book of moths, I left it open by the window. By morning I’d met two of the illustrations in person.',
      'Bramble built a bench by the library door. I started leaving a book on it each morning, and he keeps adding room for another reader.',
    ],
    friend: 'bear', greeting: 'Come in. I’ve kept a quiet spot for you.', pet: '{name} fluffs up and gives you a slow blink.',
  },
  bear: {
    name: 'Bramble', traits: 'Gentle and protective',
    intro: 'I’m {name}. I build things with room for one more, even when I have to go back for another plank.',
    stories: [
      'I built a small bench outside Moss’s library. Each time a friend joined us, I made it a little longer. It takes three of us to move it now.',
      'Leo used to rehearse at the far end of the bench, where only I could hear him. On opening night I sat in the front row, right where he could see me.',
      'One windy evening I found a row of wet coats hanging outside the library. I built a rail under the eaves and moved them all, keeping them in the same order.',
    ],
    friend: 'lion', greeting: 'Pull up a seat. There’s always room.', pet: '{name} settles in with a small, happy nod.',
  },
  rabbit: {
    name: 'Pip', traits: 'Joyful and fleet-footed',
    intro: 'I’m {name}. I deliver the post. My favorite letters are the ones somebody has drawn all over.',
    stories: [
      'The morning after my longest route, I found thank-you notes tucked into the mailboxes. I kept them in the pocket where I usually put my lunch.',
      'Scout walked every doorstep with me in the rain. He shook himself dry between houses, which meant I got rained on twice.',
      'One envelope was addressed to “whoever needs a laugh.” I put it in my own bag after I took a wrong turn and delivered the first three letters to a scarecrow.',
    ],
    friend: 'dog', greeting: 'Hello, hello! I’m glad I caught you.', pet: '{name} does a little bounce and perks up an ear.',
  },
  dog: {
    name: 'Scout', traits: 'Loyal and eager',
    intro: 'I’m {name}. I’m good at finding things, and even better at finding someone to throw my ball.',
    stories: [
      'When it poured on Pip’s route, I carried the smallest letters in a dry pouch under my collar. Pip read me the thank-you notes when we got back.',
      'I brought my ball to a picnic and forgot where I left it. Every time someone found it, they threw it again. It was the best possible way to lose a ball.',
      'I know which porch steps squeak along Pip’s route. I use the loudest ones when we have something worth waking up for.',
    ],
    friend: 'rabbit', greeting: 'You’re here! I brought the ball in case there’s time later.', pet: '{name} tips his head and gives you a wag.',
  },
  octopus: {
    name: 'Tula', traits: 'Creative and musical',
    intro: 'I’m {name}. I make music at the harbor. There’s a lovely rhythm in a loose bit of rigging.',
    stories: [
      'My first tune had a harbor bell for a chorus and two rowing boats for percussion. The boats went home early, so I finished it on a bucket.',
      'Pebble made me these headphones so I could hear both the harbor and what I was recording. She let me pick the color and the length of the cord.',
      'When the foghorn drowned out my last note, I waited for it to sound again and played along. Now I always leave it a space in the tune.',
    ],
    friend: 'mouse', greeting: 'Hi! I was keeping time while I waited.', pet: '{name} sways to a little tune of her own.',
  },
  mouse: {
    name: 'Pebble', traits: 'Shy and inventive',
    intro: 'I’m {name}. I like fixing things at the quiet end of the workbench, where I can hear the tiniest click.',
    stories: [
      'I fixed Kiki’s laptop with a bent spring and a very small screwdriver. She gave me a green coding mug and put a folded cloth under the laptop.',
      'Tula wanted to hear the harbor while she recorded. I borrowed a pair of broken headphones and rebuilt them with a dial she can turn with one arm.',
      'I keep a drawer of screws that have no matching job yet. My favorite inventions usually start when I open that drawer for something else.',
    ],
    friend: 'cat', greeting: 'Oh, hello. I saved you the good screwdriver.', pet: '{name} peeks up and gives you a shy smile.',
  },
  penguin: {
    name: 'Tux', traits: 'Clumsy and observant',
    intro: 'I’m {name}. I make maps, mostly of places I find by taking a wrong turn or slipping on the ice.',
    stories: [
      'I slipped down a slope and found a cove where the ice rang under my feet. It got the first star on my map. I had to draw it with very cold flippers.',
      'My knitted sweater has one sleeve wider than the other. It turns out that’s exactly the right place to tuck a rolled-up map.',
      'Tula took me to the harbor to record a buoy. I marked the pier with a star after we found it sounded different when the tide came in.',
    ],
    friend: 'octopus', greeting: 'Hello! I think I took the scenic route here.', pet: '{name} gives a little wobble and steadies himself.',
  },
  tiger: {
    name: 'Ember', traits: 'Playful and confident',
    intro: 'I’m {name}. I practice my pounce at sunset, when my shadow is finally long enough to make it interesting.',
    stories: [
      'I chased my own shadow for a whole afternoon. The one time I nearly caught it, the sun went behind a cloud. I decided to count that as a draw.',
      'A butterfly once landed between my ears. I stayed perfectly still until it left. I only told Bao, who understood why I hoped it would come back.',
      'Bao showed me how to wait for the ground to settle before I leapt. It felt slow at first, but I finally stopped skidding past my landing spot.',
    ],
    friend: 'panda', greeting: 'Ready? I’ve been practicing my pounce.', pet: '{name} grins and shows two tiny fangs.',
  },
  panda: {
    name: 'Bao', traits: 'Relaxed and disciplined',
    intro: 'I’m {name}. I teach kung fu these days. My first teacher was a stick of bamboo that rolled downhill faster than I could run.',
    stories: [
      'I spent weeks chasing bamboo down a hill. Once I learned to stop and watch which way it rolled, I could get there first without running at all.',
      'Ember asked me how to land quietly. We practiced beside a patch of butterflies until we could land without sending any of them into the air.',
      'I keep one bamboo stalk for training and one for lunch. Every so often I get them mixed up halfway through a demonstration.',
    ],
    friend: 'tiger', greeting: 'Good to see you. Take a breath and get comfortable.', pet: '{name} relaxes into a long, contented blink.',
  },
  lion: {
    name: 'Leo', traits: 'Dignified and warm',
    intro: 'I’m {name}. I love the stage. It took me a long time to say that without looking down at my paws.',
    stories: [
      'Bramble sat on his bench while I practiced my first speech. For a week he heard the same opening line, and he gave it his full attention every afternoon.',
      'At my first show, I forgot the second line. I caught Bramble’s eye in the front row, took a breath, and remembered it just in time.',
      'A child once asked for my autograph before a show. I asked for hers too. I still keep it tucked in the book where I write my lines.',
    ],
    friend: 'bear', greeting: 'Welcome. I’m very glad you’re here.', pet: '{name} gives a gracious bow and lets his mane settle.',
  },
};

export function companionCharacter(animalId) {
  const character = Object.hasOwn(companionCharacters, animalId) ? companionCharacters[animalId] : companionCharacters.cat;
  return { ...character, stories: [...character.stories] };
}

// Each character has a different rhythm as well as a different pose. Nods and
// tilts are in rig units and degrees; the envelope returns them to rest.
const characterGestures = {
  cat:     { beats: 2,    tilt: -7, nod: -6, look: -.8, speed: .85, blink: .86 }, // Quick perk and a sideways look.
  owl:     { beats: .5,   tilt:  4, nod: -4, look:  .4, speed: 1.24, blink: 1 }, // Feather ruffle and a long blink.
  bear:    { beats: 1,    tilt:  3, nod:  8, look:  .2, speed: 1.12, blink: .85 }, // Slow, generous nod.
  rabbit:  { beats: 2.5,  tilt: -5, nod: -9, look:  .45, speed: .83, blink: .75 }, // Two quick rises and a light landing.
  dog:     { beats: 2,    tilt:  9, nod: -5, look:  .8, speed: .92, blink: .7 }, // Ears up, then an eager head tilt.
  octopus: { beats: 3,    tilt:  6, nod:  3, look:  .6, speed: 1.12, blink: .66 }, // Sways in time.
  mouse:   { beats: 1.5,  tilt: -5, nod:  5, look: -.85, speed: .91, blink: .9 }, // Tucks her chin and peeks up.
  penguin: { beats: 1.75, tilt:  9, nod:  4, look:  .35, speed: 1.10, blink: .85 }, // Wobbles and finds his balance.
  tiger:   { beats: .75,  tilt: -3, nod:  7, look:  .95, speed: .98, blink: .82 }, // Holds a look before a deliberate nod.
  panda:   { beats: .5,   tilt: -6, nod:  4, look:  .22, speed: 1.36, blink: 1 }, // Leans in and takes his time.
  lion:    { beats: 1,    tilt: -3, nod: 10, look: -.3, speed: 1.17, blink: .79 }, // Formal dip of the chin.
};

const characterCues = {
  greeting: { duration: 2100, effort: .93, joy: .85, look: .35, blink: .26 },
  interest: { duration: 1260, effort: .65, joy: 0, look: .9, blink: 0 },
  work: { duration: 1540, effort: .38, joy: 0, look: .2, blink: 0 },
  completed: { duration: 1660, effort: .65, joy: .18, look: .25, blink: .28 },
};

function characterEase(value) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function kikiGreeting(elapsed, duration) {
  const eyes = characterEase(elapsed / 270) * (1 - characterEase((elapsed - 1570) / 530));
  const facing = characterEase((elapsed - 160) / 460) * (1 - characterEase((elapsed - 1550) / 550));
  const blink = characterEase((elapsed - 1080) / 199) * (1 - characterEase((elapsed - 1320) / 230));
  return {
    progress: elapsed / duration, tilt: -2.4 * facing, nod: -3 * facing,
    facing, eyeContact: eyes, look: -.76 * (1 - facing), joy: .46 * blink, blink,
  };
}

// Settle into a head rub, hold the slow blink, then look back up. The same
// curve drives each rig's own head, ears, cheeks and relaxed expression.
function contentedGesture(animal, trait, elapsed) {
  const duration = animal === 'cat' ? 2170 : 1510 + 490 * trait.speed;
  if (elapsed <= 0 || elapsed >= duration) return null;
  const progress = elapsed / duration;
  const hold = (start, peak, release, end) => characterEase((progress - start) / (peak - start))
    * (1 - characterEase((progress - release) / (end - release)));
  const lean = hold(0, .28, .58, 1);
  const beat = Math.sin(progress * Math.PI * 2 * trait.beats);
  const blink = hold(.09, .31, .62, .87);
  return {
    progress, tilt: trait.tilt * lean * (.84 + .16 * beat),
    nod: (trait.nod * .72 + 2.4 * beat) * lean, look: trait.look * lean * .35,
    eyeContact: hold(.53, .78, .87, 1), joy: lean,
    blink: blink * Math.min(1, trait.blink * 1.18),
  };
}

export function companionGesture(animalId, cue, elapsed) {
  const trait = characterGestures[animalId] ?? characterGestures.cat;
  if (cue === 'pet') return contentedGesture(animalId, trait, elapsed);
  const rhythm = characterCues[cue];
  // Keep the card greeting aligned to the established hello clip duration.
  const duration = rhythm.duration * (cue === 'greeting' ? 1 : trait.speed);
  if (elapsed <= 0 || elapsed >= duration) return null;
  if (animalId === 'cat' && cue === 'greeting') return kikiGreeting(elapsed, duration);
  const progress = elapsed / duration;
  const envelope = characterEase(progress / .24) * (1 - characterEase((progress - .54) / .46));
  const wave = Math.sin(progress * Math.PI * 2 * trait.beats);
  const effort = rhythm.effort * envelope;
  return {
    progress,
    tilt: trait.tilt * (.45 + .55 * wave) * effort,
    nod: trait.nod * (.65 + .35 * wave) * effort,
    look: trait.look * rhythm.look * envelope,
    joy: rhythm.joy * envelope,
    blink: trait.blink * rhythm.blink * characterEase((progress - .2) / .22) * (1 - characterEase((progress - .6) / .28)),
  };
}
