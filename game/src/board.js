// The board's geometry in one place: a tile is an isometric diamond, and the board is
// tilted, so every hit test, overlay and effect goes through here instead of guessing.
// Pure maths over the layout in config.js; nothing here draws or changes the battle.
import { ROWS, COLS, ISO, BOARD } from './config.js';

const HALF_W = ISO.w / 2;
const HALF_H = ISO.h / 2;

/** The centre of tile (x, y) in screen space. */
export function tileCenter(x, y) {
  return {
    x: BOARD.x + ISO.ox + (x - y) * HALF_W + (ROWS - 1) * HALF_W,
    y: BOARD.y + ISO.oy + (x + y) * HALF_H + HALF_H,
  };
}

/** The four corners of tile (x, y): top, right, bottom (its foot), left. */
export function tileCorners(x, y) {
  const c = tileCenter(x, y);
  return [
    { x: c.x, y: c.y - HALF_H },
    { x: c.x + HALF_W, y: c.y },
    { x: c.x, y: c.y + HALF_H },
    { x: c.x - HALF_W, y: c.y },
  ];
}

/** The diamond of tile (x, y) as a path on the context, inset by `inset` pixels. */
export function tilePath(ctx, x, y, inset = 0) {
  const c = tileCenter(x, y);
  const hw = HALF_W - inset;
  const hh = HALF_H - inset;
  ctx.beginPath();
  ctx.moveTo(c.x, c.y - hh);
  ctx.lineTo(c.x + hw, c.y);
  ctx.lineTo(c.x, c.y + hh);
  ctx.lineTo(c.x - hw, c.y);
  ctx.closePath();
}

/**
 * The tile under a screen point: the exact inverse of tileCenter, rounded to the
 * nearest diamond centre, or null outside the board.
 */
export function screenToTile(px, py) {
  const rx = px - BOARD.x - ISO.ox - (ROWS - 1) * HALF_W;
  const ry = py - BOARD.y - ISO.oy - HALF_H;
  const fx = (rx / HALF_W + ry / HALF_H) / 2;
  const fy = (ry / HALF_H - rx / HALF_W) / 2;
  const x = Math.round(fx);
  const y = Math.round(fy);
  if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return null;
  return { x, y };
}

/** Painter's order: back rows first, so nearer tiles and units cover farther ones. */
export function depthOrder() {
  const cells = [];
  for (let sum = 0; sum <= ROWS + COLS - 2; sum += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const y = sum - x;
      if (y >= 0 && y < ROWS) cells.push({ x, y });
    }
  }
  return cells;
}
