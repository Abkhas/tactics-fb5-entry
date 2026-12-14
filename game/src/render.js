// Everything the player sees: the board and its terrain, the units as shapes, the
// overlays for movement and targets, the side panel with the tide and the selected unit,
// the damage preview, floating effects, and the title, victory and defeat screens.
// Pure drawing: it reads the battle state and draws it, and never changes it.
import { VIEW, BOARD, PANEL, TOPBAR, HINTBAR, TILE, ROWS, COLS, C, FONTS } from './config.js';
import { TERRAIN } from './terrain.js';
import { tile, charTile, unitAt, moveRangeFor, attackScore, aliveUnits, capacityLeft } from './scene-helpers.js';
import { hitChance, damagePreview, canStrike } from './combat.js';
import { dist } from './grid.js';
import { ABILITIES } from './units.js';

const TEAM_COLOR = {
  crew: { main: C.gold, soft: C.goldSoft, deep: C.goldDeep },
  foe: { main: C.foe, soft: C.foeSoft, deep: C.foeDeep },
};

// A stable pseudo-random per tile, so the sand's speckles stay put between frames.
function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color = C.text, opts = {}) {
  ctx.save();
  ctx.font = `${opts.weight ?? 400} ${size}px ${opts.font ?? FONTS.ui}`;
  ctx.fillStyle = color;
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = opts.baseline ?? 'alphabetic';
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
  ctx.fillText(str, x, y);
  ctx.restore();
}

function pill(ctx, x, y, w, h, fill, stroke) {
  roundRect(ctx, x, y, w, h, h / 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

// ---- terrain ----

function drawTile(ctx, state, x, y, time) {
  const px = BOARD.x + x * TILE;
  const py = BOARD.y + y * TILE;
  const t = tile(state, x, y);
  const name = t ? t.name : 'Deep water';
  const h = hash(x, y);
  const wobble = Math.sin(time * 1.4 + x * 0.7 + y * 1.3) * 2;

  if (name === 'Deep water' || name === 'Shallows' || name === 'Surf') {
    ctx.fillStyle = name === 'Deep water' ? C.waterDeep : name === 'Shallows' ? C.water : '#1d7a92';
    ctx.fillRect(px, py, TILE, TILE);
    // Ripple arcs.
    ctx.strokeStyle = name === 'Deep water' ? 'rgba(120,190,205,0.16)' : 'rgba(200,240,245,0.28)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 2; i += 1) {
      const r = 12 + i * 14 + wobble;
      ctx.beginPath();
      ctx.arc(px + 20 + h * 24 + i * 10, py + 18 + ((h * 30 + i * 22 + time * 6) % 40), r, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
    if (name === 'Surf') {
      ctx.fillStyle = 'rgba(200,237,242,0.35)';
      ctx.beginPath();
      ctx.ellipse(px + TILE / 2, py + TILE - 8 + wobble * 0.5, 30, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(200,237,242,0.5)';
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(px + 14 + i * 18 + h * 8, py + 24 + h * 12, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (name === 'Shallows') {
      ctx.fillStyle = 'rgba(201,168,107,0.30)';
      ctx.beginPath();
      ctx.ellipse(px + 22 + h * 20, py + 40 - h * 14, 16, 7, h, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (name === 'Sand' || name === 'Wet sand') {
    ctx.fillStyle = name === 'Wet sand' ? C.sandLow : C.sand;
    ctx.fillRect(px, py, TILE, TILE);
    if (name === 'Wet sand') {
      ctx.fillStyle = 'rgba(120,170,180,0.18)';
      ctx.beginPath();
      ctx.ellipse(px + 32, py + 36 + wobble, 30, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = name === 'Wet sand' ? 'rgba(80,60,40,0.35)' : 'rgba(120,90,50,0.30)';
    for (let i = 0; i < 5; i += 1) {
      const hx = hash(x * 7 + i, y * 13 + i);
      const hy = hash(x * 11 + i, y * 3 + i);
      ctx.fillRect(px + 6 + hx * 52, py + 6 + hy * 52, 1.6, 1.6);
    }
    if (h > 0.72) {
      ctx.strokeStyle = 'rgba(120,90,50,0.25)';
      ctx.beginPath();
      ctx.arc(px + 40, py + 26, 10, 0.2, 1.2);
      ctx.stroke();
    }
  } else if (name === 'Rock') {
    ctx.fillStyle = '#2a3742';
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = C.rock;
    ctx.beginPath();
    ctx.moveTo(px + 2, py + TILE);
    ctx.lineTo(px + 8, py + 18 + h * 8);
    ctx.lineTo(px + 26, py + 4 + h * 6);
    ctx.lineTo(px + 46, py + 14);
    ctx.lineTo(px + TILE - 2, py + 30);
    ctx.lineTo(px + TILE - 2, py + TILE);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = C.rockHi;
    ctx.beginPath();
    ctx.moveTo(px + 8, py + 18 + h * 8);
    ctx.lineTo(px + 26, py + 4 + h * 6);
    ctx.lineTo(px + 46, py + 14);
    ctx.lineTo(px + 24, py + 26);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,20,28,0.5)';
    ctx.beginPath();
    ctx.moveTo(px + 24, py + 26);
    ctx.lineTo(px + 18, py + TILE);
    ctx.stroke();
  } else if (name === 'Coral rise') {
    ctx.fillStyle = C.sandLow;
    ctx.fillRect(px, py, TILE, TILE);
    // The step up: a lit top face and a darker front lip.
    ctx.fillStyle = '#7b6644';
    ctx.fillRect(px, py + TILE - 12, TILE, 12);
    ctx.fillStyle = '#dcbd85';
    ctx.fillRect(px + 3, py + 3, TILE - 6, TILE - 14);
    ctx.strokeStyle = 'rgba(255,240,200,0.5)';
    ctx.strokeRect(px + 3.5, py + 3.5, TILE - 7, TILE - 15);
    for (let i = 0; i < 3; i += 1) {
      const cx = px + 12 + hash(x + i, y) * 40;
      const cy = py + 16 + hash(x, y + i) * 26;
      ctx.strokeStyle = i % 2 ? C.coral : '#d98a92';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 8);
      ctx.lineTo(cx - 4, cy - 4);
      ctx.moveTo(cx, cy + 4);
      ctx.lineTo(cx + 7, cy - 6);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
  } else if (name === 'Ruin') {
    ctx.fillStyle = C.sand;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = C.ruin;
    ctx.fillRect(px + 6, py + 18, 22, 34);
    ctx.fillRect(px + 34, py + 30, 22, 22);
    ctx.fillStyle = '#b3a488';
    ctx.fillRect(px + 6, py + 18, 22, 5);
    ctx.fillRect(px + 34, py + 30, 22, 4);
    ctx.strokeStyle = 'rgba(40,36,28,0.4)';
    ctx.strokeRect(px + 6.5, py + 18.5, 21, 33);
    ctx.strokeRect(px + 34.5, py + 30.5, 21, 21);
  } else if (name === 'Planks') {
    ctx.fillStyle = C.waterDeep;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = C.wood;
    for (let i = 0; i < 4; i += 1) ctx.fillRect(px + 2, py + 6 + i * 15, TILE - 4, 11);
    ctx.strokeStyle = 'rgba(40,26,16,0.5)';
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo(px + 2, py + 17 + i * 15);
      ctx.lineTo(px + TILE - 2, py + 17 + i * 15);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = C.sea;
    ctx.fillRect(px, py, TILE, TILE);
  }
  // A faint grid, so tiles read as tiles.
  ctx.strokeStyle = 'rgba(6,16,24,0.16)';
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

// ---- units ----

export function drawUnit(ctx, unit, time, opts = {}) {
  const px = (opts.origin?.x ?? BOARD.x) + unit.x * TILE + TILE / 2;
  const py = (opts.origin?.y ?? BOARD.y) + unit.y * TILE + TILE / 2;
  const bob = Math.sin(time * 2 + unit.bob) * 1.6;
  const s = opts.scale ?? 1;
  ctx.save();
  ctx.translate(px, py + bob * s);
  ctx.scale(unit.facing * s, s);
  // Shadow stays under the feet, unmirrored and un-bobbed.
  ctx.fillStyle = 'rgba(4,12,18,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 22 - bob, 17, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  const main = TEAM_COLOR[unit.team].main;
  const deep = TEAM_COLOR[unit.team].deep;
  const soft = TEAM_COLOR[unit.team].soft;
  const kind = unit.kind;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (kind === 'warden') {
    // Tall shield and a crowned helm.
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.moveTo(-4, 20);
    ctx.lineTo(-4, -10);
    ctx.lineTo(10, -10);
    ctx.lineTo(10, 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.moveTo(-12, 16);
    ctx.lineTo(-12, -12);
    ctx.lineTo(4, -16);
    ctx.lineTo(4, 18);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = soft;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4, -8);
    ctx.lineTo(-4, 12);
    ctx.stroke();
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.arc(12, -20, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.moveTo(6, -24);
    ctx.lineTo(8, -30);
    ctx.lineTo(11, -25);
    ctx.lineTo(14, -31);
    ctx.lineTo(16, -25);
    ctx.lineTo(18, -29);
    ctx.lineTo(18, -22);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'harpooner') {
    // A long spear and a coil of rope.
    ctx.strokeStyle = main;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-14, 22);
    ctx.lineTo(20, -20);
    ctx.stroke();
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.moveTo(20, -20);
    ctx.lineTo(12, -16);
    ctx.lineTo(16, -10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = deep;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-4, 6, 8, 0.4, 4.4);
    ctx.stroke();
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.arc(-2, 2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.moveTo(-8, 8);
    ctx.lineTo(-6, 18);
    ctx.lineTo(2, 18);
    ctx.lineTo(4, 8);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'stormcaller') {
    // A staff with a ring of lightning.
    ctx.strokeStyle = deep;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(8, 20);
    ctx.lineTo(12, -14);
    ctx.stroke();
    ctx.strokeStyle = main;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(12, -20, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.moveTo(12, -24);
    ctx.lineTo(9, -19);
    ctx.lineTo(13, -19);
    ctx.lineTo(10, -14);
    ctx.lineTo(16, -20);
    ctx.lineTo(12, -20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.moveTo(-8, 18);
    ctx.lineTo(-4, -2);
    ctx.lineTo(4, 4);
    ctx.lineTo(2, 18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.arc(-1, -8, 6, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'mender') {
    // A lantern and a satchel.
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.moveTo(-8, 18);
    ctx.lineTo(-6, -4);
    ctx.lineTo(4, -4);
    ctx.lineTo(6, 18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.arc(-1, -12, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = deep;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, 18);
    ctx.lineTo(8, 2);
    ctx.stroke();
    ctx.fillStyle = '#ffe9a8';
    roundRect(ctx, 3, 2, 11, 12, 2);
    ctx.fill();
    ctx.strokeStyle = deep;
    ctx.strokeRect(3.5, 2.5, 10, 11);
    ctx.fillStyle = 'rgba(255,240,180,0.35)';
    ctx.beginPath();
    ctx.arc(8.5, 8, 12, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'hound') {
    // Low, lean, finned.
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.moveTo(-16, 12);
    ctx.quadraticCurveTo(-10, -2, 2, -2);
    ctx.quadraticCurveTo(12, -2, 18, 8);
    ctx.lineTo(18, 14);
    ctx.lineTo(10, 12);
    ctx.lineTo(6, 18);
    ctx.lineTo(2, 12);
    ctx.lineTo(-6, 18);
    ctx.lineTo(-9, 11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.moveTo(2, -2);
    ctx.lineTo(-2, -14);
    ctx.lineTo(8, -4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1a0f26';
    ctx.beginPath();
    ctx.arc(15, 4, 1.8, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'shell') {
    // A hunched dome of shell.
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.arc(0, 8, 18, Math.PI, 0);
    ctx.lineTo(18, 18);
    ctx.lineTo(-18, 18);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = deep;
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * 7, 8 + Math.abs(i) * 2);
      ctx.quadraticCurveTo(i * 6, -2, i * 4, -8 + Math.abs(i) * 3);
      ctx.stroke();
    }
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.arc(0, 2, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'priest') {
    // A tall hood, a spiral hat, a staff.
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.moveTo(-10, 20);
    ctx.quadraticCurveTo(-8, -8, 0, -12);
    ctx.quadraticCurveTo(8, -8, 10, 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.arc(0, -14, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = soft;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -16, 10, Math.PI * 0.15, Math.PI * 1.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -20, 5, Math.PI * 0.1, Math.PI * 1.3);
    ctx.stroke();
    ctx.strokeStyle = main;
    ctx.beginPath();
    ctx.moveTo(10, 20);
    ctx.lineTo(10, -8);
    ctx.stroke();
  } else if (kind === 'lurker') {
    // A fin and a pair of eyes just above the waterline.
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.moveTo(-8, 16);
    ctx.quadraticCurveTo(0, -18, 12, 6);
    ctx.quadraticCurveTo(2, 4, -8, 16);
    ctx.fill();
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.moveTo(-14, 16);
    ctx.quadraticCurveTo(-4, 2, 8, 12);
    ctx.quadraticCurveTo(-4, 12, -14, 18);
    ctx.fill();
    ctx.fillStyle = '#ff9bd4';
    ctx.beginPath();
    ctx.arc(4, 8, 2, 0, Math.PI * 2);
    ctx.arc(-2, 10, 1.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'brute') {
    // Broad shoulders and huge arms.
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.moveTo(-14, 20);
    ctx.lineTo(-10, -6);
    ctx.lineTo(6, -8);
    ctx.lineTo(12, 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.arc(10, 4, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.arc(-2, -14, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.moveTo(-7, -18);
    ctx.lineTo(-12, -26);
    ctx.lineTo(-2, -20);
    ctx.lineTo(2, -28);
    ctx.lineTo(4, -19);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'echo') {
    // A crown of coral and a face made of rings.
    ctx.strokeStyle = main;
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(0, 2, 8 + i * 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.arc(0, 2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.arc(-2, 0, 1.6, 0, Math.PI * 2);
    ctx.arc(3, 2, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = main;
    ctx.beginPath();
    ctx.moveTo(-10, 14);
    ctx.lineTo(0, 18);
    ctx.lineTo(10, 14);
    ctx.stroke();
  } else if (kind === 'lastkeeper') {
    // A lighthouse-tall figure, a lamp where its heart is.
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.moveTo(-10, 20);
    ctx.lineTo(-6, -14);
    ctx.lineTo(6, -14);
    ctx.lineTo(10, 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.moveTo(-12, 16);
    ctx.lineTo(-8, -10);
    ctx.lineTo(0, -18);
    ctx.lineTo(8, -10);
    ctx.lineTo(12, 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff4c2';
    ctx.beginPath();
    ctx.arc(0, -2, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,240,180,0.32)';
    ctx.beginPath();
    ctx.arc(0, -2, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = soft;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-14, -18);
    ctx.lineTo(0, -26);
    ctx.lineTo(14, -18);
    ctx.stroke();
  }

  // Status marks ride above the head, unmirrored.
  ctx.restore();
  const markY = py - 34 + bob * s;
  if (unit.soaked > 0) {
    ctx.fillStyle = '#7fd0ff';
    ctx.beginPath();
    ctx.moveTo(px - 14, markY - 4);
    ctx.quadraticCurveTo(px - 10, markY + 2, px - 14, markY + 2);
    ctx.quadraticCurveTo(px - 18, markY + 2, px - 14, markY - 4);
    ctx.fill();
  }
  if (unit.guard > 0) {
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 10, markY - 4);
    ctx.lineTo(px + 16, markY);
    ctx.lineTo(px + 10, markY + 5);
    ctx.lineTo(px + 4, markY);
    ctx.closePath();
    ctx.stroke();
  }
  if (unit.clotted > 0) {
    ctx.fillStyle = '#c9b1ff';
    ctx.beginPath();
    ctx.arc(px + 18, markY - 2, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHpBar(ctx, unit) {
  if (!unit.alive) return;
  const px = BOARD.x + unit.x * TILE + TILE / 2;
  const py = BOARD.y + unit.y * TILE + 8;
  const w = 40;
  const ratio = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(4,12,18,0.7)';
  roundRect(ctx, px - w / 2 - 1, py - 1, w + 2, 7, 3);
  ctx.fill();
  ctx.fillStyle = ratio > 0.5 ? (unit.team === 'crew' ? C.gold : C.foe) : ratio > 0.25 ? C.warn : C.bad;
  roundRect(ctx, px - w / 2, py, w * ratio, 5, 2.5);
  ctx.fill();
}

// ---- overlays ----

function drawOverlays(ctx, state, view) {
  const time = view.time;
  // Movement tiles.
  if (view.moveTiles) {
    for (const cell of view.moveTiles.values()) {
      const px = BOARD.x + cell.x * TILE;
      const py = BOARD.y + cell.y * TILE;
      ctx.fillStyle = 'rgba(242,193,78,0.16)';
      ctx.fillRect(px, py, TILE, TILE);
      ctx.strokeStyle = 'rgba(242,193,78,0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
      if (view.hoverTile && view.hoverTile.x === cell.x && view.hoverTile.y === cell.y) {
        ctx.fillStyle = 'rgba(242,193,78,0.28)';
        ctx.fillRect(px, py, TILE, TILE);
      }
    }
  }
  // Target tiles.
  if (view.targetTiles) {
    const pulse = 0.5 + Math.sin(time * 5) * 0.2;
    for (const cell of view.targetTiles) {
      const px = BOARD.x + cell.x * TILE;
      const py = BOARD.y + cell.y * TILE;
      ctx.fillStyle = `rgba(255,110,110,${0.16 + pulse * 0.1})`;
      ctx.fillRect(px, py, TILE, TILE);
      ctx.strokeStyle = 'rgba(255,140,140,0.8)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 2, py + 2, TILE - 4, TILE - 4);
      const hovered = view.hoverTile && view.hoverTile.x === cell.x && view.hoverTile.y === cell.y;
      if (hovered) {
        ctx.strokeStyle = '#ffd6d6';
        ctx.strokeRect(px + 5, py + 5, TILE - 10, TILE - 10);
      }
    }
  }
  // Hovered tile outline.
  if (view.hoverTile && view.hoverTile.x >= 0 && view.hoverTile.x < COLS && view.hoverTile.y >= 0 && view.hoverTile.y < ROWS) {
    const px = BOARD.x + view.hoverTile.x * TILE;
    const py = BOARD.y + view.hoverTile.y * TILE;
    ctx.strokeStyle = 'rgba(236,230,214,0.65)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 2, py + 2, TILE - 4, TILE - 4);
  }
  // Selected unit brackets.
  const sel = state.units.find((u) => u.id === state.selected);
  if (sel) {
    const px = BOARD.x + sel.x * TILE;
    const py = BOARD.y + sel.y * TILE;
    const o = 3 + Math.sin(time * 4) * 1.5;
    ctx.strokeStyle = C.goldSoft;
    ctx.lineWidth = 2.5;
    const corners = [
      [px - o, py - o, 1, 1],
      [px + TILE + o, py - o, -1, 1],
      [px - o, py + TILE + o, 1, -1],
      [px + TILE + o, py + TILE + o, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * 12, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * 12);
      ctx.stroke();
    }
  }
  // The active foe during the enemy phase.
  if (state.phase === 'foe' && view.activeFoe) {
    const foe = state.units.find((u) => u.id === view.activeFoe);
    if (foe && foe.alive) {
      const px = BOARD.x + foe.x * TILE;
      const py = BOARD.y + foe.y * TILE;
      ctx.strokeStyle = C.foe;
      ctx.lineWidth = 2;
      ctx.strokeRect(px - 2, py - 2, TILE + 4, TILE + 4);
    }
  }
}

function drawPreview(ctx, state, view) {
  if (!view.preview) return;
  const { target, chance, reasons, dmg, parts, x, y } = view.preview;
  const px = BOARD.x + x * TILE;
  const py = BOARD.y + y * TILE;
  const w = 196;
  const h = 64 + reasons.length * 15 + parts.length * 13;
  let bx = px + TILE + 8;
  let by = py - h / 2 + TILE / 2;
  if (bx + w > BOARD.x + BOARD.w) bx = px - w - 8;
  by = Math.max(BOARD.y + 4, Math.min(BOARD.y + BOARD.h - h - 4, by));
  ctx.fillStyle = 'rgba(8,20,32,0.94)';
  roundRect(ctx, bx, by, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.stroke();
  text(ctx, target.cls.name, bx + 10, by + 20, 13, C.text, { weight: 600 });
  const hitColor = chance >= 75 ? C.good : chance >= 50 ? C.warn : C.bad;
  text(ctx, `${chance}%`, bx + 10, by + 42, 20, hitColor, { weight: 700 });
  text(ctx, `${dmg} dmg`, bx + 62, by + 42, 18, C.text, { weight: 600 });
  let ly = by + 60;
  for (const r of reasons) {
    text(ctx, r.label, bx + 10, ly, 11, C.dim);
    text(ctx, r.value > 0 ? `+${r.value}` : `${r.value}`, bx + w - 10, ly, 11, r.value > 0 ? C.good : C.bad, { align: 'right' });
    ly += 15;
  }
  ctx.strokeStyle = C.lineSoft;
  ctx.beginPath();
  ctx.moveTo(bx + 10, ly - 6);
  ctx.lineTo(bx + w - 10, ly - 6);
  ctx.stroke();
  for (const p of parts) {
    text(ctx, p.label, bx + 10, ly + 8, 11, C.dim);
    text(ctx, String(p.value), bx + w - 10, ly + 8, 11, C.text, { align: 'right' });
    ly += 13;
  }
}

// ---- effects ----

function drawEffects(ctx, fx) {
  for (const item of fx.items) {
    const k = item.life / item.max;
    if (item.kind === 'number') {
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 1.6);
      text(ctx, item.text, item.x, item.y - (1 - k) * 26, item.size, item.color, { align: 'center', weight: 700, font: FONTS.mono });
      ctx.restore();
    } else if (item.kind === 'ring') {
      ctx.save();
      ctx.globalAlpha = k * 0.8;
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 3 * k + 1;
      ctx.beginPath();
      ctx.arc(item.x, item.y, (1 - k) * 34 + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (item.kind === 'burst') {
      ctx.save();
      ctx.globalAlpha = k;
      ctx.fillStyle = item.color;
      const n = item.big ? 10 : 6;
      for (let i = 0; i < n; i += 1) {
        const a = (i / n) * Math.PI * 2 + 0.4;
        const r = (1 - k) * (item.big ? 30 : 18) + 3;
        ctx.beginPath();
        ctx.arc(item.x + Math.cos(a) * r, item.y + Math.sin(a) * r, (item.big ? 3 : 2) * k + 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (item.kind === 'splash') {
      ctx.save();
      ctx.globalAlpha = k;
      ctx.strokeStyle = item.color;
      for (let i = 0; i < 3; i += 1) {
        const r = (1 - k) * 26 + i * 6;
        ctx.beginPath();
        ctx.arc(item.x - 8 + i * 8, item.y + 6, r, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

// ---- the panel ----

function drawTopbar(ctx, state, view) {
  ctx.fillStyle = C.panel;
  ctx.fillRect(TOPBAR.x, TOPBAR.y, TOPBAR.w, TOPBAR.h);
  ctx.fillStyle = C.lineSoft;
  ctx.fillRect(0, TOPBAR.h - 1, VIEW.w, 1);
  text(ctx, 'SALTWAKE', 24, 42, 26, C.text, { font: FONTS.display, weight: 700 });
  text(ctx, 'the drowned coast', 24, 60, 11, C.faint, { font: FONTS.display });
  // Round and phase, centered.
  const mid = VIEW.w / 2;
  text(ctx, `ROUND ${state.round}`, mid, 30, 13, C.dim, { align: 'center', weight: 600 });
  const phase = state.result ? (state.result === 'won' ? 'CLEARED' : 'LOST') : state.phase === 'crew' ? 'YOUR MOVE' : 'THE DROWNED MOVE';
  const phaseColor = state.result ? (state.result === 'won' ? C.gold : C.bad) : state.phase === 'crew' ? C.gold : C.foe;
  text(ctx, phase, mid, 56, 24, phaseColor, { align: 'center', weight: 700, font: FONTS.display });
  // The tide in the top bar too: pips to the next rise.
  const untilTide = 4 - ((state.round - 1) % 4);
  text(ctx, `TIDE IN ${untilTide}`, VIEW.w - 118, 46, 12, C.waterHi, { align: 'right', weight: 600 });
  for (let i = 0; i < 4; i += 1) {
    ctx.fillStyle = i < untilTide ? C.waterHi : C.line;
    ctx.beginPath();
    ctx.arc(VIEW.w - 108 + i * 12, 42, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  text(ctx, view.muted ? 'M · sound off' : 'M · sound', VIEW.w - 24, 62, 10, C.faint, { align: 'right' });
  text(ctx, 'H · help', VIEW.w - 98, 62, 10, C.faint, { align: 'right' });
}

function drawPanel(ctx, state, view) {
  const x = PANEL.x;
  const y = PANEL.y;
  ctx.fillStyle = C.panel;
  roundRect(ctx, x, y, PANEL.w, PANEL.h, 8);
  ctx.fill();
  ctx.strokeStyle = C.lineSoft;
  ctx.stroke();
  let cy = y + 30;
  text(ctx, state.enc.name, x + 18, cy, 22, C.text, { font: FONTS.display, weight: 700 });
  text(ctx, state.enc.subtitle, x + 18, cy + 18, 11.5, C.faint);
  cy += 34;

  // Tide gauge.
  ctx.fillStyle = C.panelHi;
  roundRect(ctx, x + 14, cy, PANEL.w - 28, 54, 6);
  ctx.fill();
  text(ctx, 'THE TIDE', x + 26, cy + 17, 10, C.dim, { weight: 700 });
  const untilTide = 4 - ((state.round - 1) % 4);
  const deep = state.map.rows.flat().filter((c) => c === '=').length;
  const shallow = state.map.rows.flat().filter((c) => c === '~').length;
  text(ctx, `${deep} sea · ${shallow} shelves`, x + PANEL.w - 26, cy + 17, 10, C.faint, { align: 'right' });
  // A little waterline: how far the sea has climbed.
  ctx.fillStyle = C.waterDeep;
  ctx.fillRect(x + 26, cy + 25, PANEL.w - 52, 4);
  ctx.fillStyle = C.waterHi;
  const frac = Math.min(1, (state.round - 1) / 12);
  ctx.fillRect(x + 26, cy + 25, (PANEL.w - 52) * (0.25 + frac * 0.75), 4);
  text(ctx, `rises in ${untilTide} round${untilTide === 1 ? '' : 's'}`, x + 26, cy + 46, 12, C.waterHi, { weight: 600 });
  cy += 70;

  const sel = state.units.find((u) => u.id === state.selected);
  if (sel) {
    drawUnitCard(ctx, sel, x, cy, view, state);
  } else {
    // Force summary, both sides.
    text(ctx, 'THE CREW', x + 18, cy + 6, 11, C.gold, { weight: 700 });
    let fx = x + 18;
    for (const u of state.units.filter((u2) => u2.team === 'crew')) {
      drawChip(ctx, u, fx, cy + 18, 44, view);
      fx += 52;
    }
    text(ctx, 'THE DROWNED', x + 18, cy + 100, 11, C.foe, { weight: 700 });
    fx = x + 18;
    let fy = cy + 112;
    for (const u of state.units.filter((u2) => u2.team === 'foe' && u2.alive)) {
      drawChip(ctx, u, fx, fy, 44, view);
      fx += 52;
      if (fx > x + PANEL.w - 60) {
        fx = x + 18;
        fy += 56;
      }
    }
    text(ctx, 'Click a crew member to wake her.', x + 18, y + PANEL.h - 130, 11.5, C.faint);
  }

  // Log: short lines only, wrapped to the panel, newest four kept.
  const logY = y + PANEL.h - 108;
  ctx.strokeStyle = C.lineSoft;
  ctx.beginPath();
  ctx.moveTo(x + 16, logY - 8);
  ctx.lineTo(x + PANEL.w - 16, logY - 8);
  ctx.stroke();
  const lines = [];
  for (const line of state.log.slice(-4)) {
    const tone = line.tone === 'good' ? C.good : line.tone === 'bad' ? C.bad : line.tone === 'round' ? C.gold : line.tone === 'foe' ? C.foeSoft : C.dim;
    const pieces = wrap(ctx, line.text, PANEL.w - 62, 10.5);
    pieces.forEach((piece, i) => lines.push({ text: i === 0 ? `R${line.round}  ${piece}` : `      ${piece}`, tone, first: i === 0 }));
  }
  lines.slice(-4).forEach((line, i) => {
    text(ctx, line.text, x + 18, logY + 12 + i * 17, 10.5, line.tone, { alpha: line.first ? 1 : 0.75 });
  });
}

function wrap(ctx, str, maxW, size) {
  ctx.save();
  ctx.font = `400 ${size}px ${FONTS.ui}`;
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxW && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  ctx.restore();
  return lines;
}

function drawChip(ctx, unit, x, y, size, view) {
  ctx.fillStyle = unit.alive ? C.panelHi : '#0c1620';
  roundRect(ctx, x, y, size, size + 12, 5);
  ctx.fill();
  ctx.strokeStyle = unit.alive ? (unit.team === 'crew' ? 'rgba(242,193,78,0.5)' : 'rgba(192,123,255,0.5)') : C.lineSoft;
  ctx.stroke();
  if (unit.alive) {
    // A tiny unit silhouette: reuse the unit drawing at a small scale, clipped to the card.
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, x, y, size, size, 5);
    ctx.clip();
    drawUnitInRect(ctx, unit, x + size / 2, y + size / 2 + 2, 0.52, view.time);
    ctx.restore();
    ctx.fillStyle = 'rgba(4,12,18,0.6)';
    ctx.fillRect(x + 4, y + size - 2, size - 8, 4);
    ctx.fillStyle = unit.team === 'crew' ? C.gold : C.foe;
    ctx.fillRect(x + 4, y + size - 2, (size - 8) * (unit.hp / unit.maxHp), 4);
    if (unit.spent) {
      ctx.fillStyle = 'rgba(8,20,32,0.55)';
      roundRect(ctx, x, y, size, size, 5);
      ctx.fill();
    }
  } else {
    text(ctx, '×', x + size / 2, y + size / 2 + 6, 18, C.faint, { align: 'center' });
  }
  text(ctx, unit.cls.name.split(' ')[0].slice(0, 8), x + size / 2, y + size + 10, 8, unit.alive ? C.dim : C.faint, { align: 'center' });
}

// Like drawUnit, but centered on an arbitrary screen point (for the panel chips).
function drawUnitInRect(ctx, unit, cx, cy, scale, time) {
  drawUnit(ctx, { ...unit, x: 0, y: 0 }, time, { scale, origin: { x: cx - TILE / 2, y: cy - TILE / 2 } });
}

// The clickable rectangle of ability button i, shared with the scene so a click lands
// where the button is drawn. The unit card always starts this far below the panel top.
export const CARD_Y = PANEL.y + 134;

export function abilityButtonRect(i) {
  return { x: PANEL.x + 26, y: CARD_Y + 92 + i * 30, w: PANEL.w - 28 - 24, h: 24 };
}

function drawUnitCard(ctx, unit, x, y, view, state) {
  const w = PANEL.w - 28;
  ctx.fillStyle = C.panelHi;
  roundRect(ctx, x + 14, y, w, 186, 6);
  ctx.fill();
  ctx.strokeStyle = unit.team === 'crew' ? 'rgba(242,193,78,0.35)' : 'rgba(192,123,255,0.35)';
  ctx.stroke();
  text(ctx, unit.cls.name, x + 28, y + 26, 18, C.text, { weight: 700 });
  text(ctx, unit.cls.role, x + 28, y + 42, 10.5, C.dim);
  // HP.
  const barX = x + w - 132;
  text(ctx, `${unit.hp}/${unit.maxHp}`, barX + 108, y + 26, 11, C.text, { align: 'right', weight: 600 });
  ctx.fillStyle = 'rgba(4,12,18,0.7)';
  roundRect(ctx, barX, y + 32, 108, 6, 3);
  ctx.fill();
  ctx.fillStyle = unit.hp / unit.maxHp > 0.5 ? C.good : unit.hp / unit.maxHp > 0.25 ? C.warn : C.bad;
  roundRect(ctx, barX, y + 32, 108 * (unit.hp / unit.maxHp), 6, 3);
  ctx.fill();
  // Stats row.
  const stats = [
    ['ATK', unit.atk],
    ['DEF', unit.def],
    ['MOVE', unit.move],
    ['RANGE', unit.rmin === unit.rmax ? `${unit.rmax}` : `${unit.rmin}-${unit.rmax}`],
  ];
  stats.forEach(([label, value], i) => {
    const sx = x + 28 + i * 64;
    text(ctx, label, sx, y + 62, 8.5, C.faint, { weight: 700 });
    text(ctx, String(value), sx, y + 76, 15, C.text, { weight: 600 });
  });
  // Statuses: one right-aligned line under the HP bar, last word first.
  const statuses = [];
  if (unit.soaked > 0) statuses.push({ label: `soaked ${unit.soaked}`, color: '#7fd0ff' });
  if (unit.guard > 0) statuses.push({ label: `braced ${unit.guard}`, color: C.gold });
  if (unit.clotted > 0) statuses.push({ label: `clotted ${unit.clotted}`, color: '#c9b1ff' });
  let rx = x + w - 14;
  for (let i = statuses.length - 1; i >= 0; i -= 1) {
    const s = statuses[i];
    text(ctx, s.label, rx, y + 54, 9.5, s.color, { align: 'right', weight: 600 });
    ctx.save();
    ctx.font = `600 9.5px ${FONTS.ui}`;
    rx -= ctx.measureText(s.label).width + 10;
    ctx.restore();
  }
  // Ability buttons. Their rectangles come from abilityButtonRect so clicks match them.
  const abilities = unit.cls.abilities;
  const usable = unit.team === 'crew' && !unit.spent && state.phase === 'crew';
  const armed = view.ability;
  abilities.forEach((key2, i) => {
    const ab = ABILITIES[key2];
    const r = abilityButtonRect(i);
    const active = armed === key2;
    ctx.fillStyle = active ? 'rgba(242,193,78,0.22)' : C.panel;
    roundRect(ctx, r.x, r.y, r.w, r.h, 4);
    ctx.fill();
    ctx.strokeStyle = active ? C.gold : C.line;
    ctx.stroke();
    text(ctx, `${i + 1}`, r.x + 10, r.y + 16, 10, usable ? C.gold : C.faint, { weight: 700, font: FONTS.mono });
    text(ctx, ab.name, r.x + 26, r.y + 16, 11.5, usable ? C.text : C.dim, { weight: 600 });
    const cd = unit.cooldowns?.[key2] ?? 0;
    if (cd > 0) text(ctx, `ready in ${cd}`, r.x + r.w - 10, r.y + 16, 9.5, C.warn, { align: 'right' });
  });
  // One description slot: the armed ability's text, else the unit's flavour, wrapped to two lines.
  const desc = armed ? ABILITIES[armed].desc : unit.cls.blurb;
  wrap(ctx, desc, w - 42, 10).slice(0, 2).forEach((line, i) => {
    text(ctx, line, x + 28, y + 156 + i * 12, 10, armed ? C.goldSoft : C.dim);
  });
  text(ctx, 'Right-click: back · Enter: act · E: end turn', x + 28, y + 184, 9, C.faint);
}

function drawHint(ctx, view) {
  ctx.fillStyle = C.sea;
  ctx.fillRect(HINTBAR.x, HINTBAR.y, HINTBAR.w, HINTBAR.h);
  ctx.fillStyle = C.lineSoft;
  ctx.fillRect(0, HINTBAR.y, VIEW.w, 1);
  const hints = view.hints ?? [];
  text(ctx, hints.join('   ·   '), 24, HINTBAR.y + 34, 12, C.dim);
  // Terrain hover, at the right.
  if (view.hoverTile) {
    const t = tile(view.state, view.hoverTile.x, view.hoverTile.y);
    if (t) text(ctx, `${t.name}: ${t.note}`, VIEW.w - 24, HINTBAR.y + 34, 11, C.faint, { align: 'right' });
  }
}

// ---- the whole battle screen ----

export function drawBattle(ctx, state, view) {
  ctx.save();
  const shake = view.fx ? view.fx.shake : 0;
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  // Sea backdrop.
  ctx.fillStyle = C.ink;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Board frame.
  ctx.fillStyle = C.panel;
  roundRect(ctx, BOARD.x - 6, BOARD.y - 6, BOARD.w + 12, BOARD.h + 12, 10);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.stroke();
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) drawTile(ctx, state, x, y, view.time);
  }
  // A soft vignette on the board edges.
  const grad = ctx.createRadialGradient(BOARD.x + BOARD.w / 2, BOARD.y + BOARD.h / 2, BOARD.h * 0.35, BOARD.x + BOARD.w / 2, BOARD.y + BOARD.h / 2, BOARD.h * 0.85);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(4,10,16,0.35)');
  ctx.fillStyle = grad;
  ctx.fillRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);

  drawOverlays(ctx, state, view);

  // Units, crew first so the drowned stand above them.
  const order = [...state.units].sort((a, b) => (a.alive === b.alive ? (a.team === 'crew' ? -1 : 1) : a.alive ? -1 : 1) || a.y - b.y);
  for (const unit of order) {
    if (!unit.alive) continue;
    drawUnit(ctx, unit, view.time);
    drawHpBar(ctx, unit);
  }

  drawPreview(ctx, state, view);
  if (view.fx) drawEffects(ctx, view.fx);
  if (view.fx && view.fx.flash > 0) {
    ctx.fillStyle = `rgba(120,200,220,${view.fx.flash * 0.35})`;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  }
  ctx.restore();

  drawTopbar(ctx, state, view);
  drawPanel(ctx, state, view);

  // Banner over the board: round changes and tide warnings.
  if (view.banner && view.banner.life > 0) {
    const k = Math.min(1, view.banner.life * 2);
    ctx.save();
    ctx.globalAlpha = k;
    ctx.fillStyle = 'rgba(8,20,32,0.82)';
    roundRect(ctx, BOARD.x + BOARD.w / 2 - 190, BOARD.y + 18, 380, 46, 8);
    ctx.fill();
    ctx.strokeStyle = view.banner.color ?? C.gold;
    ctx.stroke();
    text(ctx, view.banner.text, BOARD.x + BOARD.w / 2, BOARD.y + 48, 18, view.banner.color ?? C.gold, { align: 'center', weight: 700, font: FONTS.display });
    ctx.restore();
  }

  drawHint(ctx, view);

  if (view.overlay === 'won' || view.overlay === 'lost') drawEnd(ctx, state, view);

  if (view.help) drawHelp(ctx);
}

function drawEnd(ctx, state, view) {
  const won = view.overlay === 'won';
  ctx.fillStyle = 'rgba(6,14,22,0.78)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const w = 520;
  const h = 300;
  const x = (VIEW.w - w) / 2;
  const y = (VIEW.h - h) / 2;
  ctx.fillStyle = C.panel;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = won ? C.gold : C.bad;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, won ? 'THE LIGHT HOLDS' : 'THE LIGHT GOES OUT', VIEW.w / 2, y + 62, 30, won ? C.gold : C.bad, { align: 'center', font: FONTS.display, weight: 700 });
  text(ctx, won ? `${state.enc.name} is cleared.` : 'The crew is lost to the drowned coast.', VIEW.w / 2, y + 94, 14, C.text, { align: 'center' });
  const s = state.statistics;
  const lines = [
    `Rounds: ${Math.max(1, state.round)}`,
    `Damage dealt: ${s.dealt}`,
    `Damage taken: ${s.taken}`,
    `Drowned cleared: ${s.kills}`,
  ];
  lines.forEach((line, i) => text(ctx, line, VIEW.w / 2 - 160, y + 132 + i * 24, 13, C.dim));
  text(ctx, won && view.hasNext ? 'Click or press Enter: next shore' : 'Click or press Enter: back to the title', VIEW.w / 2, y + h - 34, 14, C.text, { align: 'center', weight: 600 });
}

export function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(6,14,22,0.86)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const w = 760;
  const h = 520;
  const x = (VIEW.w - w) / 2;
  const y = (VIEW.h - h) / 2;
  ctx.fillStyle = C.panel;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.stroke();
  text(ctx, 'How to play', x + 34, y + 50, 26, C.text, { font: FONTS.display, weight: 700 });
  const lines = [
    ['Goal', 'Clear every drowned thing from the board. If the whole crew falls, the light goes out.'],
    ['Turns', 'A round is: your crew move (in any order you like), then the drowned move.'],
    ['Move', 'Click a crew member, then a highlighted tile. You may undo a move with Backspace.'],
    ['Act', 'Click a foe in range to strike, or press 1-4 for an ability, then pick its target.'],
    ['Preview', 'Hover a foe before you strike: the box lists hit chance and damage, with reasons.'],
    ['Tide', 'Every 4th round the sea climbs. Surf becomes shallows, shallows become deep water.'],
    ['Drowning', 'A unit pushed into deep water is lost. Use it. Beware it.'],
    ['Terrain', 'Coral rises give high ground (+15% to hit). Ruins are cover (-20%). Wet ground soaks.'],
    ['Soaked', 'Soaked units take +3 damage and double from Chain Lightning. Salt or dry land clears it.'],
    ['Keys', 'Enter confirm · Esc/right-click back · Tab next crew · E end turn · M mute · R restart'],
  ];
  lines.forEach(([label, body], i) => {
    text(ctx, label, x + 34, y + 96 + i * 40, 13, C.gold, { weight: 700 });
    text(ctx, body, x + 140, y + 96 + i * 40, 12.5, C.text, {});
  });
  text(ctx, 'Click anywhere or press H to close.', x + w / 2, y + h - 26, 12, C.dim, { align: 'center' });
}

// ---- title ----

export function drawTitle(ctx, time, opts = {}) {
  ctx.fillStyle = C.ink;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Layered sea.
  for (let i = 0; i < 4; i += 1) {
    const y = 470 + i * 40;
    ctx.fillStyle = ['#123348', '#0f2a3c', '#0c2232', '#0a1c2a'][i];
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= VIEW.w; x += 20) {
      ctx.lineTo(x, y + Math.sin(x * 0.012 + time * (0.6 + i * 0.2) + i) * (6 + i * 2));
    }
    ctx.lineTo(VIEW.w, VIEW.h);
    ctx.lineTo(0, VIEW.h);
    ctx.closePath();
    ctx.fill();
  }
  // The lighthouse on its rock.
  const lx = VIEW.w - 250;
  const ly = 300;
  ctx.fillStyle = '#1b2b36';
  ctx.beginPath();
  ctx.moveTo(lx - 90, 470);
  ctx.quadraticCurveTo(lx - 30, 420, lx - 6, 460);
  ctx.lineTo(lx + 70, 470);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d8cfc0';
  ctx.beginPath();
  ctx.moveTo(lx - 26, 462);
  ctx.lineTo(lx - 16, 300);
  ctx.lineTo(lx + 18, 300);
  ctx.lineTo(lx + 28, 462);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#b04a4a';
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.moveTo(lx - 23 + i * 0.6, 440 - i * 44);
    ctx.lineTo(lx - 21 + i * 0.6, 428 - i * 44);
    ctx.lineTo(lx + 25 - i * 0.5, 428 - i * 44);
    ctx.lineTo(lx + 24 - i * 0.5, 440 - i * 44);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#26323a';
  ctx.beginPath();
  ctx.moveTo(lx - 30, 300);
  ctx.lineTo(lx - 24, 282);
  ctx.lineTo(lx + 26, 282);
  ctx.lineTo(lx + 32, 300);
  ctx.closePath();
  ctx.fill();
  // The lamp and its sweep.
  const glow = 0.65 + Math.sin(time * 1.6) * 0.15;
  const sweep = (time * 0.35) % (Math.PI * 2);
  ctx.save();
  ctx.globalAlpha = 0.18 * glow;
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.moveTo(lx + 1, 292);
  ctx.lineTo(lx + 1 + Math.cos(sweep) * 700, 292 + Math.sin(sweep) * 120 - 40);
  ctx.lineTo(lx + 1 + Math.cos(sweep) * 700, 292 + Math.sin(sweep) * 120 + 40);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fff4c2';
  ctx.beginPath();
  ctx.arc(lx + 1, 292, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,240,180,0.25)';
  ctx.beginPath();
  ctx.arc(lx + 1, 292, 30 + Math.sin(time * 2) * 4, 0, Math.PI * 2);
  ctx.fill();

  // Title.
  text(ctx, 'SALTWAKE', 96, 250, 92, C.text, { font: FONTS.display, weight: 700 });
  text(ctx, 'a turn-based tactics game of the drowned coast', 100, 296, 20, C.dim, { font: FONTS.display });
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(100, 322);
  ctx.lineTo(420, 322);
  ctx.stroke();
  text(ctx, 'Three shores. Four survivors. One light.', 100, 360, 15, C.faint);
  if (opts.prompt) {
    const a = 0.6 + Math.sin(time * 3) * 0.25;
    text(ctx, opts.prompt, 100, 420, 17, C.goldSoft, { weight: 600, alpha: a });
  }
  text(ctx, opts.footer ?? 'Click or press Enter to begin   ·   H for how to play   ·   M to mute', 100, 640, 12, C.faint);
  text(ctx, 'made for make.fun', VIEW.w - 24, VIEW.h - 20, 10, C.faint, { align: 'right' });
}
