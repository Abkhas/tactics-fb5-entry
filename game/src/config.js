// Layout, palette, fonts and timing for the whole game. Everything is drawn at a fixed
// 1280x720 logical size and scaled to the window, so screenshots and play look the same.
export const VIEW = { w: 1280, h: 720 };
export const ROWS = 9;
export const COLS = 13;

// The board is drawn in isometric: each tile is a diamond TILE_W wide and TILE_H tall,
// laid out inside the board region. board.js turns tiles into screen points and back.
export const TILE_W = 72;
export const TILE_H = 36;
// The square each terrain face is drawn in before the isometric projection shears it.
export const TILE = 64;
export const ISO = { w: TILE_W, h: TILE_H, ox: 40, oy: 90 };
export const BOARD = { x: 24, y: 88, w: 800, h: 576 };
export const PANEL = { x: 844, y: BOARD.y, w: VIEW.w - 844 - 24, h: BOARD.h };
export const TOPBAR = { x: 0, y: 0, w: VIEW.w, h: 76 };
export const FOOTER = { x: 0, y: BOARD.y + BOARD.h, w: VIEW.w, h: VIEW.h - (BOARD.y + BOARD.h) };

// The ten type sizes the game uses, as given: 14/56/36/28/28/10/24/18/24/20. Every text
// size is snapped to the nearest of them (see snapSize), so the scale stays real.
export const TYPE_SCALE = [14, 56, 36, 28, 28, 10, 24, 18, 24, 20];

export function snapSize(size) {
  let best = TYPE_SCALE[0];
  for (const s of TYPE_SCALE) if (Math.abs(s - size) < Math.abs(best - size)) best = s;
  return best;
}

// Bright coastal palette: a sunlit board of sand, shallow water and coral, with a deep
// navy interface around it for contrast. Colour is never the only signal: every unit
// also has its own silhouette and every marker its own shape.
export const C = {
  ink: '#0a1720',
  sea: '#102730',
  panel: '#112430',
  panelHi: '#193441',
  panelLift: '#22465a',
  line: '#2f5567',
  lineSoft: '#1e3a46',
  text: '#f5edd9',
  dim: '#a9bec4',
  faint: '#6f8a92',
  gold: '#f2c14e',
  goldSoft: '#ffe19a',
  goldDeep: '#a97e24',
  foe: '#b07bff',
  foeSoft: '#e6d0ff',
  foeDeep: '#5f3796',
  // The board, in daylight.
  waterDeep: '#2a7d9c',
  water: '#3fa3bd',
  waterHi: '#7fd6e2',
  foam: '#eafbfa',
  sand: '#efd39a',
  sandHi: '#fbe8bd',
  sandLow: '#d2b077',
  wet: '#c8ad80',
  rock: '#8b9aa2',
  rockHi: '#c6d3d6',
  ruin: '#d4c5a4',
  coral: '#ff8fa3',
  wood: '#a8794e',
  good: '#63d6a0',
  bad: '#ff8080',
  warn: '#ffb35c',
  sky: '#173c4c',
};

export const FONTS = {
  ui: '"Segoe UI", system-ui, -apple-system, sans-serif',
  display: 'Georgia, "Times New Roman", serif',
  mono: '"Cascadia Mono", Consolas, monospace',
};

// Timing in seconds.
export const T = {
  step: 0.075, // one tile of a walk
  hit: 0.22,
  windup: 0.16,
  hold: 0.12,
  death: 0.5,
  float: 0.9,
  enemyThink: 0.45,
  enemyTurn: 0.7,
};

export const SAVE_KEY = 'saltwake.campaign.v1';
