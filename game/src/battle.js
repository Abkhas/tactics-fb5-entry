// The battle engine: one encounter's state, the round flow (your crew act in any order,
// then the drowned), movement, attacks, abilities, pushes, drowning, the rising tide and
// the win or loss. It is pure state: it never touches the canvas. The renderer reads it,
// the AI plans moves from it, and the shots play it forward.
import { CLASSES, ABILITIES, abilityByKey } from './units.js';
import { MAPS } from './maps.js';
import { TERRAIN, CHAR_TERRAIN, tileAt } from './terrain.js';
import { movementRange, pathTo, key, dist, hasLineOfSight } from './grid.js';
import { hitChance, damagePreview, roll, canStrike, findOpenTile, TIDE_STEP } from './combat.js';
import { buildTide, tideChar, tideStage } from './tide.js';
import { makeRng } from './rng.js';
import { planEnemyTurn } from './ai.js';

let uid = 1;

function makeUnit(kind, team, x, y) {
  const cls = CLASSES[kind];
  return {
    id: `${team === 'crew' ? 'c' : 'f'}${uid++}`,
    kind,
    cls,
    team,
    x,
    y,
    visX: x,
    visY: y,
    hp: cls.maxHp,
    maxHp: cls.maxHp,
    atk: cls.atk,
    def: cls.def,
    move: cls.move,
    rmin: cls.rmin,
    rmax: cls.rmax,
    soaked: 0,
    clotted: 0,
    guard: 0,
    ward: 0,
    rooted: 0,
    marked: 0,
    blind: 0,
    cooldowns: {},
    idle: 0,
    alive: true,
    spent: false,
    acted: false,
    facing: team === 'crew' ? 1 : -1,
    bob: Math.random() * Math.PI * 2,
  };
}

export function createBattle(index, seed = 1, roster = null) {
  const enc = MAPS[index];
  const crew = roster ?? enc.player.map(([kind]) => kind);
  const state = {
    index,
    enc,
    map: { rows: enc.rows.map((row) => row.split('')) },
    units: [],
    round: 1,
    phase: 'crew',
    selected: null,
    moveRange: null,
    movedFrom: null,
    events: [],
    log: [],
    rng: makeRng(seed * 7919 + index * 131 + 17),
    result: null,
    busy: 0,
    enemyQueue: [],
    wavesDone: [],
    tideRises: 0,
    tide: buildTide(enc.rows),
    tideReport: null,
    statistics: { rounds: 0, dealt: 0, taken: 0, lost: 0, kills: 0 },
  };
  enc.player.forEach(([, x, y], n) => state.units.push(makeUnit(crew[n % crew.length], 'crew', x, y)));
  for (const [kind, x, y] of enc.foes) state.units.push(makeUnit(kind, 'foe', x, y));
  pushLog(state, `${enc.name}: ${enc.briefing}`, 'plain');
  return state;
}

// ---- small queries ----

export const aliveUnits = (state, team) => state.units.filter((u) => u.alive && (!team || u.team === team));

export function unitAt(state, x, y) {
  return state.units.find((u) => u.alive && u.x === x && u.y === y) ?? null;
}

export function tile(state, x, y) {
  return tileAt(state.map, x, y);
}

export function charTile(state, x, y) {
  if (y < 0 || y >= state.map.rows.length) return null;
  const row = state.map.rows[y];
  if (x < 0 || x >= row.length) return null;
  return row[x];
}

function occupied(state) {
  return (x, y) => !!unitAt(state, x, y);
}

export function moveRangeFor(state, unit) {
  if (!unit || !unit.alive || unit.rooted > 0) return new Map();
  const occ = occupied(state);
  return movementRange(state.map, unit.x, unit.y, unit.move, (x, y) => occ(x, y) && !(x === unit.x && y === unit.y));
}

// ---- events ----

function emit(state, event) {
  state.events.push(event);
}

export function pushLog(state, text, tone = 'plain') {
  state.log.push({ text, tone, round: state.round });
  if (state.log.length > 60) state.log.shift();
}

// ---- flow ----

export function beginCrewPhase(state) {
  if (state.result) return;
  state.phase = 'crew';
  state.selected = null;
  state.moveRange = null;
  state.movedFrom = null;
  for (const u of aliveUnits(state, 'crew')) {
    u.spent = false;
    u.acted = false;
    u.movedThisTurn = false;
  }
  emit(state, { t: 'round', round: state.round });
  pushLog(state, `Round ${state.round}: your move.`, 'round');
  if (state.round > 1) riseTide(state);
  spawnWaves(state);
  checkEnd(state);
}

export function beginFoePhase(state) {
  if (state.result) return;
  state.phase = 'foe';
  state.selected = null;
  state.moveRange = null;
  state.movedFrom = null;
  for (const u of aliveUnits(state, 'foe')) {
    u.spent = false;
    u.acted = false;
    u.movedThisTurn = false;
  }
  state.enemyQueue = aliveUnits(state, 'foe').map((u) => u.id);
  state.busy = 0.35;
  pushLog(state, 'The drowned move.', 'foe');
}

export function endCrewTurn(state) {
  if (state.phase !== 'crew' || state.result) return;
  if (state.selected) finishUnit(state, state.units.find((u) => u.id === state.selected));
  beginFoePhase(state);
}

export function endRound(state) {
  if (state.result) return;
  state.round += 1;
  for (const u of state.units) {
    for (const k of Object.keys(u.cooldowns)) u.cooldowns[k] = Math.max(0, u.cooldowns[k] - 1);
  }
  for (const u of state.units) tickStatuses(state, u);
  state.statistics.rounds = state.round - 1;
  beginCrewPhase(state);
}

function finishUnit(state, unit) {
  if (unit) {
    unit.spent = true;
    unit.acted = true;
  }
  state.selected = null;
  state.moveRange = null;
  state.movedFrom = null;
  if (state.phase === 'crew' && aliveUnits(state, 'crew').every((u) => u.spent)) beginFoePhase(state);
  else if (state.phase === 'crew' && !state.result) {
    // Hand the turn to the next crew member still waiting, so the player never
    // has to click twice to keep going.
    const next = aliveUnits(state, 'crew').find((u) => !u.spent);
    if (next) selectUnit(state, next.id);
  }
}

export function waitUnit(state, unit) {
  if (!unit || unit.spent) return;
  pushLog(state, `${unit.cls.name} holds position.`, 'plain');
  finishUnit(state, unit);
}

export function selectUnit(state, id) {
  if (state.phase !== 'crew' || state.result) return;
  const unit = state.units.find((u) => u.id === id);
  if (!unit || !unit.alive || unit.team !== 'crew' || unit.spent) return;
  state.selected = id;
  state.movedFrom = null;
  state.moveRange = moveRangeFor(state, unit);
}

export function deselect(state) {
  state.selected = null;
  state.moveRange = null;
  state.movedFrom = null;
}

// ---- movement ----

export function moveUnitTo(state, unit, x, y) {
  if (!unit || unit.spent || unit.movedThisTurn) return false;
  const range = state.moveRange ?? moveRangeFor(state, unit);
  if (!range.has(key(x, y))) return false;
  if (unitAt(state, x, y)) return false;
  const path = pathTo(range, x, y);
  const from = { x: unit.x, y: unit.y };
  state.movedFrom = from;
  unit.movedThisTurn = true;
  const step = path.length > 0 ? path[0] : { x, y };
  unit.x = x;
  unit.y = y;
  unit.facing = x >= from.x ? 1 : -1;
  emit(state, { t: 'walk', from, to: { x, y }, path, unitId: unit.id });
  const landed = tileAt(state.map, x, y);
  if (landed && landed.wet && !unit.soaked) {
    unit.soaked = 2;
    emit(state, { t: 'status', x, y, label: 'Soaked' });
    pushLog(state, `${unit.cls.name} is soaked by the water.`, 'plain');
  }
  state.moveRange = null;
  state.movedFrom = from;
  void step;
  return true;
}

export function undoMove(state, unit) {
  if (!unit || !state.movedFrom || unit.acted) return;
  const back = state.movedFrom;
  unit.x = back.x;
  unit.y = back.y;
  unit.movedThisTurn = false;
  state.movedFrom = null;
  state.moveRange = moveRangeFor(state, unit);
  emit(state, { t: 'walk', from: { x: unit.x, y: unit.y }, to: back, path: [], unitId: unit.id });
}

// ---- targeting ----

export function basicTargets(state, unit) {
  if (!unit) return [];
  return aliveUnits(state, unit.team === 'crew' ? 'foe' : 'crew').filter((f) => canStrike(unit, f, state.map));
}

export function abilityTargets(state, unit, abilityKey) {
  if (!unit) return [];
  const ab = abilityByKey(abilityKey);
  if (!ab) return [];
  const out = [];
  if (ab.target === 'self') return [{ x: unit.x, y: unit.y }];
  const friends = ab.target === 'ally' ? aliveUnits(state, unit.team) : aliveUnits(state, unit.team === 'crew' ? 'foe' : 'crew');
  for (const other of friends) {
    if (other.id === unit.id && ab.target !== 'ally') continue;
    if (dist(unit.x, unit.y, other.x, other.y) <= ab.range && (dist(unit.x, unit.y, other.x, other.y) <= 1 || hasLineOfSight(state.map, unit.x, unit.y, other.x, other.y))) {
      out.push({ x: other.x, y: other.y, unit: other });
    }
  }
  if (ab.target === 'tile') {
    for (const u of state.units) void u;
    for (let y = 0; y < state.map.rows.length; y += 1) {
      for (let x = 0; x < state.map.rows[0].length; x += 1) {
        const tile0 = tileAt(state.map, x, y);
        if (!tile0 || !tile0.passable || unitAt(state, x, y)) continue;
        if (dist(unit.x, unit.y, x, y) <= ab.range && (dist(unit.x, unit.y, x, y) <= 1 || hasLineOfSight(state.map, unit.x, unit.y, x, y))) out.push({ x, y });
      }
    }
  }
  return out;
}

// ---- attacks and abilities ----

function strike(state, attacker, target, opts = {}) {
  const { chance, reasons } = hitChance(attacker, target, state.map, { ...opts, allies: state.units });
  const { dmg, parts } = damagePreview(attacker, target, state.map, opts);
  emit(state, { t: 'swing', from: { x: attacker.x, y: attacker.y }, to: { x: target.x, y: target.y }, color: attacker.cls.color, kind: opts.kind ?? 'melee' });
  const hit = roll(state.rng, chance);
  if (!hit) {
    emit(state, { t: 'miss', x: target.x, y: target.y });
    pushLog(state, `${attacker.cls.name} misses ${target.cls.name} (${chance}%).`, 'plain');
    return { hit: false, chance, reasons, dmg: 0, parts };
  }
  const crit = state.rng() < 0.08;
  const final = crit ? Math.round(dmg * 1.5) : dmg;
  target.hp -= final;
  if (attacker.team === 'crew') state.statistics.dealt += final;
  else state.statistics.taken += final;
  emit(state, { t: 'hit', x: target.x, y: target.y, amount: final, crit });
  const extra = [];
  if (opts.soak) {
    target.soaked = Math.max(target.soaked, 2);
    extra.push('Soaked');
    emit(state, { t: 'status', x: target.x, y: target.y, label: 'Soaked' });
  }
  if (opts.clot) {
    target.clotted = Math.max(target.clotted, 2);
    extra.push('Clotted');
  }
  pushLog(state, `${attacker.cls.name} hits ${target.cls.name} for ${final}${crit ? ' (critical)' : ''}${extra.length ? `, ${extra.join(', ').toLowerCase()}` : ''}.`, attacker.team === 'crew' ? 'good' : 'bad');
  if (target.hp <= 0) killUnit(state, target);
  state.statistics.rounds = state.round - 1;
  checkEnd(state);
  return { hit: true, crit, chance, reasons, dmg: final, parts };
}

function killUnit(state, unit) {
  unit.alive = false;
  unit.hp = 0;
  emit(state, { t: 'die', x: unit.x, y: unit.y, color: unit.cls.color, team: unit.team });
  pushLog(state, `${unit.cls.name} falls.`, unit.team === 'crew' ? 'bad' : 'good');
  if (unit.team === 'crew') state.statistics.lost += 1;
  else state.statistics.kills += 1;
  if (state.selected === unit.id) state.selected = null;
}

export function attack(state, attacker, targetId) {
  const target = state.units.find((u) => u.id === targetId);
  if (!target || !target.alive) return null;
  if (!canStrike(attacker, target, state.map) && !attacker.flags?.anyRange) return null;
  const res = strike(state, attacker, target, { kind: 'melee' });
  if (state.phase === 'crew') finishUnit(state, attacker);
  return res;
}

export function useAbility(state, unit, abilityKey, x, y) {
  const ab = abilityByKey(abilityKey);
  if (!ab) return null;
  if ((unit.cooldowns[abilityKey] ?? 0) > 0) return null;
  const targets = abilityTargets(state, unit, abilityKey);
  const ok = targets.some((t) => t.x === x && t.y === y);
  if (!ok) return null;
  const target = unitAt(state, x, y);
  let res = { ok: true };
  switch (abilityKey) {
    case 'guard':
      unit.guard = 2;
      for (const ally of aliveUnits(state, 'crew')) {
        if (dist(unit.x, unit.y, ally.x, ally.y) <= 1) ally.guard = 2;
      }
      emit(state, { t: 'shield', x: unit.x, y: unit.y });
      pushLog(state, 'The Warden anchors the line.', 'good');
      break;
    case 'reel': {
      if (target) {
        const dx = Math.sign(unit.x - target.x);
        const dy = Math.sign(unit.y - target.y);
        for (let i = 0; i < 2; i += 1) {
          const nx = target.x + dx;
          const ny = target.y + dy;
          if (unitAt(state, nx, ny)) break;
          const t0 = tileAt(state.map, nx, ny);
          if (!t0 || !t0.passable) break;
          target.x = nx;
          target.y = ny;
          emit(state, { t: 'push', from: { x: nx - dx, y: ny - dy }, to: { x: nx, y: ny } });
        }
        target.soaked = Math.max(target.soaked, 2);
        emit(state, { t: 'rope', from: { x: unit.x, y: unit.y }, to: { x: target.x, y: target.y } });
        pushLog(state, `The Harpooner reels in the ${target.cls.name}.`, 'good');
        strike(state, unit, target, { kind: 'ranged', flat: 2, flatLabel: 'Hook' });
      }
      break;
    }
    case 'chain': {
      if (target) {
        strike(state, unit, target, { kind: 'bolt', mult: target.soaked ? 2 : 1, multLabel: 'Soaked' });
        const near = aliveUnits(state, 'foe').filter((f) => f.id !== target.id && f.alive && dist(target.x, target.y, f.x, f.y) <= 2).sort((a, b) => a.hp - b.hp)[0];
        if (near) strike(state, unit, near, { kind: 'bolt', mult: near.soaked ? 2 : 1, multLabel: 'Soaked' });
      }
      break;
    }
    case 'mend':
      if (target) {
        const amt = Math.min(10, target.maxHp - target.hp);
        target.hp += amt;
        emit(state, { t: 'heal', x: target.x, y: target.y, amount: amt });
        pushLog(state, `The Mender mends ${target.cls.name} for ${amt}.`, 'good');
      }
      break;
    case 'salt':
      if (target) {
        target.soaked = 0;
        target.clotted = 0;
        emit(state, { t: 'heal', x: target.x, y: target.y, amount: 0 });
        pushLog(state, `Salt clears ${target.cls.name}.`, 'good');
      }
      break;
    case 'bolt':
      if (target) strike(state, unit, target, { kind: 'bolt' });
      break;
    case 'healFoes': {
      const ally = aliveUnits(state, 'foe').filter((f) => f.hp < f.maxHp && dist(unit.x, unit.y, f.x, f.y) <= 2).sort((a, b) => a.hp - b.hp)[0];
      if (ally) {
        ally.hp = Math.min(ally.maxHp, ally.hp + 8);
        emit(state, { t: 'heal', x: ally.x, y: ally.y, amount: 8 });
        pushLog(state, `The Tide Priest mends the ${ally.cls.name}.`, 'bad');
      }
      break;
    }
    case 'slam':
      if (target) {
        strike(state, unit, target, { kind: 'melee', flat: 3, flatLabel: 'Slam' });
        if (target.alive) pushUnit(state, target, Math.sign(target.x - unit.x) || 1, Math.sign(target.y - unit.y));
      }
      break;
    case 'echoWave':
      if (target) {
        for (const f of aliveUnits(state, 'crew')) {
          if (dist(f.x, f.y, target.x, target.y) <= 1) strike(state, unit, f, { kind: 'wave', soak: true });
        }
      }
      break;
    case 'summon': {
      const hound = makeUnit('hound', 'foe', x, y);
      state.units.push(hound);
      emit(state, { t: 'spawn', x, y });
      pushLog(state, 'The Echo calls a Brine Hound from the sea.', 'bad');
      break;
    }
    case 'keeperBeam': {
      const line = beamFirstTarget(state, unit, x, y);
      if (line) strike(state, unit, line, { kind: 'beam' });
      break;
    }
    case 'keeperPull':
      if (target) {
        const dx = Math.sign(unit.x - target.x);
        const dy = Math.sign(unit.y - target.y);
        const nx = target.x + dx;
        const ny = target.y + dy;
        const t0 = tileAt(state.map, nx, ny);
        if (t0 && t0.passable && !unitAt(state, nx, ny)) {
          emit(state, { t: 'push', from: { x: target.x, y: target.y }, to: { x: nx, y: ny } });
          target.x = nx;
          target.y = ny;
        }
        target.soaked = Math.max(target.soaked, 2);
        strike(state, unit, target, { kind: 'wave' });
      }
      break;
    default:
      applyFx(state, unit, ab, x, y);
      break;
  }
  if (ab.cd) unit.cooldowns[abilityKey] = ab.cd;
  if (state.phase === 'crew') finishUnit(state, unit);
  return res;
}

function beamFirstTarget(state, unit, x, y) {
  const dx = Math.sign(x - unit.x);
  const dy = Math.sign(y - unit.y);
  let cx = unit.x;
  let cy = unit.y;
  for (let i = 0; i < 5; i += 1) {
    cx += dx;
    cy += dy;
    const hit = unitAt(state, cx, cy);
    if (hit) return hit;
    const t0 = tileAt(state.map, cx, cy);
    if (!t0) return null;
  }
  return null;
}

export function pushUnit(state, unit, dx, dy) {
  if (unit.guard > 0) {
    // Anchored: the shove loses most of its force. Still moved, just barely.
    dx = Math.sign(dx);
    dy = Math.sign(dy);
    if (dx !== 0 && dy !== 0) dy = 0;
    emit(state, { t: 'shield', x: unit.x, y: unit.y });
  }
  const spot = findOpenTile(state, unit.x, unit.y, dx, dy, (x, y) => !!unitAt(state, x, y));
  if (!spot) return false;
  const from = { x: unit.x, y: unit.y };
  unit.x = spot.x;
  unit.y = spot.y;
  emit(state, { t: 'push', from, to: { x: spot.x, y: spot.y } });
  if (!spot.tile.passable) {
    drown(state, unit);
  } else if (spot.tile.wet) {
    unit.soaked = Math.max(unit.soaked, 2);
    emit(state, { t: 'status', x: unit.x, y: unit.y, label: 'Soaked' });
  }
  return true;
}

function drown(state, unit) {
  emit(state, { t: 'splash', x: unit.x, y: unit.y });
  pushLog(state, `${unit.cls.name} is lost to the deep water.`, unit.team === 'crew' ? 'bad' : 'good');
  killUnit(state, unit);
}

// ---- statuses ----

export function tickStatuses(state, unit) {
  if (unit.soaked > 0) unit.soaked -= 1;
  if (unit.clotted > 0) unit.clotted -= 1;
  if (unit.guard > 0) unit.guard -= 1;
  if (unit.ward > 0) unit.ward -= 1;
  if (unit.rooted > 0) unit.rooted -= 1;
  if (unit.marked > 0) unit.marked -= 1;
  if (unit.blind > 0) unit.blind -= 1;
}

function healUnit(state, unit, n) {
  const amt = Math.min(n, unit.maxHp - unit.hp);
  if (amt <= 0) return;
  unit.hp += amt;
  emit(state, { t: 'heal', x: unit.x, y: unit.y, amount: amt });
}

function markStatus(unit, key, n) {
  unit[key] = Math.max(unit[key] ?? 0, n);
}

/**
 * The generic ability runner: an ability's fx list, applied in order. One code path for the
 * fifty-one data-driven skills, so a new skill is a new entry in units.js, not new code.
 */
function applyFx(state, unit, ab, x, y) {
  const target = unitAt(state, x, y);
  const foes = unit.team === 'crew' ? 'foe' : 'crew';
  const friends = unit.team;
  for (const fx of ab.fx ?? []) {
    switch (fx.kind) {
      case 'strike': {
        if (fx.radius) {
          for (const f of aliveUnits(state, foes)) {
            if (dist(f.x, f.y, x, y) <= fx.radius) strike(state, unit, f, { kind: 'bolt', mult: fx.mult ?? 1, soak: fx.soak, clot: fx.clot });
          }
        } else if (target && target.team === foes) {
          strike(state, unit, target, { kind: ab.range >= 2 ? 'bolt' : 'melee', mult: fx.mult ?? 1, flat: fx.flat ?? 0, soak: fx.soak, clot: fx.clot });
          if (target.alive && fx.push) pushUnit(state, target, Math.sign(target.x - unit.x) || 1, Math.sign(target.y - unit.y));
        }
        break;
      }
      case 'heal': {
        if (fx.radius) {
          for (const a of aliveUnits(state, friends)) if (dist(a.x, a.y, x, y) <= fx.radius) healUnit(state, a, fx.n);
        } else if (target && target.team === friends) healUnit(state, target, fx.n);
        break;
      }
      case 'guard':
        if (target) markStatus(target, 'guard', fx.n);
        break;
      case 'ward':
        if (target) markStatus(target, 'ward', fx.n);
        break;
      case 'root': {
        if (fx.radius) {
          for (const f of aliveUnits(state, foes)) if (dist(f.x, f.y, x, y) <= fx.radius) markStatus(f, 'rooted', fx.n);
        } else if (target && target.team === foes) markStatus(target, 'rooted', fx.n);
        break;
      }
      case 'mark': {
        if (fx.radius) {
          for (const f of aliveUnits(state, foes)) if (dist(f.x, f.y, x, y) <= fx.radius) markStatus(f, 'marked', fx.n);
        } else if (target && target.team === foes) markStatus(target, 'marked', fx.n);
        break;
      }
      case 'blind': {
        if (fx.radius) {
          for (const f of aliveUnits(state, foes)) if (dist(f.x, f.y, x, y) <= fx.radius) markStatus(f, 'blind', fx.n);
        } else if (target && target.team === foes) markStatus(target, 'blind', fx.n);
        break;
      }
      case 'soak':
        for (const f of aliveUnits(state, foes)) if (dist(f.x, f.y, x, y) <= (fx.radius ?? 0)) markStatus(f, 'soaked', fx.n);
        break;
      case 'cleanse':
        if (target) {
          target.soaked = 0;
          target.clotted = 0;
          target.marked = 0;
          target.blind = 0;
          target.rooted = 0;
        }
        break;
      case 'push':
        if (target) pushUnit(state, target, Math.sign(target.x - unit.x) || 1, Math.sign(target.y - unit.y));
        break;
      case 'pull': {
        if (!target) break;
        const dx = Math.sign(unit.x - target.x);
        const dy = Math.sign(unit.y - target.y);
        for (let i = 0; i < (fx.n ?? 1); i += 1) {
          const nx = target.x + dx;
          const ny = target.y + dy;
          if (unitAt(state, nx, ny)) break;
          const t0 = tileAt(state.map, nx, ny);
          if (!t0 || !t0.passable) break;
          emit(state, { t: 'push', from: { x: target.x, y: target.y }, to: { x: nx, y: ny } });
          target.x = nx;
          target.y = ny;
        }
        break;
      }
      case 'blink': {
        const t0 = tileAt(state.map, x, y);
        if (!t0 || !t0.passable || unitAt(state, x, y) || (x === unit.x && y === unit.y)) break;
        const from = { x: unit.x, y: unit.y };
        emit(state, { t: 'walk', from, to: { x, y }, path: [], unitId: unit.id });
        unit.x = x;
        unit.y = y;
        unit.facing = x >= from.x ? 1 : -1;
        if (t0.wet) unit.soaked = Math.max(unit.soaked, 2);
        if (fx.ward) markStatus(unit, 'ward', fx.ward);
        break;
      }
      default:
        break;
    }
  }
}

// ---- tide and waves ----

export const TIDE_MAX_RISES = 3;

/**
 * One round of tide: the sea's front moves one ring, so every wet tile at that ring steps
 * wet -> shallows -> deep. The map is rebuilt from the encounter's own rows plus the
 * round number, so the arithmetic is exact and the panel can show it. Units in the way
 * are soaked, washed uphill, or drowned.
 */
export function riseTide(state) {
  state.tideRises += 1;
  const report = { round: state.round, toWet: 0, toShallow: 0, toDeep: 0, deep: 0, total: 0, front: 0 };
  for (let y = 0; y < state.map.rows.length; y += 1) {
    for (let x = 0; x < state.map.rows[0].length; x += 1) {
      const orig = state.enc.rows[y][x];
      const next = tideChar(state.tide, orig, x, y, state.round);
      const now = state.map.rows[y][x];
      if (next === now) continue;
      state.map.rows[y][x] = next;
      if (next === '=') report.toDeep += 1;
      else if (next === '~') report.toShallow += 1;
      else if (next === ',') report.toWet += 1;
    }
  }
  for (const row of state.map.rows) for (const ch of row) if (ch === '=') report.deep += 1;
  report.total = state.tide.ring.size;
  report.front = Math.min(state.tide.maxRing, state.round - 1);
  state.tideReport = report;
  const changed = report.toWet + report.toShallow + report.toDeep;
  if (changed > 0) {
    const full = state.round - 1 > state.tide.maxRing;
    pushLog(state, full ? 'The tide is full: the sea holds its line.' : `The tide: ring ${report.front} takes ${changed} tiles (${report.toWet} wet, ${report.toShallow} shallows, ${report.toDeep} deep).`, 'round');
  }
  emit(state, { t: 'tide' });
  for (const unit of aliveUnits(state)) {
    const t0 = tileAt(state.map, unit.x, unit.y);
    if (t0 && !t0.passable) {
      const spot = findOpenTile(state, unit.x, unit.y, 0, 0, (x, y) => !!unitAt(state, x, y));
      if (spot) {
        emit(state, { t: 'push', from: { x: unit.x, y: unit.y }, to: { x: spot.x, y: spot.y } });
        unit.x = spot.x;
        unit.y = spot.y;
        unit.soaked = Math.max(unit.soaked, 2);
        emit(state, { t: 'status', x: unit.x, y: unit.y, label: 'Washed' });
      } else {
        drown(state, unit);
      }
    } else if (t0 && t0.wet) {
      unit.soaked = Math.max(unit.soaked, 2);
    }
  }
}

export function spawnWaves(state) {
  for (const wave of state.enc.waves ?? []) {
    if (wave.round !== state.round || state.wavesDone.includes(wave.round)) continue;
    state.wavesDone.push(wave.round);
    for (const [kind, x, y] of wave.foes) {
      let spot = null;
      if (!unitAt(state, x, y) && tileAt(state.map, x, y)?.passable) spot = { x, y };
      else {
        const found = findOpenTile(state, x, y, 0, 0, (px, py) => !!unitAt(state, px, py));
        if (found && found.tile.passable) spot = { x: found.x, y: found.y };
      }
      if (!spot) continue;
      state.units.push(makeUnit(kind, 'foe', spot.x, spot.y));
      emit(state, { t: 'spawn', x: spot.x, y: spot.y });
      pushLog(state, `The sea sends a ${CLASSES[kind].name}.`, 'bad');
    }
  }
}

// ---- win and loss ----

export function checkEnd(state) {
  if (state.result) return;
  if (aliveUnits(state, 'crew').length === 0) {
    state.result = 'lost';
    state.phase = 'over';
    emit(state, { t: 'lose' });
    pushLog(state, 'The crew is lost. The light goes out.', 'bad');
  } else if (aliveUnits(state, 'foe').length === 0) {
    state.result = 'won';
    state.phase = 'over';
    emit(state, { t: 'win' });
    pushLog(state, 'The drowned are cleared. The light holds.', 'good');
  }
}

// ---- the enemy phase, advanced by time ----

export function updateBattle(state, dt) {
  if (state.result) return;
  if (state.phase === 'foe') {
    state.busy -= dt;
    if (state.busy > 0) return;
    if (state.enemyQueue.length === 0) {
      endRound(state);
      return;
    }
    const id = state.enemyQueue.shift();
    const foe = state.units.find((u) => u.id === id);
    if (!foe || !foe.alive) {
      state.busy = 0.05;
      return;
    }
    const plan = planEnemyTurn(state, foe);
    // Idle means no progress: a foe that only paces about, out of reach of the crew,
    // still counts down to sinking, so a split map can never deadlock a battle.
    const before = nearestCrewDist(state, foe);
    runPlan(state, foe, plan);
    const after = nearestCrewDist(state, foe);
    const didSomething = plan && (plan.action || after < before);
    if (didSomething) foe.idle = 0;
    else foe.idle += 1;
    if (foe.idle >= 4 && foe.cls.role !== 'Champion') {
      // A drowned thing with no way to reach the living sinks back into the sea.
      // Champions never give up: they are the reason the crew came.
      emit(state, { t: 'splash', x: foe.x, y: foe.y });
      pushLog(state, `The ${foe.cls.name} sinks back into the sea.`, 'good');
      killUnit(state, foe);
      checkEnd(state);
      state.busy = 0.4;
      return;
    }
    state.busy = 0.62;
  }
}

function nearestCrewDist(state, foe) {
  return state.units.filter((u) => u.alive && u.team === 'crew').reduce((m, u) => Math.min(m, dist(foe.x, foe.y, u.x, u.y)), 99);
}

function runPlan(state, foe, plan) {
  if (!plan) return;
  if (plan.path && plan.path.length > 0) {
    const dest = plan.path[plan.path.length - 1];
    const from = { x: foe.x, y: foe.y };
    foe.x = dest.x;
    foe.y = dest.y;
    foe.facing = dest.x >= from.x ? 1 : -1;
    emit(state, { t: 'walk', from, to: dest, path: plan.path, unitId: foe.id });
    const landed = tileAt(state.map, foe.x, foe.y);
    if (landed && landed.wet) foe.soaked = Math.max(foe.soaked, 2);
  }
  if (plan.action?.kind === 'attack') {
    const target = state.units.find((u) => u.id === plan.action.targetId);
    if (target && target.alive && canStrike(foe, target, state.map)) strike(state, foe, target, { kind: foe.rmax > 1 ? 'bolt' : 'melee' });
  } else if (plan.action?.kind === 'ability') {
    useAbility(state, foe, plan.action.key, plan.action.x, plan.action.y);
    if (state.phase === 'foe') foe.spent = true;
  } else {
    emit(state, { t: 'idle', x: foe.x, y: foe.y });
  }
  if (state.phase === 'foe') foe.spent = true;
}

// ---- the champion's next move, shown to the player before it happens ----

export function bossTelegraph(state) {
  const bosses = state.units.filter((u) => u.alive && u.team === 'foe' && u.cls.role === 'Champion');
  if (bosses.length === 0) return null;
  const distance = (u) => Math.min(...state.units.filter((c) => c.alive && c.team === 'crew').map((c) => Math.abs(c.x - u.x) + Math.abs(c.y - u.y)), 99);
  const boss = bosses.sort((a, b) => distance(a) - distance(b))[0];
  const plan = planEnemyTurn(state, boss);
  const act = plan?.action;
  const ab = act?.kind === 'ability' ? abilityByKey(act.key) : null;
  const spot = act && act.x !== undefined ? act : null;
  const victim = act ? state.units.find((u) => u.alive && u.team === 'crew' && ((act.targetId && u.id === act.targetId) || (spot && u.x === spot.x && u.y === spot.y))) : null;
  return {
    name: boss.cls.name,
    kind: boss.kind,
    color: boss.cls.color,
    ability: ab ? ab.name : 'Strike',
    target: victim ? victim.cls.name : null,
    x: spot ? spot.x : victim?.x ?? null,
    y: spot ? spot.y : victim?.y ?? null,
  };
}

// ---- helpers for the AI ----

export function attackScore(state, attacker, target) {
  if (!target) return -Infinity;
  const { chance } = hitChance(attacker, target, state.map, { allies: state.units });
  const { dmg } = damagePreview(attacker, target, state.map, {});
  const kill = target.hp <= dmg ? 18 : 0;
  return chance * 0.4 + dmg * 1.4 + kill - target.hp * 0.25 + (target.team === 'crew' ? 0 : -4);
}

export const terrainAt = tileAt;
export const terrainKinds = TERRAIN;
export const charTerrain = CHAR_TERRAIN;
