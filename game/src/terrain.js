// Terrain kinds and their rules. A map is a list of rows of characters; this file turns
// each character into a tile and answers the questions the rules ask about it.
export const TERRAIN = {
  // key        name          passable  cost  cover  high  effect
  sand: { name: 'Sand', passable: true, cost: 1, cover: 0, high: false, wet: false, note: 'Open ground.' },
  wet: { name: 'Wet sand', passable: true, cost: 1, cover: 0, high: false, wet: true, note: 'Soaks whoever ends a move on it.' },
  shallow: { name: 'Shallows', passable: true, cost: 2, cover: 0, high: false, wet: true, note: 'Slow going, and soaking.' },
  deep: { name: 'Deep water', passable: false, cost: 0, cover: 0, high: false, wet: true, note: 'No footing. Drowning ends a unit.' },
  rock: { name: 'Rock', passable: false, cost: 0, cover: 0, high: false, wet: false, note: 'Blocks movement and sight.' },
  coral: { name: 'Coral rise', passable: true, cost: 2, cover: 1, high: true, wet: false, note: 'High ground: +15% to hit, and foes below strike worse.' },
  ruin: { name: 'Ruin', passable: true, cost: 1, cover: 2, high: false, wet: false, note: 'Half cover: -20% to hit for shots crossing it.' },
  wood: { name: 'Planks', passable: true, cost: 1, cover: 0, high: false, wet: false, note: 'Old boards over the sea.' },
  foam: { name: 'Surf', passable: true, cost: 1, cover: 0, high: false, wet: true, note: 'The tide line. Soaking, and the first to drown.' },
};

// Map characters. Uppercase marks where the tide can still rise: every foam tile climbs
// to shallow, shallow to deep, deep to deep, every TIDE_STEP rounds.
export const CHAR_TERRAIN = {
  '.': 'sand',
  ',': 'wet',
  '~': 'shallow',
  '=': 'deep',
  '#': 'rock',
  '^': 'coral',
  'r': 'ruin',
  'w': 'wood',
  '"': 'foam',
};

export function tileAt(map, x, y) {
  if (y < 0 || y >= map.rows.length) return null;
  const row = map.rows[y];
  if (x < 0 || x >= row.length) return null;
  return TERRAIN[CHAR_TERRAIN[row[x]] ?? 'sand'];
}

export function charAt(map, x, y) {
  if (y < 0 || y >= map.rows.length) return null;
  const row = map.rows[y];
  if (x < 0 || x >= row.length) return null;
  return row[x];
}

/** How much a shot loses crossing from (x0,y0) to the target: ruin cover on the line, and the target's own tile. */
export function coverOnLine(map, x0, y0, x1, y1) {
  let cover = 0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  let steps = 0;
  while (steps < 40) {
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
    steps += 1;
    if (x === x1 && y === y1) break;
    const tile = tileAt(map, x, y);
    if (tile) cover += tile.cover;
  }
  const target = tileAt(map, x1, y1);
  if (target) cover += target.cover;
  return cover;
}
