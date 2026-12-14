// The controller between the battle rules and the screen: what a click or a key means,
// what is hovered, which ability is armed, the enemy phase's pacing, banners, effects and
// the campaign's three shores. The renderer only draws what this scene exposes.
import { VIEW } from './config.js';
import { screenToTile } from './board.js';
import {
  createBattle, selectUnit, deselect, moveUnitTo, undoMove, attack, useAbility,
  basicTargets, abilityTargets, endCrewTurn, updateBattle, unitAt, moveRangeFor,
  attackScore, aliveUnits, tile, waitUnit, bossTelegraph,
} from './battle.js';
import { MAPS, SHORES } from './maps.js';
import { ABILITIES, CLASSES, CREW, CREW_ORDER } from './units.js';
import { drawBattle, drawCampaign, drawHelp, abilityButtonRect, campRects } from './render.js';
import { createEffects, addEvent, updateEffects } from './effects.js';
import { initAudio, play, toggleMute, isMuted } from './audio.js';
import { loadProgress, saveProgress, clearProgress } from './save.js';

export function createScene(opts = {}) {
  const scene = {
    mode: 'title',
    campaign: 0,
    battle: null,
    time: 0,
    hover: null,
    ability: null,
    fx: createEffects(),
    banner: null,
    overlay: null,
    help: false,
    muted: false,
    hints: [],
    shot: opts.shot ?? false,
    seed: opts.seed ?? 1,
    saved: loadProgress(),
    onWin: null,
  };

  const roster = () => scene.saved?.roster ?? CREW;

  scene.startCampaign = (index = 0) => {
    scene.campaign = index;
    scene.battle = createBattle(index, scene.seed, roster());
    scene.mode = 'battle';
    scene.overlay = null;
    scene.ability = null;
    scene.hover = null;
    scene.fx = createEffects();
    scene.banner = { text: MAPS[index].name, color: '#f2c14e', life: 2.2 };
    scene.hints = ['Click a crew member', 'Move, then strike or use an ability', 'E ends your turn'];
  };

  scene.toTitle = () => {
    scene.mode = 'title';
    scene.battle = null;
    scene.overlay = null;
    scene.saved = loadProgress();
  };

  // ---- what the renderer reads ----

  // Everything the campaign screen shows: the three shores with what is known of each,
  // the four survivors and what can kill them, and the ledger of finished runs.
  scene.campaignView = () => {
    const saved = scene.saved;
    const shore = saved?.shore ?? 0;
    const ledger = saved?.ledger ?? [];
    const entries = [
      ...ledger.map((e) => ({ ...e, label: MAPS[e.shore]?.name ?? 'Unknown shore', cleared: !!e.won })),
      ...(shore > 0 ? [{ shore, label: MAPS[shore]?.name ?? 'The coast', here: true, rounds: null }] : []),
    ].slice(-5);
    return {
      time: scene.time,
      muted: scene.muted,
      help: scene.help,
      shore,
      entries,
      won: ledger.filter((e) => e.won).length,
      lost: ledger.filter((e) => !e.won).length,
      shores: SHORES.map((s2, i) => ({
        ...s2,
        index: i,
        cleared: Math.min(8, Math.max(0, shore - i * 8)),
        active: Math.floor(shore / 8) === i,
        current: shore >= i * 8 && shore < i * 8 + 8 ? MAPS[shore].name : null,
      })),
      roster: roster().map((key, slot) => ({ slot, key, cls: CLASSES[key], alive: true })),
      allClasses: CREW_ORDER.map((key) => ({ key, cls: CLASSES[key] })),
    };
  };

  /** The camp: click a card to cycle that slot through the fourteen who survived. */
  scene.cycleSlot = (slot) => {
    const next = [...roster()];
    const at = CREW_ORDER.indexOf(next[slot]);
    next[slot] = CREW_ORDER[(at + 1) % CREW_ORDER.length];
    scene.saved = { ...(scene.saved ?? { shore: 0, ledger: [] }), roster: next };
    saveProgress(scene.saved.shore ?? 0, null, next);
  };

  scene.view = () => {
    const b = scene.battle;
    if (!b) return { time: scene.time, muted: scene.muted, help: scene.help };
    const sel = b.units.find((u) => u.id === b.selected);
    const view = {
      time: scene.time,
      state: b,
      fx: scene.fx,
      banner: scene.banner,
      overlay: scene.overlay,
      help: scene.help,
      muted: scene.muted,
      hoverTile: scene.hover,
      ability: scene.ability,
      moveTiles: b.moveRange,
      targetTiles: null,
      preview: null,
      hints: scene.hints,
      activeFoe: b.phase === 'foe' ? b.enemyQueue[0] ?? null : null,
      hasNext: scene.campaign < MAPS.length - 1,
      telegraph: bossTelegraph(b),
    };
    if (sel && !sel.spent && b.phase === 'crew') {
      if (scene.ability) {
        view.targetTiles = abilityTargets(b, sel, scene.ability);
      } else {
        view.targetTiles = basicTargets(b, sel).map((f) => ({ x: f.x, y: f.y }));
      }
      if (scene.hover) {
        const target = unitAt(b, scene.hover.x, scene.hover.y);
        if (target && target.team !== sel.team) {
          const inBand = (scene.ability ? ABILITIES[scene.ability]?.target === 'foe' : true);
          if (inBand) {
            const hc = hitChanceFor(sel, target, b);
            view.preview = { target, x: target.x, y: target.y, ...hc };
          }
        }
      }
    }
    return view;
  };

  function hitChanceFor(sel, target, b) {
    return computePreview(sel, target, b);
  }

  // ---- input ----

  scene.hoverAt = (px, py) => {
    scene.hover = screenToTile(px, py);
  };

  scene.clickAt = (px, py) => {
    if (scene.help) {
      scene.help = false;
      return;
    }
    if (scene.mode === 'title') {
      const camp = campCardAt(px, py, scene.campaignView());
      if (camp !== null) {
        scene.cycleSlot(camp);
        play('select');
        return;
      }
      scene.startCampaign(scene.saved?.shore ?? 0);
      return;
    }
    if (scene.overlay) {
      scene.advanceOverlay();
      return;
    }
    const b = scene.battle;
    if (!b || b.result) return;
    const tilePos = screenToTile(px, py);
    if (!tilePos) {
      // A click on the panel: unit chips and ability buttons.
      if (panelHit(px, py, b)) return;
      // Clicking the top or bottom bars ends the turn, a common habit.
      return;
    }
    if (b.phase !== 'crew') return;
    const clicked = unitAt(b, tilePos.x, tilePos.y);
    const sel = b.units.find((u) => u.id === b.selected);
    if (!sel) {
      if (clicked && clicked.team === 'crew') {
        selectUnit(b, clicked.id);
        play('select');
      }
      return;
    }
    if (clicked && clicked.id === sel.id && !scene.ability) return;
    if (scene.ability) {
      const targets = abilityTargets(b, sel, scene.ability);
      if (targets.some((t) => t.x === tilePos.x && t.y === tilePos.y)) {
        useAbility(b, sel, scene.ability, tilePos.x, tilePos.y);
        scene.ability = null;
        scene.afterAction();
        return;
      }
      // An armed ability does not lock out the move: walk, then aim.
      if (b.moveRange?.has(`${tilePos.x},${tilePos.y}`) && !clicked) {
        moveUnitTo(b, sel, tilePos.x, tilePos.y);
        play('move');
        return;
      }
      // Aiming at nothing: switch to another crew member, or drop the aim.
      if (clicked && clicked.team === 'crew' && clicked.id !== sel.id) {
        scene.ability = null;
        selectUnit(b, clicked.id);
        play('select');
        return;
      }
      return;
    }
    if (clicked && clicked.team === 'crew' && clicked.id !== sel.id) {
      selectUnit(b, clicked.id);
      play('select');
      return;
    }
    if (clicked && clicked.team !== sel.team) {
      if (basicTargets(b, sel).some((f) => f.id === clicked.id)) {
        attack(b, sel, clicked.id);
        scene.afterAction();
      }
      return;
    }
    if (b.moveRange && b.moveRange.has(`${tilePos.x},${tilePos.y}`) && !clicked) {
      moveUnitTo(b, sel, tilePos.x, tilePos.y);
      play('move');
      return;
    }
    deselect(b);
  };

  scene.afterAction = () => {
    const b = scene.battle;
    if (!b) return;
    scene.hints = ['E ends your turn', 'Click another crew member', 'Hover a foe for the odds'];
    if (b.phase === 'foe') scene.hints = ['The drowned move', 'Watch the turn order in the panel'];
  };

  function panelHit(px, py, b) {
    const sel = b.units.find((u) => u.id === b.selected);
    if (!sel) return false;
    const abilities = sel.cls.abilities;
    for (let i = 0; i < abilities.length; i += 1) {
      const r = abilityButtonRect(i);
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        scene.ability = scene.ability === abilities[i] ? null : abilities[i];
        play('select');
        return true;
      }
    }
    return false;
  }

  scene.cancel = () => {
    if (scene.help) {
      scene.help = false;
      return;
    }
    if (scene.overlay) return;
    const b = scene.battle;
    if (!b) return;
    const sel = b.units.find((u) => u.id === b.selected);
    if (scene.ability) {
      scene.ability = null;
    } else if (sel && b.movedFrom && !sel.acted) {
      undoMove(b, sel);
    } else {
      deselect(b);
    }
  };

  scene.key = (intent) => {
    if (intent === 'mute') {
      initAudio();
      scene.muted = toggleMute();
      return;
    }
    if (intent === 'help') {
      scene.help = !scene.help;
      return;
    }
    if (scene.help) {
      scene.help = false;
      return;
    }
    if (scene.mode === 'title') {
      if (intent === 'confirm') scene.startCampaign(scene.saved?.shore ?? 0);
      if (intent === 'restart') {
        clearProgress();
        scene.saved = null;
      }
      return;
    }
    const b = scene.battle;
    if (!b) return;
    if (scene.overlay) {
      if (intent === 'confirm' || intent === 'cancel') scene.advanceOverlay();
      return;
    }
    if (intent === 'restart') {
      scene.startCampaign(scene.campaign);
      return;
    }
    if (intent === 'endTurn') {
      endCrewTurn(b);
      scene.afterAction();
      return;
    }
    if (intent === 'undo') {
      scene.cancel();
      return;
    }
    if (intent === 'cancel') {
      scene.cancel();
      return;
    }
    if (intent === 'next') {
      const next = aliveUnits(b, 'crew').find((u) => !u.spent);
      if (next) {
        scene.ability = null;
        selectUnit(b, next.id);
      }
      return;
    }
    const sel = b.units.find((u) => u.id === b.selected);
    if (intent.startsWith('slot') && sel) {
      const idx = Number(intent.slice(4)) - 1;
      const key2 = sel.cls.abilities[idx];
      if (key2) {
        scene.ability = scene.ability === key2 ? null : key2;
        play('select');
      }
      return;
    }
    if (intent === 'confirm') {
      if (!sel) {
        const first = aliveUnits(b, 'crew').find((u) => !u.spent);
        if (first) {
          scene.ability = null;
          selectUnit(b, first.id);
        }
        return;
      }
      // Confirm strikes the nearest target in range, or waits if there is none.
      const targets = basicTargets(b, sel).sort((a, c) => attackScore(b, sel, c) - attackScore(b, sel, a));
      if (targets.length > 0) {
        attack(b, sel, targets[0].id);
      } else {
        waitUnit(b, sel);
      }
      scene.afterAction();
    }
  };

  scene.advanceOverlay = () => {
    const b = scene.battle;
    const rounds = b ? Math.max(1, b.round) : 1;
    const crew = roster();
    if (scene.overlay === 'won' && scene.campaign < MAPS.length - 1) {
      const next = scene.campaign + 1;
      saveProgress(next, { shore: scene.campaign, won: true, rounds }, crew);
      scene.startCampaign(next);
      return;
    }
    if (scene.overlay === 'won') saveProgress(0, { shore: scene.campaign, won: true, rounds }, crew);
    if (scene.overlay === 'lost') saveProgress(scene.campaign, { shore: scene.campaign, won: false, rounds }, crew);
    scene.toTitle();
  };

  function campCardAt(px, py, view) {
    for (const card of campRects(view)) {
      if (px >= card.x && px <= card.x + card.w && py >= card.y && py <= card.y + card.h) return card.slot;
    }
    return null;
  }

  // ---- per-frame ----

  scene.update = (dt) => {
    scene.time += dt;
    updateEffects(scene.fx, dt);
    if (scene.banner) {
      scene.banner.life -= dt;
      if (scene.banner.life <= 0) scene.banner = null;
    }
    const b = scene.battle;
    if (!b) return;
    if (scene.overlay) return;
    updateBattle(b, dt);
    while (b.events.length > 0) {
      const event = b.events.shift();
      addEvent(scene.fx, event);
      if (event.t === 'hit') play('hit');
      if (event.t === 'splash') play('splash');
      if (event.t === 'tide') {
        play('tide');
        scene.banner = { text: 'The tide rises', color: '#7fd0ff', life: 2 };
      }
      if (event.t === 'round' && event.round > 1) scene.banner = { text: `Round ${event.round}`, color: '#f2c14e', life: 1.2 };
      if (event.t === 'win') {
        play('win');
        scene.overlay = 'won';
      }
      if (event.t === 'lose') {
        play('lose');
        scene.overlay = 'lost';
      }
    }
  };

  scene.draw = (ctx) => {
    if (scene.mode === 'title') {
      drawCampaign(ctx, scene.campaignView());
      if (scene.help) drawHelp(ctx);
      return;
    }
    drawBattle(ctx, scene.battle, scene.view());
  };

  return scene;
}

// A small bridge to the pure combat maths, kept out of the imports above so the module
// graph has no cycle.
import { hitChance as combatHitChance, damagePreview as combatDamage } from './combat.js';

function computePreview(sel, target, b) {
  const { chance, reasons } = combatHitChance(sel, target, b.map, { allies: b.units });
  const { dmg, parts } = combatDamage(sel, target, b.map, {});
  return { chance, reasons, dmg, parts };
}

export { moveRangeFor, tile };
