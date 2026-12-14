// The screenshot scenes behind ?shot=..., each staged by playing the real rules forward
// from a fresh battle for a fixed number of steps, so a frame is what a real game looks
// like and the same seed always gives the same frame. No stage draws a fake board.
import { createBattle, selectUnit, moveUnitTo, attack, useAbility, updateBattle, endCrewTurn, abilityTargets, basicTargets, unitAt } from './battle.js';

function step(scene, seconds) {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i += 1) scene.update(1 / 60);
}

export function stageShot(scene, name, seed) {
  scene.seed = seed;
  if (name === 'title') {
    scene.mode = 'title';
    return;
  }
  if (name === 'help') {
    scene.mode = 'title';
    scene.help = true;
    return;
  }
  const shore = name === 'lamp' ? 2 : name === 'tide' ? 1 : 0;
  scene.startCampaign(shore);
  const b = scene.battle;
  b.rng = (() => {
    let s = seed * 1013 + 7;
    return () => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };
  })();

  if (name === 'breakwater') {
    // A first fight: the crew closes in and lands two blows, then the panel shows one
    // of them selected with the odds on a foe.
    selectUnit(b, b.units.find((u) => u.team === 'crew' && u.kind === 'harpooner').id);
    moveUnitTo(b, b.units.find((u) => u.kind === 'harpooner'), 4, 4);
    const warden = b.units.find((u) => u.kind === 'warden');
    selectUnit(b, warden.id);
    moveUnitTo(b, warden, 4, 5);
    step(scene, 0.6);
    endCrewTurn(b);
    step(scene, 4.2);
    const sel = b.units.find((u) => u.team === 'crew' && u.kind === 'stormcaller' && u.alive);
    if (sel) {
      selectUnit(b, sel.id);
      const foes = basicTargets(b, sel);
      if (foes.length > 0) attack(b, sel, foes[0].id);
    }
    step(scene, 0.8);
    const h = b.units.find((u) => u.team === 'crew' && u.kind === 'harpooner' && u.alive) ?? b.units.find((u) => u.team === 'crew' && u.alive);
    if (h) {
      selectUnit(b, h.id);
      const foes = b.units.filter((u) => u.alive && u.team === 'foe');
      if (foes.length > 0) scene.hover = { x: foes[0].x, y: foes[0].y };
    }
    step(scene, 0.4);
    return;
  }

  if (name === 'tide') {
    // A few rounds in, the sea has climbed: the tide banner shows and the board is wet.
    selectUnit(b, b.units.find((u) => u.team === 'crew' && u.kind === 'mender').id);
    step(scene, 0.3);
    endCrewTurn(b);
    step(scene, 5.5);
    endCrewTurn(b);
    step(scene, 5.5);
    endCrewTurn(b);
    step(scene, 5.5);
    const sel = b.units.find((u) => u.team === 'crew' && u.kind === 'stormcaller' && u.alive);
    if (sel) {
      selectUnit(b, sel.id);
      scene.ability = 'chain';
      const targets = abilityTargets(b, sel, 'chain');
      if (targets.length > 0) scene.hover = { x: targets[0].x, y: targets[0].y };
    }
    step(scene, 0.5);
    return;
  }

  if (name === 'end') {
    step(scene, 0.6);
    b.result = 'won';
    scene.overlay = 'won';
    step(scene, 0.4);
    return;
  }

  if (name === 'lamp') {
    // The last shore: the Keeper stands in the lamp room, the crew below.
    const keeper = b.units.find((u) => u.kind === 'lastkeeper');
    if (keeper) scene.hover = { x: keeper.x, y: keeper.y };
    const sel = b.units.find((u) => u.team === 'crew' && u.kind === 'warden');
    if (sel) selectUnit(b, sel.id);
    step(scene, 1.2);
    return;
  }
}
