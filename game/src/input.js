// Mouse and keyboard for the battle. The scene owns what a click means; this file only
// turns the browser's events into plain intents (hover a tile, click it, press a key) and
// scales the window's pixels back to the game's 1280x720 space.
import { VIEW } from './config.js';

const KEYS = {
  Enter: 'confirm',
  ' ': 'confirm',
  Escape: 'cancel',
  Backspace: 'undo',
  Tab: 'next',
  e: 'endTurn',
  E: 'endTurn',
  1: 'slot1',
  2: 'slot2',
  3: 'slot3',
  4: 'slot4',
  m: 'mute',
  M: 'mute',
  '?': 'help',
  h: 'help',
  H: 'help',
  r: 'restart',
  R: 'restart',
};

export function attachInput(canvas, scene) {
  const scale = () => {
    const rect = canvas.getBoundingClientRect();
    return { sx: VIEW.w / rect.width, sy: VIEW.h / rect.height, rect };
  };
  const toTile = (event) => {
    const { sx, sy, rect } = scale();
    scene.pointer = { x: (event.clientX - rect.left) * sx, y: (event.clientY - rect.top) * sy };
  };
  canvas.addEventListener('mousemove', (event) => {
    toTile(event);
    scene.hoverAt(scene.pointer.x, scene.pointer.y);
  });
  canvas.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    toTile(event);
    scene.clickAt(scene.pointer.x, scene.pointer.y);
  });
  canvas.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    scene.cancel();
  });
  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const intent = KEYS[event.key];
    if (!intent) return;
    if (event.key === 'Tab' || event.key === ' ') event.preventDefault();
    scene.key(intent);
  });
}
