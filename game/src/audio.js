// Sound, made on the spot with the Web Audio API: no audio files, no network. A short
// pluck for a hit, noise for a splash, a bell for a heal, a low swell for the tide, and a
// quiet three-note motif for the victory. Mute with M; the browser only allows sound after
// the first click or key press.
let ctx = null;
let master = null;
let muted = false;

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.22;
  master.connect(ctx.destination);
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, dur, type = 'triangle', gain = 0.5, slide = 0) {
  if (!ctx || muted) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ctx.currentTime + dur);
  g.gain.setValueAtTime(0.0001, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
  osc.connect(g).connect(master);
  osc.start();
  osc.stop(ctx.currentTime + dur + 0.02);
}

function noise(dur, gain = 0.4, lowpass = 1400) {
  if (!ctx || muted) return;
  const length = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(master);
  src.start();
}

export function play(name) {
  if (!ctx) return;
  switch (name) {
    case 'hit':
      tone(220, 0.12, 'square', 0.35, -120);
      noise(0.08, 0.25, 900);
      break;
    case 'crit':
      tone(330, 0.16, 'square', 0.4, -180);
      tone(660, 0.1, 'triangle', 0.3);
      break;
    case 'miss':
      tone(180, 0.08, 'sine', 0.2, 60);
      break;
    case 'heal':
      tone(520, 0.25, 'sine', 0.35);
      tone(780, 0.35, 'sine', 0.25);
      break;
    case 'splash':
      noise(0.35, 0.5, 700);
      break;
    case 'tide':
      tone(98, 0.9, 'sine', 0.5, 40);
      noise(0.7, 0.2, 500);
      break;
    case 'select':
      tone(660, 0.05, 'triangle', 0.18);
      break;
    case 'move':
      tone(440, 0.04, 'sine', 0.12);
      break;
    case 'foe':
      tone(150, 0.18, 'sawtooth', 0.12, -40);
      break;
    case 'win':
      [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.4, 'triangle', 0.3), i * 140));
      break;
    case 'lose':
      [330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.5, 'sine', 0.3), i * 180));
      break;
    default:
      break;
  }
}
