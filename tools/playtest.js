// Runs inside the page (tools/play.mjs evalfile). Drives the game through real DOM events
// and checks what changes, so the input path and the rules are tested together.
(async () => {
  const out = [];
  const check = (name, ok, detail = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
  const scene = window.__saltwake;
  const canvas = document.getElementById('game');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const click = (x, y) => {
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
    canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, button: 0, bubbles: true }));
  };
  const key = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  const center = (tx, ty) => ({ x: 24 + tx * 64 + 32, y: 88 + ty * 64 + 32 });
  const clickTile = (tx, ty) => { const p = center(tx, ty); click(p.x, p.y); };
  const waitFor = async (cond, ms = 25000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (cond()) return true;
      await sleep(100);
    }
    return false;
  };
  const unit = (id) => scene.battle.units.find((u) => u.id === id);

  // 1. Title to battle.
  click(640, 400);
  check('title click starts the battle', scene.mode === 'battle');

  const b = scene.battle;
  const warden = b.units.find((u) => u.kind === 'warden');

  // 2. Select by click.
  clickTile(warden.x, warden.y);
  check('click selects a crew member', b.selected === warden.id, b.selected);

  // 3. Move to a reachable tile (not the one she stands on).
  const here = `${warden.x},${warden.y}`;
  const spot = [...b.moveRange.keys()].find((k) => k !== here).split(',').map(Number);
  const before = { x: warden.x, y: warden.y };
  clickTile(spot[0], spot[1]);
  check('click moves to a highlighted tile', warden.x === spot[0] && warden.y === spot[1], `${before.x},${before.y} -> ${warden.x},${warden.y}`);

  // 4. Undo the move with Backspace.
  key('Backspace');
  check('Backspace undoes the move', warden.x === before.x && warden.y === before.y, `${warden.x},${warden.y}`);

  // 5. Ability by number key, then target self.
  key('1');
  check('key 1 arms the ability', scene.ability === 'guard', String(scene.ability));
  clickTile(warden.x, warden.y);
  check('ability lands on self', warden.guard > 0 && warden.spent, `guard=${warden.guard} spent=${warden.spent}`);
  check('turn passes to the next crew member', b.selected && b.selected !== warden.id, String(b.selected));

  // 6. Right-click cancels an armed ability.
  key('1');
  const armed = scene.ability;
  canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  check('right-click cancels the armed ability', armed !== null && scene.ability === null, `${armed} -> ${scene.ability}`);

  // 7. End turn with E; the enemy phase runs and the next round begins.
  const round0 = b.round;
  key('e');
  const foePhase = b.phase === 'foe';
  const back = await waitFor(() => b.phase === 'crew' && b.round === round0 + 1);
  check('E ends the turn and the enemy phase completes', foePhase && back, `round ${round0} -> ${b.round}, phase ${b.phase}`);

  // 8. Tide: run to round 4 and check the sea has taken tiles.
  const deepBefore = b.map.rows.flat().filter((c) => c === '=').length;
  while (b.round < 4) {
    key('e');
    await waitFor(() => b.phase === 'crew' && b.round === (b.round + 1));
  }
  await sleep(300);
  const deepAfter = b.map.rows.flat().filter((c) => c === '=').length;
  check('the tide rises on round 4', b.round >= 4 && deepAfter > deepBefore, `${deepBefore} -> ${deepAfter} deep`);

  // 9. Attack: select any crew with a foe in range, click the foe.
  let attacker = null;
  let target = null;
  for (const u of b.units.filter((u2) => u2.alive && u2.team === 'crew')) {
    // Adjacent foes need no line of sight, so the pair is surely strikeable.
    const foes = b.units.filter((f) => f.alive && f.team === 'foe' && Math.max(Math.abs(f.x - u.x), Math.abs(f.y - u.y)) === 1);
    if (foes.length) { attacker = u; target = foes[0]; break; }
  }
  if (attacker) {
    clickTile(attacker.x, attacker.y);
    const hp0 = target.hp;
    const log0 = b.log.length;
    clickTile(target.x, target.y);
    const hit = b.log.slice(log0).some((l) => l.text.includes(target.cls.name));
    check('click attacks a foe in range', hit || target.hp < hp0, `${target.cls.name} ${hp0} -> ${target.hp}`);
  } else {
    // Nothing in range yet: Enter on a selected unit with no target must wait instead.
    const u = b.units.find((u2) => u2.alive && u2.team === 'crew' && !u2.spent);
    if (u) {
      clickTile(u.x, u.y);
      key('Enter');
      check('Enter waits when there is no target', u.spent, `spent=${u.spent}`);
    } else {
      check('Enter waits when there is no target', false, 'no unspent crew');
    }
  }

  // 10. Tab selects the next waiting crew member.
  const tabbed = await (async () => {
    const next = b.units.find((u2) => u2.alive && u2.team === 'crew' && !u2.spent);
    if (!next) return true; // all spent: nothing to select, not a failure
    key('Tab');
    return b.selected !== null;
  })();
  check('Tab selects a crew member', tabbed);

  // 11. Help overlay opens and closes.
  key('h');
  const helpOpen = scene.help;
  key('h');
  check('H opens and closes help', helpOpen && !scene.help);

  return out;
})()
