// The rules of a blow: hit chance with its named reasons, damage, status effects and
// drowning. Every function is pure: it reads the state and returns what would happen, and
// the battle decides whether it does. The same functions feed the preview, the enemy's
// plans and the real hit, so a preview can never lie.
import { tileAt, coverOnLine } from './terrain.js';
import { dist, hasLineOfSight, isAdjacent } from './grid.js';

export const TIDE_STEP = 4;

/** Is another ally of the attacker standing beside the target? That is a flank. */
export function isFlanked(unit, target, allies) {
  if (!allies) return false;
  return allies.some((a) => a.alive && a.id !== unit.id && a.team === unit.team && isAdjacent(a.x, a.y, target.x, target.y));
}

/** The little list of reasons behind a hit chance, for the tooltip and the preview. */
export function hitChance(unit, target, map, opts = {}) {
  const base = 80;
  const reasons = [{ label: 'Base', value: base }];
  let chance = base;
  const from = opts.from ?? unit;
  if (isFlanked(unit, target, opts.allies)) {
    chance += 10;
    reasons.push({ label: 'Flank', value: 10 });
  }
  const line = coverOnLine(map, from.x, from.y, target.x, target.y);
  if (line > 0) {
    const pen = Math.min(40, line * 10);
    chance -= pen;
    reasons.push({ label: 'Cover', value: -pen });
  }
  const here = tileAt(map, from.x, from.y);
  const there = tileAt(map, target.x, target.y);
  if (here && here.high && there && !there.high) {
    chance += 15;
    reasons.push({ label: 'High ground', value: 15 });
  } else if (there && there.high && here && !here.high) {
    chance -= 15;
    reasons.push({ label: 'Uphill', value: -15 });
  }
  if (target.soaked) {
    chance += 10;
    reasons.push({ label: 'Soaked', value: 10 });
  }
  if (target.clotted) {
    chance -= 10;
    reasons.push({ label: 'Clotted', value: -10 });
  }
  if (target.marked) {
    chance += 10;
    reasons.push({ label: 'Marked', value: 10 });
  }
  if (unit.blind) {
    chance -= 20;
    reasons.push({ label: 'Blinded', value: -20 });
  }
  if (dist(from.x, from.y, target.x, target.y) >= 3) {
    chance -= 10;
    reasons.push({ label: 'Range', value: -10 });
  }
  if (opts.bonus) {
    chance += opts.bonus;
    reasons.push({ label: opts.bonusLabel ?? 'Marked', value: opts.bonus });
  }
  if (opts.pen) {
    chance -= opts.pen;
    reasons.push({ label: opts.penLabel ?? 'Weighed', value: -opts.pen });
  }
  return { chance: Math.max(5, Math.min(100, chance)), reasons };
}

/** Damage before the roll: attack, defence, terrain, soak and height, each shown. */
export function damagePreview(unit, target, map, opts = {}) {
  const parts = [{ label: 'Attack', value: unit.atk }];
  let dmg = unit.atk;
  const there = tileAt(map, target.x, target.y);
  if (target.def > 0) {
    dmg -= target.def;
    parts.push({ label: 'Defence', value: -target.def });
  }
  if (there && there.high) {
    dmg -= 1;
    parts.push({ label: 'High ground', value: -1 });
  }
  if (target.soaked) {
    dmg += 3;
    parts.push({ label: 'Soaked', value: 3 });
  }
  if (target.ward) {
    const off = Math.min(dmg - 1, target.ward);
    dmg -= off;
    parts.push({ label: 'Ward', value: -off });
  }
  if (opts.mult) {
    dmg = Math.round(dmg * opts.mult);
    parts.push({ label: opts.multLabel ?? 'Bonus', value: `x${opts.mult}` });
  }
  if (opts.flat) {
    dmg += opts.flat;
    parts.push({ label: opts.flatLabel ?? 'Effect', value: opts.flat });
  }
  return { dmg: Math.max(1, dmg), parts };
}

/** A d100 roll under the chance: seeded from the battle's own sequence, so shots replay. */
export function roll(rng, chance) {
  return rng() * 100 < chance;
}

/** Can `unit` strike `target` with its basic attack? Range band and sight. */
export function canStrike(unit, target, map) {
  const d = dist(unit.x, unit.y, target.x, target.y);
  if (d < unit.rmin || d > unit.rmax) return false;
  if (d > 1 && !hasLineOfSight(map, unit.x, unit.y, target.x, target.y)) return false;
  return true;
}

/** The tile a pushed unit lands on: straight along the push first, even if it is water. */
export function findOpenTile(state, x, y, dirX, dirY, occupied) {
  const candidates = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      const tile = tileAt(state.map, nx, ny);
      if (!tile) continue;
      const isOcc = occupied(nx, ny);
      // Straight ahead wins: a shove into the sea is the point of a shove.
      const offDir = Math.abs(nx - (x + dirX)) + Math.abs(ny - (y + dirY));
      const score = offDir * 10 + (isOcc ? 100 : 0) + (tile.passable ? 1 : 0);
      candidates.push({ x: nx, y: ny, tile, isOcc, score });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  const best = candidates[0];
  if (!best || best.isOcc) return null;
  return best;
}

/** Is this tile water a unit would drown in if it ended there (deep water)? */
export function isDrowning(map, x, y) {
  const tile = tileAt(map, x, y);
  return !!tile && !tile.passable;
}

export function inRange(unit, x, y) {
  const d = dist(unit.x, unit.y, x, y);
  return d >= unit.rmin && d <= unit.rmax;
}

export function adjacentTo(unit, x, y) {
  return isAdjacent(unit.x, unit.y, x, y);
}
