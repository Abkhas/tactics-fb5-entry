// The twenty-four encounters of the campaign, eight for each shore. A map is character rows
// (see terrain.js for the legend), the units each side starts with, briefing text and the
// waves that come in later. The rows come from twelve hand-drawn templates, one variant per
// second half of a shore, so no two maps in a run are the same coast.

// ---- template rows, 9 rows of 13 ----
export const TEMPLATES = {
  breakwater: [
    [
      '##~~~####^###',
      '#,,,,,,,r,,~#',
      '#,^,,r,,,,,,#',
      '#,,,~=~~~~,,#',
      '#,,~~~=~~~~~#',
      '#,,~r~~~=~,,#',
      '#,~,,,r,,,,^#',
      '#"~~~~~~~~~~#',
      '#############',
    ],
    [
      '####~~~~~####',
      '#,,,,,,,,,,~#',
      '#,^,,r,,,=,,#',
      '#,,,~~~=~~~,#',
      '#,,~~r,,,~~,#',
      '#,~,,,r,,=,,#',
      '#,,~~=~~~,,^#',
      '#"~~~~~~~~~~#',
      '#############',
    ],
    [
      '##~~~##~~~###',
      '#,^,,,,,,,,~#',
      '#,,,,r,,,,,,#',
      '#,~~=~~~~~,,#',
      '#,,,~r,,,=~,#',
      '#,~,,,~=~~~,#',
      '#,,r,,,^,,,~#',
      '#"~~~~~~~~~~#',
      '#############',
    ],
    [
      '##~~~#~~~~###',
      '#,,,,,,,,,,~#',
      '#,r,,,w,,,=,#',
      '#,,~=~w~=~,,#',
      '#,,~~~w~~~~~#',
      '#,,,r,w,,,~,#',
      '#,^,,,w,,,r,#',
      '#"~~~~~~~~~~#',
      '#############',
    ],
  ],
  undertow: [
    [
      '#####~~~~~##~',
      '#,^,,,,,,,,,~',
      '#,,,r,,,=,,r#',
      '#,~,~~=~~~~~#',
      '#,~,~r,,,,~,#',
      '#,,~~~=~~~^,#',
      '#,,r,,,=,,,~#',
      '#"~~~~~~~~~~#',
      '#############',
    ],
    [
      '####~~~~~####',
      '#,,,,,,r,,,~#',
      '#,~,,=,,,~,,#',
      '#,,~~=~~~=~,#',
      '#,r,~~,,,~~,#',
      '#,,,~=,^,=,~#',
      '#,,~~,,r,,,~#',
      '#"~~~~~~~~~~#',
      '#############',
    ],
    [
      '#~~~#########',
      '#,^,,,,,,,,,~',
      '#,,,r,,,,,,,=',
      '#,~~=~~~=~~,=',
      '#,~,r,,,,,~,=',
      '#,,~~~=~~~,,=',
      '#,r,,,^,,,~,=',
      '#"~~~~~~~~~~#',
      '#############',
    ],
    [
      '##~~~~~##~~~~',
      '#,,,,r,,,,,,~',
      '#,r,,,,,r,,,~',
      '#,,~=~~~~~=,~',
      '#,,,~,^,,,~,~',
      '#,r,~=~~~=,,~',
      '#,,,~,,r,,,^~',
      '#"~~~~~~~~~~#',
      '#############',
    ],
  ],
  lampkeeper: [
    [
      '#####^^^^####',
      '#,,r,,,,,,r,#',
      '#,~~=~~~~=~~#',
      '#,~,,^,,,^,,#',
      '#,~,=,,,=,~,#',
      '#,,~~~~~~~~,#',
      '#"~~~~~~~~~~#',
      '#############',
      '#############',
    ],
    [
      '####^^^^#####',
      '#,,,r,,,,,,,#',
      '#,~~=~~~=~~,#',
      '#,~,^,,,^,,,#',
      '#,,~,r,r,~,,#',
      '#,~~~=~=~~~,#',
      '#,,~~~~~~~~,#',
      '#"~~~~~~~~~~#',
      '#############',
    ],
    [
      '##^^^^##^^^^#',
      '#,r,,,,,,,,,#',
      '#,~=~~~~~=~,#',
      '#,,,^,,,^,,,#',
      '#,~~,=,=,~~,#',
      '#,r,~~~~~,r,#',
      '#,,~~~~~~~~,#',
      '#"~~~~~~~~~~#',
      '#############',
    ],
    [
      '##~~~#####~~~',
      '#,^,,,,,,,,,~',
      '#,,r,,w,,,=,~',
      '#,~~=~w~=~~,~',
      '#,,,~,w,,,~,~',
      '#,r,~=w~~~=,~',
      '#,,,~,w,,r,,~',
      '#"~~~~~~~~~~#',
      '#############',
    ],
  ],
};

// The four crew start on this little cross, in each shore's first template order.
const START = [
  [[2, 5], [1, 5], [2, 6], [3, 5]],
  [[2, 5], [1, 5], [2, 6], [3, 5]],
  [[2, 5], [1, 5], [2, 6], [3, 5]],
];

export const SHORES = [
  { id: 'breakwater', name: 'The Breakwater', note: 'The outer wall, first light. The drowned came over it.' },
  { id: 'undertow', name: 'The Flooded Street', note: 'The town is going under. Every round the sea takes a ring.' },
  { id: 'lampkeeper', name: 'The Lamp Room', note: 'Under the light, at the last. The Keeper is waiting.' },
];

const NAMES = [
  ['First Light', 'The Outer Wall', 'Hounds in the Foam', 'The Drowned Market', 'Salt Chapel', 'The Bell Buoy', 'The Wreck of the Ada', 'The Echo Under the Pier'],
  ['The Sunken Street', 'Cellar Doors', 'The Brine Works', 'The Choir Loft', 'The Marrow Steps', "The Queen's Garden", 'Low Tide, Briefly', 'The Gloaming Gate'],
  ['The Long Stairs', 'The Salt Wraith', 'The Lantern Yard', "The Undertaker's Row", 'The Tide Mouth', "The Keeper's Door", 'The Last Light', 'What Still Tends It'],
];

const BRIEFINGS = [
  [
    'The drowned have crossed the breakwater. Hold the light and clear them from the wall.',
    'The wall is wet and the footing is worse. Keep the crew on the stones.',
    'Hounds first, then the shells. Do not let them surround you.',
    'The market is under two feet of sea. Ruins give cover; the water gives none.',
    'The chapel bells are ringing under the water. Something down there is pulling them.',
    'A bell buoy is dragging its chain. The drowned follow the sound.',
    'The Ada went down in the storm. Her crew did not all go with her.',
    'Something under the pier is wearing the pier. Clear it.',
  ],
  [
    'The street is going under. Every round the sea climbs a ring. Keep your footing.',
    'Cellar doors open on the sea, not on cellars. Watch your back line.',
    'The brine works still runs. So does what it made.',
    'The choir loft is full of voices that have no mouths. Silence them.',
    'Marrow steps, and something at the top of them that remembers stairs.',
    "The Queen's garden grows over what she buried. She is not done planting.",
    'Low tide, briefly: the one round the street shows its stones.',
    'The Gloaming Gate stands open. Nothing good goes in or out of it.',
  ],
  [
    'The long stairs, and the sea on both sides of them. Hold the lamp and climb.',
    'A sailor who would not stop walking home. He is still walking.',
    'The lantern yard: every light here was snuffed on purpose.',
    "The Undertaker's Row is where the tide leaves what it does not keep.",
    'The sea has a mouth, and this is where it opens.',
    "The Keeper's Door has been shut from the inside for a hundred years.",
    'The last light is in reach. Everything under it wants it out.',
    'What still tends the light does not want it mended. End it.',
  ],
];

const FOE_POOL = [
  ['hound', 'hound', 'shell', 'priest', 'lurker', 'brute'],
  ['shell', 'priest', 'lurker', 'brute', 'hound', 'hound'],
  ['brute', 'priest', 'shell', 'lurker', 'hound', 'shell'],
];

// The ten champion maps, and which champion waits there.
const BOSS_AT = { 2: 0, 5: 1, 8: 2, 10: 3, 13: 4, 15: 5, 18: 6, 20: 7, 22: 8, 23: 9 };
export const BOSS_KINDS = ['echo', 'coralqueen', 'brinemother', 'marrowking', 'gloom', 'saltwraith', 'lantorneater', 'undertaker', 'tidemouth', 'lastkeeper'];

// A tiny seeded sequence, so every generated map is the same on every machine.
function seq(seed) {
  let s = (seed * 2654435761 + 12345) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function passable(rows) {
  return (x, y) => {
    const ch = rows[y]?.[x];
    return ch !== undefined && '#=~"'.indexOf(ch) === -1;
  };
}

function reachableFrom(rows, start) {
  const open = passable(rows);
  const seen = new Set();
  const queue = [start];
  seen.add(`${start[0]},${start[1]}`);
  while (queue.length > 0) {
    const [x, y] = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const k = `${nx},${ny}`;
      if (seen.has(k) || !open(nx, ny)) continue;
      seen.add(k);
      queue.push([nx, ny]);
    }
  }
  return seen;
}

/** A template with a few seeded changes: the second half of each shore is the same coast, altered. */
function vary(rows, seed, variant) {
  const grid = rows.map((r) => r.split(''));
  if (variant === 0) return grid;
  const rnd = seq(seed + 7);
  const marks = ['^', 'r', ',', '~'];
  let tries = 0;
  let placed = 0;
  while (placed < 5 && tries < 80) {
    tries += 1;
    const x = 1 + Math.floor(rnd() * 11);
    const y = 1 + Math.floor(rnd() * 6);
    const ch = grid[y][x];
    if (ch !== '.') continue;
    grid[y][x] = marks[Math.floor(rnd() * marks.length)];
    placed += 1;
  }
  return grid;
}

function rowsToText(grid) {
  return grid.map((r) => r.join(''));
}

const CREW_DEFAULT = ['warden', 'harpooner', 'stormcaller', 'mender'];

function buildMaps() {
  const maps = [];
  for (let s = 0; s < 3; s += 1) {
    const shore = SHORES[s];
    for (let k = 0; k < 8; k += 1) {
      const i = s * 8 + k;
      const tpl = TEMPLATES[shore.id][k % 4];
      const grid = vary(tpl, i * 31 + 5, k >= 4 ? 1 : 0);
      const rows = rowsToText(grid);
      const taken = new Set();
      const start = START[s].map(([x, y]) => {
        const open = passable(rows);
        const free = (nx, ny) => open(nx, ny) && !taken.has(`${nx},${ny}`);
        const spot = free(x, y) ? [x, y]
          : [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 0], [0, 2], [-2, 0], [0, -2]]
            .map(([dx, dy]) => [x + dx, y + dy])
            .find(([nx, ny]) => free(nx, ny)) ?? [x, y];
        taken.add(`${spot[0]},${spot[1]}`);
        return spot;
      });
      const reach = reachableFrom(rows, start[0]);
      const rnd = seq(i * 97 + 13);
      // Open ground the crew can actually reach, seaward half first, boss at the far end.
      const spots = [];
      for (let y = 0; y < rows.length; y += 1) {
        for (let x = 0; x < rows[0].length; x += 1) {
          if (!reach.has(`${x},${y}`)) continue;
          if (start.some(([sx, sy]) => sx === x && sy === y)) continue;
          spots.push([x, y]);
        }
      }
      // A stable shuffle, then take from the front: no two foes share a tile.
      for (let n = spots.length - 1; n > 0; n -= 1) {
        const j = Math.floor(rnd() * (n + 1));
        [spots[n], spots[j]] = [spots[j], spots[n]];
      }
      const pool = FOE_POOL[s];
      const count = 3 + Math.floor(k / 3) + (s > 0 ? 1 : 0);
      const foes = [];
      for (let n = 0; n < count && n < spots.length; n += 1) {
        foes.push([pool[(i + n * 2) % pool.length], spots[n][0], spots[n][1]]);
      }
      const bossIndex = BOSS_AT[i];
      if (bossIndex !== undefined) {
        const far = spots[spots.length - 1] ?? spots[0];
        foes.push([BOSS_KINDS[bossIndex], far[0], far[1]]);
      }
      // Waves come in from the seaward edge, on open ground.
      const edge = spots.filter(([x]) => x >= 9);
      const waves = [];
      const w1 = 4 + (k % 3);
      if (edge[0]) waves.push({ round: w1, foes: [[pool[(i + 1) % pool.length], edge[0][0], edge[0][1]]] });
      if (k >= 2 && edge[1]) waves.push({ round: w1 + 3, foes: [[pool[(i + 3) % pool.length], edge[1][0], edge[1][1]], ...(edge[2] ? [[pool[(i + 5) % pool.length], edge[2][0], edge[2][1]]] : [])] });
      const tideLine = rows.findIndex((r) => r.includes('"'));
      maps.push({
        id: `${shore.id}-${k + 1}`,
        index: i,
        shore: s,
        shoreName: shore.name,
        step: k + 1,
        name: NAMES[s][k],
        subtitle: `${shore.name} · ${k + 1} of 8`,
        rows,
        tideLine: tideLine >= 0 ? tideLine : rows.length - 1,
        tideStart: 0,
        briefing: BRIEFINGS[s][k],
        player: start.map(([x, y], n) => [CREW_DEFAULT[n], x, y]),
        foes,
        waves,
        boss: bossIndex !== undefined ? BOSS_KINDS[bossIndex] : null,
      });
    }
  }
  return maps;
}

export const MAPS = buildMaps();

export const TOTAL_MAPS = MAPS.length;
