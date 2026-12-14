// Boot: size the canvas to the window, start the loop, attach input, and route the
// screenshot scenes (?shot=...) when they are asked for. Nothing else lives here.
import { VIEW } from './config.js';
import { createScene } from './scene.js';
import { attachInput } from './input.js';
import { initAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') ?? 1);

function fit() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  const scale = Math.min(canvas.width / VIEW.w, canvas.height / VIEW.h);
  ctx.setTransform(scale, 0, 0, scale, (canvas.width - VIEW.w * scale) / 2, (canvas.height - VIEW.h * scale) / 2);
}

window.addEventListener('resize', fit);
fit();

const scene = createScene({ seed, shot: !!shot });
attachInput(canvas, scene);
window.addEventListener('mousedown', () => initAudio(), { once: true });
window.addEventListener('keydown', () => initAudio(), { once: true });

if (shot) {
  stageShot(scene, shot, seed);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  scene.update(dt);
  scene.draw(ctx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__saltwake = scene;
