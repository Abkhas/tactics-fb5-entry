// Runs inside the page (tools/play.mjs evalfile). Round 2 depth: every crew ability used
// through real input, then the win/lose overlays and the saved shore. Foes and a wounded
// ally are staged next to the crew (and an overlay is set) so the check is about the input
// and the flow wiring, not about crossing the map or winning a shore in real time.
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
  const clickTile = (tx, ty) => click(24 + tx * 64 + 32, 88 + ty * 64 + 32);

  localStorage.removeItem('saltwake.campaign.v1');
  scene.saved = null;
  click(640, 400);
  const b = scene.battle;
  const crew = (kind) => b.units.find((u) => u.alive && u.team === 'crew' && u.kind === kind);
  const occupied = () => new Set(b.units.filter((u) => u.alive).map((u) => `${u.x},${u.y}`));
  const freeNear = (unit, maxDist) => {
    const taken = occupied();
    for (let d = 1; d <= maxDist; d += 1) {
      for (let dy = -d; dy <= d; dy += 1) {
        for (let dx = -d; dx <= d; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
          const x = unit.x + dx;
          const y = unit.y + dy;
          if (taken.has(`${x},${y}`)) continue;
          const t = b.map.rows[y]?.[x];
          if (t === undefined) continue;
          if (t !== '#' && t !== '=') return { x, y };
        }
      }
    }
    return null;
  };
  const stageFoe = (unit, maxDist = 2) => {
    const spot = freeNear(unit, maxDist);
    const foe = b.units.find((f) => f.alive && f.team === 'foe' && f.kind !== 'lastkeeper');
    foe.x = spot.x;
    foe.y = spot.y;
    return foe;
  };
  const arm = (unit, slot) => {
    if (b.selected !== unit.id) clickTile(unit.x, unit.y);
    key(slot);
    return scene.ability;
  };

  // 1. Warden anchors herself.
  const warden = crew('warden');
  arm(warden, '1');
  clickTile(warden.x, warden.y);
  check('warden anchors', warden.guard > 0, `guard=${warden.guard}`);

  // 2. Harpooner reels a staged foe in and hooks it.
  const harpooner = crew('harpooner');
  const hauled = stageFoe(harpooner, 2);
  const was = { x: hauled.x, y: hauled.y };
  const hp0 = hauled.hp;
  arm(harpooner, '1');
  clickTile(hauled.x, hauled.y);
  check('harpooner reels a foe', hauled.x !== was.x || hauled.y !== was.y || hauled.soaked > 0 || hauled.hp < hp0,
    `${was.x},${was.y} -> ${hauled.x},${hauled.y}, hp ${hp0} -> ${hauled.hp}, soaked ${hauled.soaked}`);

  // 3. Stormcaller chains lightning.
  const storm = crew('stormcaller');
  const zapped = stageFoe(storm, 2);
  const zhp = zapped.hp;
  arm(storm, '1');
  clickTile(zapped.x, zapped.y);
  check('stormcaller chains lightning', zapped.hp < zhp, `${zapped.cls.name} ${zhp} -> ${zapped.hp}`);

  // 4. Mender mends a wounded ally.
  const mender = crew('mender');
  const ally = crew('warden');
  ally.hp = Math.max(1, ally.maxHp - 9);
  const ahp = ally.hp;
  const armedMend = arm(mender, '1');
  const mendTargets = (scene.view().targetTiles ?? []).map((t) => `${t.x},${t.y}`).join(' ');
  clickTile(ally.x, ally.y);
  check('mender mends an ally', ally.hp > ahp, `${ahp} -> ${ally.hp} armed=${armedMend} targets=${mendTargets} ally=${ally.x},${ally.y}`);
  const cd = mender.cooldowns.mend ?? 0;
  check('mend goes on cooldown', cd > 0, `cd=${cd}`);

  // 5. Win overlay: click advances to the next shore and saves it.
  scene.overlay = 'won';
  click(640, 400);
  check('win advances to shore 2', scene.campaign === 1 && scene.mode === 'battle', `campaign=${scene.campaign}`);
  check('the reached shore is saved', localStorage.getItem('saltwake.campaign.v1')?.includes('"shore":1') ?? false, localStorage.getItem('saltwake.campaign.v1'));

  // 6. Lose overlay: click returns to the title, which offers to continue.
  scene.overlay = 'lost';
  click(640, 400);
  check('loss returns to the title', scene.mode === 'title', scene.mode);
  check('title remembers the shore', scene.saved?.shore === 1, JSON.stringify(scene.saved));

  // 7. Continue starts at the saved shore; R on the title forgets it.
  click(640, 400);
  check('continue starts at the saved shore', scene.campaign === 1, `campaign=${scene.campaign}`);
  scene.toTitle();
  key('r');
  check('R forgets the saved shore', scene.saved === null && localStorage.getItem('saltwake.campaign.v1') === null, JSON.stringify(scene.saved));
  click(640, 400);
  check('a fresh start begins at shore 1', scene.campaign === 0, `campaign=${scene.campaign}`);

  return out;
})()
