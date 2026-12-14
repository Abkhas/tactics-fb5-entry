// What the drowned do on their turn. Each foe scores every reachable tile by what it can
// do from there (strike the weakest crew member, use a fitting ability, take the high
// ground, stay out of the sea), then takes the best. It plans with the same pure hit and
// damage functions the player's preview uses.
import { movementRange, pathTo, dist, hasLineOfSight } from './grid.js';
import { hitChance, damagePreview, canStrike } from './combat.js';
import { tileAt } from './terrain.js';
import { abilityByKey } from './units.js';

function occupiedBy(state, exclude) {
  return (x, y) => state.units.some((u) => u.alive && u.id !== exclude && u.x === x && u.y === y);
}

export function planEnemyTurn(state, foe) {
  const occ = occupiedBy(state, foe.id);
  const range = movementRange(state.map, foe.x, foe.y, foe.move, occ);
  const crew = state.units.filter((u) => u.alive && u.team === 'crew');
  let best = { score: -Infinity, tile: { x: foe.x, y: foe.y }, action: null, path: [] };

  for (const cell of range.values()) {
    const here = tileAt(state.map, cell.x, cell.y);
    let score = 0;
    if (!here || !here.passable) score -= 50;
    if (here && here.high) score += 3;
    if (here && here.wet) score -= foe.soaked ? 4 : 1;
    // A foe keeps its distance when it can shoot, and closes in when it must bite.
    const reach = foe.rmax;
    const near = crew
      .map((c) => ({ c, d: dist(cell.x, cell.y, c.x, c.y), visible: dist(cell.x, cell.y, c.x, c.y) <= 1 || hasLineOfSight(state.map, cell.x, cell.y, c.x, c.y) }))
      .filter((e) => e.d <= reach && e.visible);
    for (const e of near) {
      const { chance } = hitChance({ ...foe, x: cell.x, y: cell.y }, e.c, state.map, { allies: state.units });
      const { dmg } = damagePreview({ ...foe, x: cell.x, y: cell.y }, e.c, state.map, {});
      const kill = e.c.hp <= dmg ? 16 : 0;
      const low = e.c.hp <= e.c.maxHp * 0.4 ? 5 : 0;
      const value = chance * 0.35 + dmg * 1.2 + kill + low - e.c.hp * 0.18;
      if (value > score) score = value;
    }
    // Abilities: a priest mends the hurt, a brute slams, a champion uses its big move.
    for (const key2 of foe.cls.abilities) {
      const ab = abilityByKey(key2);
      if (!ab) continue;
      if ((foe.cooldowns[key2] ?? 0) > 0) continue;
      if (ab.target === 'ally' && key2 === 'healFoes') {
        const hurt = state.units.filter((u) => u.alive && u.team === 'foe' && u.hp < u.maxHp * 0.6 && dist(cell.x, cell.y, u.x, u.y) <= 2);
        if (hurt.length > 0) score = Math.max(score, 9 + (hurt[0].maxHp - hurt[0].hp) * 0.2);
      } else if (ab.target === 'foe') {
        const victims = crew.filter((c) => dist(cell.x, cell.y, c.x, c.y) <= ab.range && (dist(cell.x, cell.y, c.x, c.y) <= 1 || hasLineOfSight(state.map, cell.x, cell.y, c.x, c.y)));
        for (const c of victims) {
          const { chance } = hitChance({ ...foe, x: cell.x, y: cell.y }, c, state.map, { allies: state.units });
          const { dmg } = damagePreview({ ...foe, x: cell.x, y: cell.y }, c, state.map, { flat: key2 === 'slam' ? 3 : 0 });
          const value = chance * 0.3 + dmg * 1.4 + (c.hp <= dmg ? 14 : 0) + (key2 === 'echoWave' ? 4 : 0);
          if (value > score) score = value;
        }
      } else if (ab.target === 'tile' && key2 === 'summon') {
        if (freeTileNear(state, cell.x, cell.y, ab.range)) score = Math.max(score, 7);
      }
    }
    // Prefer not to stand alone in the open; packmates beside it cheer it up a little.
    const pack = state.units.filter((u) => u.alive && u.team === 'foe' && u.id !== foe.id && dist(cell.x, cell.y, u.x, u.y) <= 1).length;
    score += pack * 0.6;
    // With nothing to hit from here, close the distance: the drowned always come on.
    const nearest = crew.reduce((m, c) => Math.min(m, dist(cell.x, cell.y, c.x, c.y)), 99);
    score -= nearest * 0.45;
    if (score > best.score) best = { score, tile: cell, action: null, path: pathTo(range, cell.x, cell.y) };
  }

  // Now decide the action from the chosen tile.
  const s = best.tile;
  const at = { ...foe, x: s.x, y: s.y };
  const crewIn = crew.filter((c) => dist(s.x, s.y, c.x, c.y) <= foe.rmax && (dist(s.x, s.y, c.x, c.y) <= 1 || hasLineOfSight(state.map, s.x, s.y, c.x, c.y)));
  if (crewIn.length > 0) {
    crewIn.sort((a, b) => scoreTarget(at, b, state) - scoreTarget(at, a, state));
    best.action = { kind: 'attack', targetId: crewIn[0].id };
  }
  for (const key2 of foe.cls.abilities) {
    const ab = abilityByKey(key2);
    if (!ab) continue;
    if ((foe.cooldowns[key2] ?? 0) > 0) continue;
    if (ab.target === 'foe') {
      const victims = crew.filter((c) => dist(s.x, s.y, c.x, c.y) <= ab.range && (dist(s.x, s.y, c.x, c.y) <= 1 || hasLineOfSight(state.map, s.x, s.y, c.x, c.y)));
      if (victims.length > 0) {
        victims.sort((a, b) => scoreTarget(at, b, state) - scoreTarget(at, a, state));
        const v = victims[0];
        const base = best.action?.kind === 'attack' ? scoreTarget(at, state.units.find((u) => u.id === best.action.targetId), state) : 0;
        if (scoreTarget(at, v, state) + (key2 === 'echoWave' ? 3 : 2) >= base) best.action = { kind: 'ability', key: key2, x: v.x, y: v.y };
      }
    } else if (ab.target === 'ally' && key2 === 'healFoes') {
      const hurt = state.units.filter((u) => u.alive && u.team === 'foe' && u.hp < u.maxHp * 0.7 && dist(s.x, s.y, u.x, u.y) <= 2);
      if (hurt.length > 0) best.action = { kind: 'ability', key: key2, x: hurt[0].x, y: hurt[0].y };
    } else if (ab.target === 'tile' && key2 === 'summon') {
      const free = freeTileNear(state, s.x, s.y, ab.range);
      if (free && state.units.filter((u) => u.alive && u.team === 'foe').length < 6) best.action = { kind: 'ability', key: key2, x: free.x, y: free.y };
    }
  }
  if (!best.action && best.path.length === 0) {
    // Nothing to do from here: amble toward the nearest crew member so the turn still reads.
    const target = crew.sort((a, b) => dist(foe.x, foe.y, a.x, a.y) - dist(foe.x, foe.y, b.x, b.y))[0];
    if (target) {
      const toward = [...range.values()]
        .filter((c) => c.x !== foe.x || c.y !== foe.y)
        .sort((a, b) => dist(a.x, a.y, target.x, target.y) - dist(b.x, b.y, target.x, target.y))[0];
      if (toward) best = { score: 0, tile: toward, action: null, path: pathTo(range, toward.x, toward.y) };
    }
  }
  return best;
}

function scoreTarget(at, target, state) {
  if (!target) return -Infinity;
  const { chance } = hitChance(at, target, state.map, {});
  const { dmg } = damagePreview(at, target, state.map, {});
  return chance * 0.3 + dmg * 1.3 + (target.hp <= dmg ? 15 : 0) - target.hp * 0.2;
}

function freeTileNear(state, x, y, range) {
  for (let r = 1; r <= range; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        const nx = x + dx;
        const ny = y + dy;
        const t = tileAt(state.map, nx, ny);
        if (!t || !t.passable) continue;
        if (state.units.some((u) => u.alive && u.x === nx && u.y === ny)) continue;
        return { x: nx, y: ny };
      }
    }
  }
  return null;
}
