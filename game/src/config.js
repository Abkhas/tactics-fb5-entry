// Layout, palette, fonts and timing for the whole game. Everything is drawn at a fixed
// 1280x720 logical size and scaled to the window, so screenshots and play look the same.
export const VIEW = { w: 1280, h: 720 };
export const ROWS = 9;
export const COLS = 13;
export const TILE = 64;
export const BOARD = { x: 24, y: 88, w: COLS * TILE, h: ROWS * TILE };
export const PANEL = { x: BOARD.x + BOARD.w + 20, y: BOARD.y, w: VIEW.w - (BOARD.x + BOARD.w + 20) - 24, h: BOARD.h };
export const TOPBAR = { x: 0, y: 0, w: VIEW.w, h: 76 };
export const HINTBAR = { x: 0, y: BOARD.y + BOARD.h, w: VIEW.w, h: VIEW.h - (BOARD.y + BOARD.h) };

// Flat coastal palette: dark sea and slate, warm sand, gold for the player's crew and
// violet for the drowned. Colour is never the only signal: every unit also has its own
// silhouette and every marker its own shape.
export const C = {
  ink: '#081420',
  sea: '#0c2130',
  panel: '#101f2c',
  panelHi: '#162a38',
  panelLift: '#1d3546',
  line: '#294656',
  lineSoft: '#1a303d',
  text: '#ece6d6',
  dim: '#95aab1',
  faint: '#5f7981',
  gold: '#f2c14e',
  goldSoft: '#ffe19a',
  goldDeep: '#a97e24',
  foe: '#c07bff',
  foeSoft: '#e6d0ff',
  foeDeep: '#6d3ea3',
  water: '#1a6a84',
  waterDeep: '#0f4054',
  waterHi: '#2f95ab',
  foam: '#c8edf2',
  sand: '#c9a86b',
  sandHi: '#e0c187',
  sandLow: '#a98a52',
  rock: '#5d6c75',
  rockHi: '#8496a0',
  ruin: '#93866f',
  coral: '#b4626f',
  wood: '#8a6a4a',
  good: '#7fe0a8',
  bad: '#ff7f7f',
  warn: '#ffb35c',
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
