// Local, opt-in foley. No recording, speech engine, files or network.
const comfortVoices = {
  cat:     ['purr',  26, 2.85, 1],
  owl:     ['coo',  438, 1.94, 2],
  bear:    ['hum',   97, 2.09, 1],
  rabbit:  ['click',870, 1.46, 5],
  dog:     ['sigh', 179, 1.74, 1],
  octopus: ['bubble',455,1.98, 4],
  mouse:   ['peep', 915, 1.38, 2],
  penguin: ['coo',  576, 1.74, 3],
  tiger:   ['chuff', 67, 1.99, 2],
  panda:   ['sigh', 122, 2.33, 2],
  lion:    ['hum',   71, 2.24, 2],
};

export function comfortSamples(animal, rate = 24000) {
  const [voice, pitch, duration, count] = comfortVoices[animal];
  const samples = new Float32Array(Math.round(rate * duration));
  let seed = 3759, low = 0, mid = 0, phase = 0;
  const tau = 2 * Math.PI;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate, p = i / (samples.length - 1);
    const n = Math.min(count - 1, Math.floor(p * count)), u = p * count - n;
    const breath = Math.sin(Math.PI * u);
    const swell = Math.sin(Math.PI * p) ** .55;
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
    const noise = seed / 2147483648 - 1;
    low += .061 * (noise - low);
    mid += .29 * (noise - mid);
    let wave;
    if (voice === 'purr') {
      // A low pulse with audible harmonics for small speakers. Each breath
      // changes the pulse rate and texture slightly without shaking the art.
      const air = Math.sin(tau * .74 * t);
      phase += tau * (pitch + 1.35 * air + .5 * Math.sin(12 * t)) / rate;
      const beat = (.5 + .5 * Math.cos(phase)) ** 2;
      wave = (.46 + .54 * Math.abs(air)) * (
        (.35 + .65 * beat) * (.34 * Math.sin(4 * phase) + .21 * Math.sin(5 * phase)
          + .19 * Math.sin(6 * phase) + .12 * Math.sin(8 * phase))
        + beat * (.76 * low + .22 * mid));
    } else {
      const curve = voice === 'bubble' ? .74 + u * .94 + .16 * (n % 3)
        : voice === 'peep' ? .83 + .28 * breath + .09 * n
        : 1 + .055 * Math.sin(tau * u) - .13 * u - .07 * (n % 2);
      phase += tau * pitch * curve / rate;
      const tone = Math.sin(phase), warm = tone + .38 * Math.sin(phase * 2) + .16 * Math.sin(phase * 3);
      if (voice === 'click') wave = breath ** 3 * Math.exp(-6 * u) * (4 * mid + tone);
      else if (voice === 'chuff') wave = breath ** 2 * (1.2 * low + .4 * mid + .15 * warm) * (.72 + .28 * tone);
      else if (voice === 'sigh') wave = breath * (.85 * low + .28 * mid + .12 * warm * (1 - u));
      else if (voice === 'hum') wave = breath * (.41 * warm + .38 * low);
      else wave = breath ** (voice === 'coo' ? 2 : 6) * (.24 * tone + .035 * Math.sin(phase * 2) + .06 * low);
    }
    samples[i] = .14 * swell * Math.tanh(wave * 1.4);
  }
  return samples;
}

export function createComfortSound(allowed, makeContext = () => new window.AudioContext()) {
  let active;
  function stop() {
    if (!active) return;
    const { ctx, gain, source, started } = active;
    active = null;
    if (!started) { void ctx.close().catch(() => {}); return; }
    const now = ctx.currentTime;
    gain.gain.setTargetAtTime(0, now, .009);
    source.stop(now + .045);
  }
  function play(animal) {
    stop();
    if (!allowed() || !Object.hasOwn(comfortVoices, animal)) return;
    let ctx;
    try {
      ctx = makeContext();
      const samples = comfortSamples(animal);
      const buffer = ctx.createBuffer(1, samples.length, 24000);
      buffer.getChannelData(0).set(samples);
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = buffer;
      source.connect(gain); gain.connect(ctx.destination);
      const item = { source, gain, ctx };
      active = item;
      const close = () => {
        if (active === item) active = null;
        void ctx.close().catch(() => {});
      };
      source.onended = close;
      const start = () => { source.start(); item.started = true; };
      if (ctx.state === 'running') start();
      else ctx.resume().then(() => {
        if (active !== item) return;
        if (allowed()) start();
        else close();
      }).catch(() => { if (active === item) close(); });
    } catch {
      active = null;
      if (ctx) void ctx.close().catch(() => {});
    }
  }
  return { play, stop };
}
