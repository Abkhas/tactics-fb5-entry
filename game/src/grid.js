// Grid maths over a map: neighbours, line of sight, movement ranges (Dijkstra over
// terrain costs) and straight lines. Pure functions; nothing here changes game state.
import { tileAt } from './terrain.js';

export const DIRS4 = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export const DIRS8 = [
  ...DIRS4,
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

export const key = (x, y) => `${x},${y}`;

export function inBounds(map, x, y) {
  if (y < 0 || y >= map.rows.length) return false;
  return x >= 0 && x < map.rows[y].length;
}

export function dist(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

export function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

export function isAdjacent(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by)) === 1;
}

/** Bresenham line of sight: rocks stop it, everything else is seen over. */
export function hasLineOfSight(map, x0, y0, x1, y1) {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  let guard = 0;
  while (guard < 60) {
    guard += 1;
    if (x === x1 && y === y1) return true;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
    if (x === x1 && y === y1) return true;
    const tile = tileAt(map, x, y);
    // Rocks (and the edge of the world) stop a sight line; water never does.
    if (!tile || tile.name === 'Rock') return false;
  }
  return false;
}

/** Every tile reachable within `move` points of movement (including the start), with its cost. */
export function movementRange(map, x, y, move, blocked) {
  const range = new Map();
  range.set(key(x, y), { x, y, cost: 0, prev: null });
  const frontier = [{ x, y, cost: 0 }];
  while (frontier.length > 0) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    for (const [dx, dy] of DIRS4) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const tile = tileAt(map, nx, ny);
      if (!tile || !tile.passable) continue;
      if (blocked(nx, ny)) continue;
      const cost = cur.cost + tile.cost;
      if (cost > move) continue;
      const k = key(nx, ny);
      const known = range.get(k);
      if (known && known.cost <= cost) continue;
      range.set(k, { x: nx, y: ny, cost, prev: { x: cur.x, y: cur.y } });
      frontier.push({ x: nx, y: ny, cost });
    }
  }
  return range;
}

/** The path from a movementRange start to a tile, as a list of tiles after the start. */
export function pathTo(range, x, y) {
  const path = [];
  let cur = range.get(key(x, y));
  while (cur && cur.prev) {
    path.unshift({ x: cur.x, y: cur.y });
    cur = range.get(key(cur.prev.x, cur.prev.y));
  }
  return path;
}

/** The tiles from (x0,y0) to (x1,y1) along one of the eight straight directions, target included. */
export function lineTiles(x0, y0, x1, y1) {
  const dx = Math.sign(x1 - x0);
  const dy = Math.sign(y1 - y0);
  const tiles = [];
  let x = x0;
  let y = y0;
  while (x !== x1 || y !== y1) {
    x += dx;
    y += dy;
    tiles.push({ x, y });
    if (tiles.length > 12) break;
  }
  return tiles;
}
