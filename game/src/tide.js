// The tide front. The sea does not jump a whole ring at once: it eats the shore ring by
// ring, and each ring takes three steps (wet, shallows, deep) over three rounds. Rock and
// raised ground (coral, ruins, planks) stay dry, so the lamp is a real refuge. Every
// round after the first the coast changes, and the panel shows the arithmetic.
import { CHAR_TERRAIN } from './terrain.js';

// Ground the sea never takes: rock walls, and the raised refuges.
const DRY = new Set(['#', '^', 'r', 'w']);

// How deep a tile already is by its own map character.
const BASE_STAGE = { '.': 0, ',': 1, '~': 2, '=': 3, '"': 2, '^': 0, r: 0, w: 0, '#': 0 };

const STAGE_CHAR = [null, ',', '~', '='];

/**
 * The flood order: every passable tile the sea can reach, with the ring it sits on, the
 * ring being its distance from the nearest deep water. Pure, computed once per battle.
 */
export function buildTide(rows) {
  const h = rows.length;
  const w = rows[0].length;
  const ring = new Map();
  const queue = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (rows[y][x] === '=') {
        ring.set(`${x},${y}`, 0);
        queue.push([x, y]);
      }
    }
  }
  while (queue.length > 0) {
    const [x, y] = queue.shift();
    const r = ring.get(`${x},${y}`);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (ny < 0 || ny >= h || nx < 0 || nx >= w) continue;
      const key = `${nx},${ny}`;
      if (ring.has(key)) continue;
      if (DRY.has(rows[ny][nx])) continue;
      // The sea follows the passable shore: no crossing rock.
      if (!CHAR_TERRAIN[rows[ny][nx]]) continue;
      ring.set(key, r + 1);
      queue.push([nx, ny]);
    }
  }
  let maxRing = 0;
  for (const r of ring.values()) maxRing = Math.max(maxRing, r);
  return { ring, maxRing };
}

/** The stage a tile is at this round: 0 dry, 1 wet, 2 shallows, 3 deep. */
export function tideStage(tide, x, y, round) {
  const r = tide?.ring.get(`${x},${y}`);
  if (r === undefined) return 0;
  return Math.max(0, Math.min(3, round - 1 - r));
}

/** The character a tile shows this round: its map character, or the stage the sea reached. */
export function tideChar(tide, orig, x, y, round) {
  const base = BASE_STAGE[orig] ?? 0;
  const stage = Math.max(base, tideStage(tide, x, y, round));
  if (stage === base) return orig;
  return STAGE_CHAR[stage] ?? orig;
}

/** Where the sea's front is, and how much of the flood it has used, for the panels. */
export function tideSummary(tide, round) {
  const ring = Math.max(0, round - 1);
  return { ring: Math.min(ring, tide.maxRing), maxRing: tide.maxRing, stage: Math.min(3, Math.max(1, ring + 1)) };
}
