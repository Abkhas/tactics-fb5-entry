// Short-lived visual events (floating damage, splashes, rings, sparks, shake) and their
// update. The battle emits events; the scene feeds them here; the renderer draws what is
// left. Nothing here changes the battle.
import { TILE, BOARD } from './config.js';

export function createEffects() {
  return { items: [], shake: 0, flash: 0, time: 0 };
}

export function addEvent(fx, event) {
  const px = BOARD.x + event.x * TILE + TILE / 2;
  const py = BOARD.y + event.y * TILE + TILE / 2;
  switch (event.t) {
    case 'hit':
      fx.items.push({ kind: 'number', text: `-${event.amount}`, x: px, y: py - 10, life: 0.9, max: 0.9, color: event.crit ? '#ffd166' : '#ff8f8f', size: event.crit ? 30 : 23 });
      fx.items.push({ kind: 'burst', x: px, y: py, life: 0.35, max: 0.35, color: event.crit ? '#ffd166' : '#ffe1c8' });
      fx.shake = Math.max(fx.shake, event.crit ? 7 : 4);
      break;
    case 'miss':
      fx.items.push({ kind: 'number', text: 'miss', x: px, y: py - 10, life: 0.8, max: 0.8, color: '#9fb3ba', size: 18 });
      break;
    case 'heal':
      fx.items.push({ kind: 'number', text: event.amount > 0 ? `+${event.amount}` : 'clean', x: px, y: py - 10, life: 0.9, max: 0.9, color: '#9ef0c8', size: 20 });
      fx.items.push({ kind: 'ring', x: px, y: py, life: 0.5, max: 0.5, color: '#9ef0c8' });
      break;
    case 'status':
      fx.items.push({ kind: 'number', text: event.label ?? 'soaked', x: px, y: py - 26, life: 0.9, max: 0.9, color: '#7fd0ff', size: 14 });
      break;
    case 'die':
      fx.items.push({ kind: 'burst', x: px, y: py, life: 0.6, max: 0.6, color: event.color, big: true });
      fx.items.push({ kind: 'ring', x: px, y: py, life: 0.6, max: 0.6, color: event.color });
      break;
    case 'splash':
      fx.items.push({ kind: 'splash', x: px, y: py, life: 0.7, max: 0.7, color: '#c8edf2' });
      break;
    case 'shield':
      fx.items.push({ kind: 'ring', x: px, y: py, life: 0.5, max: 0.5, color: '#f2c14e' });
      break;
    case 'spawn':
      fx.items.push({ kind: 'ring', x: px, y: py, life: 0.6, max: 0.6, color: '#c07bff' });
      fx.items.push({ kind: 'burst', x: px, y: py, life: 0.5, max: 0.5, color: '#c07bff' });
      break;
    case 'tide':
      fx.flash = 0.5;
      break;
    case 'win':
      fx.items.push({ kind: 'ring', x: px, y: py, life: 1.2, max: 1.2, color: '#f2c14e' });
      break;
    default:
      break;
  }
}

export function updateEffects(fx, dt) {
  fx.time += dt;
  fx.shake = Math.max(0, fx.shake - dt * 18);
  fx.flash = Math.max(0, fx.flash - dt);
  for (const item of fx.items) item.life -= dt;
  fx.items = fx.items.filter((i) => i.life > 0);
}

/** A one-off spark at a tile, for the shot scenes and the attack swoosh. */
export function spark(fx, x, y, color) {
  fx.items.push({ kind: 'burst', x: BOARD.x + x * TILE + TILE / 2, y: BOARD.y + y * TILE + TILE / 2, life: 0.3, max: 0.3, color });
}
