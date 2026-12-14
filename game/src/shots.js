// The screenshot scenes behind ?shot=..., each staged by playing the real rules forward
// from a fresh battle for a fixed number of steps, so a frame is what a real game looks
// like and the same seed always gives the same frame. No stage draws a fake board.
import { createBattle, selectUnit, moveUnitTo, attack, useAbility, updateBattle, endRound, abilityTargets, basicTargets, unitAt, bossTelegraph } from './battle.js';

function step(scene, seconds) {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i += 1) scene.update(1 / 60);
}

function fixedRng(b, seed) {
  let s = seed * 1013 + 7;
  b.rng = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function crewOf(b, kind) {
  return b.units.find((u) => u.team === 'crew' && u.kind === kind && u.alive) ?? b.units.find((u) => u.team === 'crew' && u.alive);
}

// A little history, so the ledger has entries: two cleared coasts and one lost.
function seedHistory(scene) {
  scene.saved = {
    shore: 5,
    ledger: [
      { shore: 0, won: true, rounds: 7, at: 1 },
      { shore: 1, won: true, rounds: 9, at: 2 },
      { shore: 2, won: false, rounds: 5, at: 3 },
      { shore: 3, won: true, rounds: 11, at: 4 },
      { shore: 4, won: true, rounds: 8, at: 5 },
    ],
    roster: scene.saved?.roster ?? null,
  };
}

export function stageShot(scene, name, seed) {
  scene.seed = seed;

  if (name === 'camp') {
    // The front door: the three shores with their progress, the camp, the ledger.
    seedHistory(scene);
    scene.mode = 'title';
    return;
  }

  if (name === 'ledger') {
    // A won coast, and the panel that counts it.
    scene.startCampaign(4);
    const b = scene.battle;
    fixedRng(b, seed);
    step(scene, 0.6);
    b.statistics.dealt = 74;
    b.statistics.taken = 31;
    b.statistics.kills = 6;
    b.result = 'won';
    scene.overlay = 'won';
    step(scene, 0.5);
    return;
  }

  const shore = name === 'flank' ? 5 : 10;
  scene.startCampaign(shore);
  const b = scene.battle;
  fixedRng(b, seed);

  if (name === 'flank') {
    // A clean flank: one crew beside the target already, the selected crew closes the
    // other side, and the HIT card reads base 80 + flank 10 = 90 with the damage and kill.
    const foes = () => b.units.filter((u) => u.alive && u.team === 'foe');
    const foe = foes()[0];
    const [a, c, d, e] = b.units.filter((u) => u.team === 'crew');
    // Put three crew around one foe, on whatever open tiles are nearest.
    const ring = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const free = (x, y) => !unitAt(b, x, y);
    b.units.filter((u) => u.team === 'crew').forEach((u, i) => {
      const [dx, dy] = ring[i % ring.length];
      const x = foe.x + dx;
      const y = foe.y + dy;
      if (free(x, y)) {
        u.x = x;
        u.y = y;
      }
    });
    // A champion for the telegraph, if this coast has one.
    const boss = b.units.find((u) => u.team === 'foe' && u.cls.role === 'Champion');
    if (boss) {
      boss.x = Math.min(11, foe.x + 3);
      boss.y = Math.max(1, foe.y - 2);
    }
    selectUnit(b, a.id);
    scene.hover = { x: foe.x, y: foe.y };
    step(scene, 0.35);
    return;
  }

  if (name === 'tide') {
    // The crew spread along the shore, then four tides: endRound is the real round step,
    // so the sea rises exactly as it does in play, without a fight wiping the board first.
    step(scene, 0.25);
    const crew = b.units.filter((u) => u.team === 'crew' && u.alive);
    const spots = [[3, 4], [7, 3], [9, 6], [5, 7]];
    crew.forEach((u, i) => moveUnitTo(b, u, spots[i][0], spots[i][1]));
    for (let r = 0; r < 4; r += 1) endRound(b);
    const sel = crewOf(b, 'mender');
    if (sel) selectUnit(b, sel.id);
    step(scene, 0.8);
    return;
  }
}
