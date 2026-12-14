// Everything the player sees: the board and its terrain, the units as shapes, the
// overlays for movement and targets, the side panel with the tide and the selected unit,
// the damage preview, floating effects, and the title, victory and defeat screens.
// Pure drawing: it reads the battle state and draws it, and never changes it.
import { VIEW, BOARD, PANEL, TOPBAR, FOOTER, ROWS, COLS, C, FONTS, snapSize, TILE_W, TILE_H, TYPE_SCALE } from './config.js';
import { TERRAIN } from './terrain.js';
import { tile, charTile, unitAt, moveRangeFor, attackScore, aliveUnits, capacityLeft } from './scene-helpers.js';
import { hitChance, damagePreview, canStrike } from './combat.js';
import { dist } from './grid.js';
import { ABILITIES } from './units.js';
import { tileCenter, tilePath, tileCorners, depthOrder } from './board.js';
import { MAPS } from './maps.js';
import { SCALE } from './scale.js';

// Units stand big on the small diamonds: the board reads at a glance from the back of a room.
const UNIT_SCALE = 1.85;
const RAISE = 11; // how far a high tile (coral) or a rock lifts its top face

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
  ctx.font = `${opts.weight ?? 400} ${snapSize(size)}px ${opts.font ?? FONTS.ui}`;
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

// A small isometric block: the top face plus the two front faces, for ruins and decks.
function isoBlock(ctx, cx, cy, hw, hh, up, top, left, right) {
  ctx.fillStyle = left;
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh + up);
  ctx.lineTo(cx - hw, cy + up);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = right;
  ctx.beginPath();
  ctx.moveTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh + up);
  ctx.lineTo(cx + hw, cy + up);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
  ctx.fill();
}

function drawTile(ctx, state, x, y, time) {
  const c = tileCenter(x, y);
  const t = tile(state, x, y);
  const name = t ? t.name : 'Deep water';
  const h = hash(x, y);
  const wobble = Math.sin(time * 1.4 + x * 0.7 + y * 1.3) * 2;
  const lift = name === 'Coral rise' || name === 'Rock' ? RAISE : 0;

  if (lift) {
    // A raised face: the base, then the two front faces of the column.
    const cs = tileCorners(x, y);
    ctx.fillStyle = name === 'Rock' ? '#46545c' : '#a5714a';
    tilePath(ctx, x, y);
    ctx.fill();
    ctx.fillStyle = name === 'Rock' ? '#38454c' : '#96653f';
    ctx.beginPath();
    ctx.moveTo(cs[3].x, cs[3].y);
    ctx.lineTo(cs[2].x, cs[2].y);
    ctx.lineTo(cs[2].x, cs[2].y - lift);
    ctx.lineTo(cs[3].x, cs[3].y - lift);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = name === 'Rock' ? '#5b6a72' : '#b98659';
    ctx.beginPath();
    ctx.moveTo(cs[1].x, cs[1].y);
    ctx.lineTo(cs[2].x, cs[2].y);
    ctx.lineTo(cs[2].x, cs[2].y - lift);
    ctx.lineTo(cs[1].x, cs[1].y - lift);
    ctx.closePath();
    ctx.fill();
  }

  ctx.save();
  ctx.translate(0, -lift);

  if (name === 'Deep water' || name === 'Shallows' || name === 'Surf') {
    const hi = name === 'Deep water' ? '#2b6f8a' : name === 'Shallows' ? '#3e9cb4' : '#56b8cc';
    const lo = name === 'Deep water' ? '#1b4f66' : name === 'Shallows' ? '#2a7e96' : '#3f9fb5';
    const grad = ctx.createLinearGradient(c.x, c.y - TILE_H / 2, c.x, c.y + TILE_H / 2);
    grad.addColorStop(0, hi);
    grad.addColorStop(1, lo);
    ctx.fillStyle = grad;
    tilePath(ctx, x, y);
    ctx.fill();
    ctx.save();
    tilePath(ctx, x, y);
    ctx.clip();
    // Ripple arcs, drifting with the tide.
    ctx.strokeStyle = name === 'Deep water' ? 'rgba(150,210,225,0.20)' : 'rgba(225,250,252,0.34)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 2; i += 1) {
      const r = 10 + i * 12 + wobble;
      ctx.beginPath();
      ctx.arc(c.x - 12 + h * 24 + i * 10, c.y - 4 + ((h * 22 + i * 16 + time * 5) % 26), r, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
    if (name === 'Surf') {
      ctx.fillStyle = 'rgba(226,250,252,0.55)';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + 8 + wobble * 0.4, 24, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(226,250,252,0.75)';
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(c.x - 14 + i * 14 + h * 6, c.y + 2 + h * 8, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (name === 'Shallows') {
      ctx.fillStyle = 'rgba(239,211,154,0.35)';
      ctx.beginPath();
      ctx.ellipse(c.x - 8 + h * 16, c.y + 3 - h * 5, 14, 5, h, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.50)';
    for (let i = 0; i < 2; i += 1) {
      ctx.fillRect(c.x - 16 + hash(x + i, y * 3) * 32, c.y - 4 + hash(x * 5, y + i) * 10, 1.6, 1.6);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  } else if (name === 'Sand' || name === 'Wet sand') {
    const grad = ctx.createLinearGradient(c.x, c.y - TILE_H / 2, c.x, c.y + TILE_H / 2);
    grad.addColorStop(0, name === 'Wet sand' ? C.wet : C.sandHi);
    grad.addColorStop(0.55, name === 'Wet sand' ? C.sandLow : C.sand);
    grad.addColorStop(1, name === 'Wet sand' ? '#b39469' : C.sandLow);
    ctx.fillStyle = grad;
    tilePath(ctx, x, y);
    ctx.fill();
    ctx.save();
    tilePath(ctx, x, y);
    ctx.clip();
    if (name === 'Wet sand') {
      ctx.fillStyle = 'rgba(110,170,190,0.28)';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + 4 + wobble, 24, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = name === 'Wet sand' ? 'rgba(70,50,30,0.35)' : 'rgba(120,88,44,0.32)';
    for (let i = 0; i < 5; i += 1) {
      const hx = hash(x * 7 + i, y * 13 + i);
      const hy = hash(x * 11 + i, y * 3 + i);
      ctx.fillRect(c.x - 22 + hx * 44, c.y - 8 + hy * 16, 1.6, 1.6);
    }
    if (h > 0.72) {
      ctx.strokeStyle = 'rgba(120,88,44,0.30)';
      ctx.beginPath();
      ctx.arc(c.x + 6, c.y - 1, 6, 0.2, 1.4);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(90,64,30,0.16)';
  } else if (name === 'Rock') {
    ctx.fillStyle = '#5d6b72';
    tilePath(ctx, x, y);
    ctx.fill();
    ctx.fillStyle = C.rock;
    ctx.beginPath();
    ctx.ellipse(c.x - 6, c.y - 3, 21, 10, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.rockHi;
    ctx.beginPath();
    ctx.ellipse(c.x - 8, c.y - 7, 14, 6, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5f6e76';
    ctx.beginPath();
    ctx.ellipse(c.x + 9, c.y + 2, 13, 6, 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,20,28,0.35)';
  } else if (name === 'Coral rise') {
    ctx.fillStyle = C.sandHi;
    tilePath(ctx, x, y);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,245,215,0.65)';
    tilePath(ctx, x, y);
    ctx.stroke();
    for (let i = 0; i < 3; i += 1) {
      const cx = c.x - 12 + hash(x + i, y) * 24;
      const cy = c.y - 2 + hash(x, y + i) * 6;
      ctx.strokeStyle = i % 2 ? C.coral : '#ff9fae';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 5);
      ctx.lineTo(cx - 4, cy - 5);
      ctx.moveTo(cx, cy + 2);
      ctx.lineTo(cx + 6, cy - 5);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    ctx.strokeStyle = 'rgba(90,60,30,0.18)';
  } else if (name === 'Ruin') {
    const grad = ctx.createLinearGradient(c.x, c.y - TILE_H / 2, c.x, c.y + TILE_H / 2);
    grad.addColorStop(0, C.sandHi);
    grad.addColorStop(1, C.sandLow);
    ctx.fillStyle = grad;
    tilePath(ctx, x, y);
    ctx.fill();
    isoBlock(ctx, c.x - 8, c.y - 2, 12, 6, 10, '#cbbd9d', '#9d8f74', '#b3a488');
    isoBlock(ctx, c.x + 12, c.y + 4, 9, 5, 6, '#c2b394', '#8f8268', '#a89a7c');
    ctx.strokeStyle = 'rgba(90,64,30,0.16)';
  } else if (name === 'Planks') {
    const grad = ctx.createLinearGradient(c.x, c.y - TILE_H / 2, c.x, c.y + TILE_H / 2);
    grad.addColorStop(0, '#2b6f8a');
    grad.addColorStop(1, '#1b4f66');
    ctx.fillStyle = grad;
    tilePath(ctx, x, y);
    ctx.fill();
    for (let i = 0; i < 3; i += 1) {
      tilePath(ctx, x, y, 1 + i * 6);
      ctx.fillStyle = i % 2 ? C.wood : '#a8815a';
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(40,26,16,0.5)';
  } else {
    ctx.fillStyle = C.sea;
    tilePath(ctx, x, y);
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,16,24,0.16)';
  }

  // A faint edge, so tiles read as tiles.
  tilePath(ctx, x, y);
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

// ---- units ----

export function drawUnit(ctx, unit, time, opts = {}) {
  const at = opts.at ?? tileCenter(unit.x, unit.y);
  const px = at.x;
  // `at` is the diamond's centre; the art is drawn around its feet, so lift it until the
  // shadow sits just inside the front half of the tile.
  const s = opts.scale ?? UNIT_SCALE;
  const py = at.y + 8 - 22 * s;
  const bob = Math.sin(time * 2 + unit.bob) * 1.6;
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
  } else {
    // Any other champion keeps her shape: a hooded tall figure with a crown of the sea,
    // the class colour in the crown, so all ten read as one family and none is invisible.
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.moveTo(-11, 20);
    ctx.lineTo(-7, -12);
    ctx.lineTo(7, -12);
    ctx.lineTo(11, 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.moveTo(-9, 16);
    ctx.quadraticCurveTo(0, -22, 9, 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = soft;
    ctx.beginPath();
    ctx.arc(0, -10, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = main;
    ctx.lineWidth = 2;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * 7, -14);
      ctx.lineTo(i * 9, -24 - Math.abs(i) * 3);
      ctx.stroke();
    }
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.arc(-2, -9, 1.4, 0, Math.PI * 2);
    ctx.arc(3, -9, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Status marks ride above the head, unmirrored.
  ctx.restore();
  const markY = py - 43 * s + bob * s;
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
  // The newer states own small marks too: a ward ring, a root, a mark, a blindfold.
  if (unit.ward > 0) {
    ctx.strokeStyle = '#9fe8ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px - 20, markY - 1, 5, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (unit.rooted > 0) {
    ctx.strokeStyle = '#c8a06a';
    ctx.lineWidth = 2;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(px + i * 5, markY + 8);
      ctx.lineTo(px + i * 7, markY + 2);
      ctx.stroke();
    }
  }
  if (unit.marked > 0) {
    ctx.strokeStyle = '#ff8080';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, markY - 8, 4, 0, Math.PI * 2);
    ctx.moveTo(px - 3, markY - 8);
    ctx.lineTo(px + 3, markY - 8);
    ctx.stroke();
  }
  if (unit.blind > 0) {
    ctx.fillStyle = '#9a86c9';
    ctx.fillRect(px - 26, markY - 3, 10, 3);
  }
}

function drawHpBar(ctx, unit) {
  if (!unit.alive) return;
  const c = tileCenter(unit.x, unit.y);
  const py = c.y + 8 - 56 * UNIT_SCALE;
  const w = 36;
  const ratio = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(4,12,18,0.7)';
  roundRect(ctx, c.x - w / 2 - 1, py - 1, w + 2, 7, 3);
  ctx.fill();
  ctx.fillStyle = ratio > 0.5 ? (unit.team === 'crew' ? C.gold : C.foe) : ratio > 0.25 ? C.warn : C.bad;
  roundRect(ctx, c.x - w / 2, py, w * ratio, 5, 2.5);
  ctx.fill();
}

// ---- overlays ----

// Ground decals: where a unit may walk, what it may hit. Drawn under the units.
function drawTints(ctx, state, view) {
  const hovered = (cell) => view.hoverTile && view.hoverTile.x === cell.x && view.hoverTile.y === cell.y;
  // Movement tiles.
  if (view.moveTiles) {
    for (const cell of view.moveTiles.values()) {
      tilePath(ctx, cell.x, cell.y);
      ctx.fillStyle = hovered(cell) ? 'rgba(242,193,78,0.34)' : 'rgba(242,193,78,0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(242,193,78,0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  // Target tiles.
  if (view.targetTiles) {
    const pulse = 0.5 + Math.sin(view.time * 5) * 0.2;
    for (const cell of view.targetTiles) {
      tilePath(ctx, cell.x, cell.y);
      ctx.fillStyle = `rgba(255,110,110,${0.16 + pulse * 0.1})`;
      ctx.fill();
      ctx.strokeStyle = hovered(cell) ? '#ffd6d6' : 'rgba(255,140,140,0.8)';
      ctx.lineWidth = hovered(cell) ? 2.5 : 1.5;
      ctx.stroke();
    }
  }
}

// Marks that ride above the units: hover, selection, the active foe.
function drawMarks(ctx, state, view) {
  const time = view.time;
  // Hovered tile outline.
  if (view.hoverTile && view.hoverTile.x >= 0 && view.hoverTile.x < COLS && view.hoverTile.y >= 0 && view.hoverTile.y < ROWS) {
    tilePath(ctx, view.hoverTile.x, view.hoverTile.y, 2);
    ctx.strokeStyle = 'rgba(236,230,214,0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  // Selected unit: a breathing diamond under it.
  const sel = state.units.find((u) => u.id === state.selected);
  if (sel) {
    const o = 2 + Math.sin(time * 4) * 1.5;
    tilePath(ctx, sel.x, sel.y, -o);
    ctx.strokeStyle = C.goldSoft;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  // The active foe during the enemy phase.
  if (state.phase === 'foe' && view.activeFoe) {
    const foe = state.units.find((u) => u.id === view.activeFoe);
    if (foe && foe.alive) {
      tilePath(ctx, foe.x, foe.y, -2);
      ctx.strokeStyle = C.foe;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  // The champion's next move, telegraphed on the ground before she makes it.
  const tel = view.telegraph;
  if (tel && state.phase === 'crew' && !state.result) {
    const pulse = 0.55 + Math.sin(time * 4) * 0.25;
    if (tel.x !== null && tel.y !== null) {
      tilePath(ctx, tel.x, tel.y, 1);
      ctx.fillStyle = `rgba(255,110,110,${0.12 + pulse * 0.12})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(255,140,140,${pulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      // The ability name sits inside the diamond, never under the banner.
      const c = tileCenter(tel.x, tel.y);
      const label = tel.ability.toUpperCase();
      ctx.save();
      ctx.font = `700 9px ${FONTS.ui}`;
      const tw = ctx.measureText(label).width;
      ctx.restore();
      // At the front corner of the diamond, below the feet of whoever stands there.
      ctx.fillStyle = 'rgba(20,6,10,0.82)';
      roundRect(ctx, c.x - tw / 2 - 6, c.y + 15, tw + 12, 15, 4);
      ctx.fill();
      text(ctx, label, c.x, c.y + 26, 9, '#ffb3b3', { align: 'center', weight: 700 });
    }
    // A short banner under the top bar: who, what, and at whom.
    const bx = BOARD.x + 8;
    const by = BOARD.y + 6;
    const bw = 330;
    ctx.fillStyle = 'rgba(40,12,20,0.96)';
    roundRect(ctx, bx, by, bw, 24, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,110,110,0.5)';
    ctx.stroke();
    text(ctx, `${tel.name} · ${tel.ability}`, bx + 10, by + 16, 12, '#ffd6d6', { weight: 600 });
    if (tel.target) text(ctx, `→ ${tel.target}`, bx + bw - 10, by + 16, 12, '#ff9e9e', { align: 'right', weight: 700 });
  }
}

// The HIT breakdown: the one card that explains an attack before you commit it.
// Hit chance with its modifiers, then DMG with its parts, then whether it KILLs.
function drawPreview(ctx, state, view) {
  if (!view.preview) return;
  const { target, chance, reasons, dmg, parts, x, y } = view.preview;
  const c = tileCenter(x, y);
  const w = 248;
  const rowH = 16;
  const h = 118 + reasons.length * rowH + parts.length * rowH;
  // Sit beside the target, never covering the attacker's tile.
  const sel = state.units.find((u) => u.id === state.selected);
  const from = sel ? tileCenter(sel.x, sel.y) : null;
  let bx = c.x + 96;
  if (bx + w > BOARD.x + BOARD.w - 8 || (from && from.x > c.x)) bx = c.x - w - 96;
  bx = Math.max(BOARD.x + 8, bx);
  let by = c.y - h / 2;
  if (from) by = from.y < c.y ? c.y - h - 40 : c.y + 40;
  by = Math.max(BOARD.y + 8, Math.min(BOARD.y + BOARD.h - h - 8, by));
  ctx.fillStyle = 'rgba(7,19,28,0.96)';
  roundRect(ctx, bx, by, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.stroke();
  // Header: who is under the cursor and how much they have left.
  text(ctx, target.cls.name, bx + 14, by + 24, 18, C.text, { weight: 700 });
  text(ctx, `${Math.max(0, target.hp)}/${target.maxHp}`, bx + w - 14, by + 24, 14, C.dim, { align: 'right', font: FONTS.mono });
  // HIT.
  const hitColor = chance >= 75 ? C.good : chance >= 50 ? C.warn : C.bad;
  text(ctx, 'HIT', bx + 14, by + 50, 10, C.faint, { weight: 700 });
  text(ctx, `${chance}%`, bx + w - 14, by + 54, 28, hitColor, { align: 'right', weight: 700, font: FONTS.mono });
  let ly = by + 70;
  for (const r of reasons) {
    text(ctx, r.label, bx + 14, ly, 14, C.dim);
    text(ctx, r.value > 0 ? `+${r.value}` : `${r.value}`, bx + w - 14, ly, 14, r.value > 0 ? C.good : r.value < 0 ? C.bad : C.dim, { align: 'right', font: FONTS.mono });
    ly += rowH;
  }
  ctx.strokeStyle = C.lineSoft;
  ctx.beginPath();
  ctx.moveTo(bx + 14, ly - 7);
  ctx.lineTo(bx + w - 14, ly - 7);
  ctx.stroke();
  // DMG.
  text(ctx, 'DMG', bx + 14, ly + 10, 10, C.faint, { weight: 700 });
  text(ctx, String(dmg), bx + w - 14, ly + 14, 24, C.text, { align: 'right', weight: 700, font: FONTS.mono });
  ly += 30;
  for (const p of parts) {
    text(ctx, p.label, bx + 14, ly, 14, C.dim);
    text(ctx, String(p.value), bx + w - 14, ly, 14, C.text, { align: 'right', font: FONTS.mono });
    ly += rowH;
  }
  // KILL: the answer, not a hint.
  const left = Math.max(0, target.hp - dmg);
  text(ctx, 'KILL', bx + 14, ly + 4, 10, C.faint, { weight: 700 });
  text(ctx, left <= 0 ? 'YES' : `no, ${left} left`, bx + w - 14, ly + 4, left <= 0 ? 18 : 14, left <= 0 ? C.good : C.dim, { align: 'right', weight: left <= 0 ? 700 : 400 });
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
  // The tide in the top bar too: the ring the sea's front is on, and its three stages.
  const front = Math.min(state.tide?.maxRing ?? 0, state.round - 1);
  text(ctx, `TIDE RING ${front}/${state.tide?.maxRing ?? 0}`, VIEW.w - 118, 46, 12, C.waterHi, { align: 'right', weight: 600 });
  const stage = Math.max(0, Math.min(3, state.round - 1 - front + 1));
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = i < stage ? C.waterHi : C.line;
    ctx.beginPath();
    ctx.arc(VIEW.w - 96 + i * 12, 42, 3.5, 0, Math.PI * 2);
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
  const maxRing = state.tide?.maxRing ?? 0;
  const front = Math.min(maxRing, state.round - 1);
  const deep = state.map.rows.flat().filter((c) => c === '=').length;
  text(ctx, `ring ${front} of ${maxRing} · ${deep} deep`, x + PANEL.w - 26, cy + 17, 10, C.faint, { align: 'right' });
  // A little waterline: how far the sea has climbed, one notch per ring.
  ctx.fillStyle = C.waterDeep;
  ctx.fillRect(x + 26, cy + 25, PANEL.w - 52, 4);
  ctx.fillStyle = C.waterHi;
  const frac = maxRing > 0 ? Math.min(1, front / maxRing) : 0;
  ctx.fillRect(x + 26, cy + 25, (PANEL.w - 52) * Math.max(0.06, frac), 4);
  const rep = state.tideReport;
  text(ctx, rep ? `+${rep.toWet} wet · +${rep.toShallow} shelves · +${rep.toDeep} deep` : 'the sea holds its breath', x + 26, cy + 44, 11, C.waterHi, { weight: 600 });
  text(ctx, 'a ring every round · raised ground stays dry', x + 26, cy + 58, 9, C.faint);
  cy += 70;

  const sel = state.units.find((u) => u.id === state.selected);
  if (sel) {
    drawUnitCard(ctx, sel, x, cy, view, state);
    // The rest of the crew, so the panel keeps the whole picture while one is active.
    let ry = cy + 200;
    text(ctx, 'THE CREW', x + 18, ry, 10, C.gold, { weight: 700 });
    let rx2 = x + 18;
    for (const u of state.units.filter((u2) => u2.team === 'crew')) {
      drawChip(ctx, u, rx2, ry + 8, 56, view);
      rx2 += 64;
    }
    if (view.preview) {
      const p = view.preview;
      const left = Math.max(0, p.target.hp - p.dmg);
      ry += 96;
      text(ctx, 'ON TARGET', x + 18, ry, 10, C.faint, { weight: 700 });
      text(ctx, p.target.cls.name, x + 18, ry + 18, 18, C.text, { weight: 700 });
      text(ctx, `HIT ${p.chance}%`, x + 18, ry + 36, 14, p.chance >= 60 ? C.good : C.warn, { weight: 600, font: FONTS.mono });
      text(ctx, `DMG ${p.dmg}`, x + 118, ry + 36, 14, C.text, { weight: 600, font: FONTS.mono });
      text(ctx, left <= 0 ? 'KILL' : `${left} left`, x + PANEL.w - 32, ry + 36, 14, left <= 0 ? C.good : C.dim, { align: 'right', weight: 700 });
    }
  } else {
    // Force summary, both sides.
    text(ctx, 'THE CREW', x + 18, cy + 6, 11, C.gold, { weight: 700 });
    let fx = x + 18;
    for (const u of state.units.filter((u2) => u2.team === 'crew')) {
      drawChip(ctx, u, fx, cy + 18, 56, view);
      fx += 64;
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
  const logY = y + PANEL.h - 74;
  ctx.strokeStyle = C.lineSoft;
  ctx.beginPath();
  ctx.moveTo(x + 16, logY - 8);
  ctx.lineTo(x + PANEL.w - 16, logY - 8);
  ctx.stroke();
  const lines = [];
  for (const line of state.log.slice(-3)) {
    const tone = line.tone === 'good' ? C.good : line.tone === 'bad' ? C.bad : line.tone === 'round' ? C.gold : line.tone === 'foe' ? C.foeSoft : C.dim;
    const pieces = wrap(ctx, line.text, PANEL.w - 62, 10.5);
    pieces.forEach((piece, i) => lines.push({ text: i === 0 ? `R${line.round}  ${piece}` : `      ${piece}`, tone, first: i === 0 }));
  }
  lines.slice(-2).forEach((line, i) => {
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
  text(ctx, unit.cls.name.split(' ')[0], x + size / 2, y + size + 10, 10, unit.alive ? C.dim : C.faint, { align: 'center' });
}

// Like drawUnit, but centered on an arbitrary screen point (for the panel chips).
function drawUnitInRect(ctx, unit, cx, cy, scale, time) {
  drawUnit(ctx, { ...unit, x: 0, y: 0 }, time, { scale, at: { x: cx, y: cy } });
}

// The clickable rectangle of ability button i, shared with the scene so a click lands
// where the button is drawn. Four abilities sit in a 2x2 grid inside the unit card.
export const CARD_Y = PANEL.y + 138;
const AB_W = (PANEL.w - 28 - 24 - 10) / 2;

export function abilityButtonRect(i) {
  return { x: PANEL.x + 26 + (i % 2) * (AB_W + 10), y: CARD_Y + 90 + Math.floor(i / 2) * 28, w: AB_W, h: 24 };
}

function drawUnitCard(ctx, unit, x, y, view, state) {
  const w = PANEL.w - 28;
  ctx.fillStyle = C.panelHi;
  roundRect(ctx, x + 14, y, w, 150, 6);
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
  if (unit.ward > 0) statuses.push({ label: `ward ${unit.ward}`, color: '#9fe8ff' });
  if (unit.rooted > 0) statuses.push({ label: `rooted ${unit.rooted}`, color: '#c8a06a' });
  if (unit.marked > 0) statuses.push({ label: `marked ${unit.marked}`, color: '#ff8080' });
  if (unit.blind > 0) statuses.push({ label: `blind ${unit.blind}`, color: '#9a86c9' });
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
    text(ctx, `${i + 1}`, r.x + 8, r.y + 16, 10, usable ? C.gold : C.faint, { weight: 700, font: FONTS.mono });
    const cd = unit.cooldowns?.[key2] ?? 0;
    const label = cd > 0 ? ab.name : ab.name;
    ctx.save();
    ctx.font = `600 11px ${FONTS.ui}`;
    const room = r.w - 26 - (cd > 0 ? 60 : 8);
    let shown = label;
    if (ctx.measureText(shown).width > room) {
      while (shown.length > 3 && ctx.measureText(`${shown}…`).width > room) shown = shown.slice(0, -1);
      shown = `${shown}…`;
    }
    ctx.restore();
    text(ctx, shown, r.x + 22, r.y + 16, 11, usable ? C.text : C.dim, { weight: 600 });
    if (cd > 0) text(ctx, `ready in ${cd}`, r.x + r.w - 8, r.y + 16, 9.5, C.warn, { align: 'right' });
  });
  // One description slot: the armed ability's text, else the unit's flavour, wrapped to two lines.
  const desc = armed ? ABILITIES[armed].desc : unit.cls.blurb;
  const lines = wrap(ctx, desc, w - 42, 10).slice(0, 2);
  lines.forEach((line, i) => {
    text(ctx, line, x + 28, y + 166 + i * 12, 10, armed ? C.goldSoft : C.dim);
  });
  text(ctx, 'Right-click: back · Enter: act · E: end turn', x + 28, y + 166 + lines.length * 12 + 10, 9, C.faint);
}

// The footer: a line of guidance, then the orders you can give, each with its price.
// A dulled order is not available; an outlined one is armed and waiting for a target.
function drawFooter(ctx, state, view) {
  const y = FOOTER.y;
  ctx.fillStyle = C.panel;
  ctx.fillRect(0, y, VIEW.w, FOOTER.h);
  ctx.fillStyle = C.lineSoft;
  ctx.fillRect(0, y, VIEW.w, 1);
  const hints = view.hints ?? [];
  text(ctx, hints.join('   ·   '), 24, y + 20, 14, C.dim);
  if (view.hoverTile) {
    const t = tile(state, view.hoverTile.x, view.hoverTile.y);
    if (t) text(ctx, `${t.name}: ${t.note}`, VIEW.w - 24, y + 20, 12, C.faint, { align: 'right' });
  }
  const sel = state.units.find((u) => u.id === state.selected);
  const canAct = !!sel && !sel.spent && state.phase === 'crew';
  const orders = [];
  if (sel) {
    orders.push({ key: 'MOVE', cost: 1, on: canAct && !!view.moveTiles });
    orders.push({ key: 'STRIKE', cost: 1, on: canAct && !!view.targetTiles });
    for (const ab of sel.cls.abilities) {
      const a = ABILITIES[ab];
      orders.push({ key: a.name.toUpperCase(), cost: a.cost, on: canAct && (sel.cooldowns?.[ab] ?? 0) === 0, armed: view.ability === ab });
    }
  } else {
    orders.push({ key: 'SELECT A CREW MEMBER', cost: 0, on: true });
  }
  orders.push({ key: 'END TURN', cost: 0, on: state.phase === 'crew' });
  orders.push({ key: 'UNDO', cost: 0, on: !!sel });
  let ox = 24;
  for (const o of orders) {
    ctx.save();
    ctx.font = `600 11px ${FONTS.ui}`;
    const w = ctx.measureText(o.key).width + 42;
    ctx.restore();
    ctx.fillStyle = o.armed ? 'rgba(242,193,78,0.20)' : o.on ? 'rgba(25,52,65,0.95)' : 'rgba(17,36,48,0.55)';
    roundRect(ctx, ox, y + 28, w, 20, 4);
    ctx.fill();
    ctx.strokeStyle = o.armed ? C.gold : o.on ? C.line : C.lineSoft;
    ctx.lineWidth = 1;
    ctx.stroke();
    text(ctx, o.key, ox + 8, y + 42, 11, o.on ? C.text : C.faint, { weight: 600 });
    text(ctx, o.cost ? String(o.cost) : '–', ox + w - 10, y + 42, 11, o.cost ? C.gold : C.faint, { align: 'right', font: FONTS.mono, weight: 700 });
    ox += w + 8;
  }
  // What the game holds, in the corner: classes and skills, champions and coasts,
  // foes, statuses and the terrains the tide writes on. Counted, never typed by hand.
  const scale = [
    `${SCALE.classes}/${SCALE.skills}`, `${SCALE.champions}/${SCALE.maps}`, `${SCALE.foes} foes`,
    `${SCALE.statuses} states`, `${SCALE.terrains} grounds`, TYPE_SCALE.join('/'),
  ].join(' · ');
  text(ctx, scale, VIEW.w - 24, y + 42, 10, C.faint, { align: 'right', font: FONTS.mono });
}

// ---- the whole battle screen ----

// The outline of the whole island, grown by `grow` ratio of its half-size, used for the
// foam ring and the shadow under the board.
function boardSilhouette(ctx, grow = 0) {
  const top = tileCenter(0, 0);
  const right = tileCenter(COLS - 1, 0);
  const bottom = tileCenter(COLS - 1, ROWS - 1);
  const left = tileCenter(0, ROWS - 1);
  const cx = (top.x + bottom.x) / 2;
  const cy = (top.y + bottom.y) / 2;
  const pts = [
    { x: top.x, y: top.y - TILE_H / 2 },
    { x: right.x + TILE_W / 2, y: right.y },
    { x: bottom.x, y: bottom.y + TILE_H / 2 },
    { x: left.x - TILE_W / 2, y: left.y },
  ];
  ctx.beginPath();
  pts.forEach((p, i) => {
    const len = Math.hypot(p.x - cx, p.y - cy) || 1;
    const px = p.x + ((p.x - cx) / len) * grow;
    const py = p.y + ((p.y - cy) / len) * grow;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
}

export function drawBattle(ctx, state, view) {
  ctx.save();
  const shake = view.fx ? view.fx.shake : 0;
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  // The sea the island floats on.
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  bg.addColorStop(0, '#0d2330');
  bg.addColorStop(0.5, '#0f2c3a');
  bg.addColorStop(1, '#081620');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Sunlight pooling behind the island.
  const glow = ctx.createRadialGradient(BOARD.x + BOARD.w / 2, BOARD.y + BOARD.h / 2 - 40, 60, BOARD.x + BOARD.w / 2, BOARD.y + BOARD.h / 2, 520);
  glow.addColorStop(0, 'rgba(255,214,140,0.10)');
  glow.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Shadow, foam ring, then the island itself.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 16;
  boardSilhouette(ctx, 8);
  ctx.fillStyle = 'rgba(234,251,250,0.16)';
  ctx.fill();
  ctx.restore();
  boardSilhouette(ctx, 2);
  ctx.fillStyle = '#0b1f2a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(234,251,250,0.30)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Back to front: every tile, then everything standing on it.
  const cells = depthOrder();
  for (const cell of cells) drawTile(ctx, state, cell.x, cell.y, view.time);
  drawTints(ctx, state, view);
  const order = state.units.filter((u) => u.alive).sort((a, b) => a.x + a.y - (b.x + b.y) || a.x - b.x);
  for (const unit of order) {
    drawUnit(ctx, unit, view.time);
    drawHpBar(ctx, unit);
  }
  drawMarks(ctx, state, view);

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

  drawFooter(ctx, state, view);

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
  const standing = state.units.filter((u) => u.team === 'crew' && u.alive).length;
  const front = Math.min(state.tide?.maxRing ?? 0, Math.max(0, state.round - 1));
  const deepNow = state.map.rows.flat().filter((ch) => ch === '=').length;
  const rows = [
    ['coast', `${state.enc.index + 1} of ${MAPS.length} · ${state.enc.name} · round ${Math.max(1, state.round)}`],
    ['struck', `${s.dealt} dealt · ${s.taken} taken`],
    ['drowned', `${s.kills} cleared · ${standing} of 4 standing`],
    ['tide', state.tideReport ? `ring ${front} of ${state.tide.maxRing} · +${state.tideReport.toWet + state.tideReport.toShallow + state.tideReport.toDeep} tiles flooded` : `ring ${front} of ${state.tide?.maxRing ?? 0} · ${deepNow} tiles deep`],
  ];
  let ly = y + 124;
  for (const [label, value] of rows) {
    text(ctx, label.toUpperCase(), VIEW.w / 2 - 190, ly, 9, C.gold, { weight: 700 });
    text(ctx, value, VIEW.w / 2 - 130, ly, 13, C.text);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.moveTo(VIEW.w / 2 - 190, ly + 8);
    ctx.lineTo(VIEW.w / 2 + 190, ly + 8);
    ctx.stroke();
    ly += 26;
  }
  text(ctx, won && view.hasNext ? `Click or press Enter: ${MAPS[state.enc.index + 1]?.name ?? 'next coast'}` : 'Click or press Enter: back to the coast', VIEW.w / 2, y + h - 34, 14, C.text, { align: 'center', weight: 600 });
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
    ['Preview', 'Hover a foe before you strike: the HIT card shows the odds, the damage and whether it kills.'],
    ['Tide', 'Every round the sea climbs one ring: wet, then shallow, then deep. Raised ground stays dry.'],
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

// ---- the campaign screen ----

function shoreState(cv, i) {
  const s = cv.shores?.[i];
  if (!s) return 'sealed';
  if (s.cleared >= 8) return 'cleared';
  if (s.active) return s.cleared > 0 ? 'next' : 'start';
  return 'sealed';
}

const CAMP = { x: 64, y: 508, w: 108, h: 92, gap: 12 };

/** The camp card rectangles: one place computes them, so a click lands where the card is. */
export function campRects(cv) {
  const n = cv?.roster?.length ?? 4;
  const out = [];
  for (let i = 0; i < n; i += 1) out.push({ slot: i, x: CAMP.x + i * (CAMP.w + CAMP.gap), y: CAMP.y, w: CAMP.w, h: CAMP.h });
  return out;
}

// The front door is the campaign itself: the three shores, the four survivors, and the
// ledger of every run that ended, so a return reads like a coast and not a menu.
export function drawCampaign(ctx, cv) {
  const time = cv.time ?? 0;
  ctx.fillStyle = C.ink;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Night sea, lit from the right where the lamp is.
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  sky.addColorStop(0, '#0a1a24');
  sky.addColorStop(0.55, '#102c3a');
  sky.addColorStop(1, '#08141c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const lamp = ctx.createRadialGradient(VIEW.w - 60, 120, 20, VIEW.w - 60, 120, 760);
  lamp.addColorStop(0, 'rgba(255,222,150,0.20)');
  lamp.addColorStop(1, 'rgba(255,222,150,0)');
  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Layered sea at the foot.
  for (let i = 0; i < 3; i += 1) {
    const y = 600 + i * 34;
    ctx.fillStyle = ['#123348', '#0e2838', '#0a1e2a'][i];
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= VIEW.w; x += 20) {
      ctx.lineTo(x, y + Math.sin(x * 0.012 + time * (0.6 + i * 0.2) + i) * (5 + i * 2));
    }
    ctx.lineTo(VIEW.w, VIEW.h);
    ctx.lineTo(0, VIEW.h);
    ctx.closePath();
    ctx.fill();
  }

  // Header.
  text(ctx, 'SALTWAKE', 64, 96, 56, C.text, { font: FONTS.display, weight: 700 });
  text(ctx, 'a turn-based tactics game of the drowned coast', 66, 122, 18, C.dim, { font: FONTS.display });
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(66, 138);
  ctx.lineTo(360, 138);
  ctx.stroke();
  text(ctx, 'Three shores. Four survivors. One light.', 66, 162, 14, C.faint);

  // ---- the coast: three shores, eight coasts each ----
  text(ctx, 'THE COAST · 24 COASTS, 3 SHORES', 64, 210, 10, C.faint, { weight: 700 });
  const shoreW = 520;
  for (let i = 0; i < 3; i += 1) {
    const shore = cv.shores?.[i] ?? { name: '', note: '', cleared: 0, current: null };
    const st = shoreState(cv, i);
    const y = 222 + i * 86;
    const active = st === 'start' || st === 'next';
    ctx.fillStyle = active ? 'rgba(25,52,65,0.92)' : 'rgba(17,36,48,0.7)';
    roundRect(ctx, 64, y, shoreW, 74, 8);
    ctx.fill();
    ctx.strokeStyle = active ? C.gold : C.lineSoft;
    ctx.lineWidth = active ? 2 : 1;
    ctx.stroke();
    // The shore number as a beacon.
    ctx.fillStyle = st === 'cleared' ? C.gold : active ? C.goldSoft : C.line;
    ctx.beginPath();
    ctx.arc(92, y + 37, 7, 0, Math.PI * 2);
    ctx.fill();
    if (active) {
      ctx.strokeStyle = `rgba(242,193,78,${0.4 + Math.sin(time * 3) * 0.25})`;
      ctx.beginPath();
      ctx.arc(92, y + 37, 13 + Math.sin(time * 3) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    text(ctx, `${i + 1}  ${shore.name}`, 112, y + 24, 22, st === 'sealed' ? C.dim : C.text, { font: FONTS.display, weight: 700 });
    text(ctx, shore.note, 112, y + 42, 12, C.faint);
    text(ctx, shore.current ? `next: ${shore.current}` : `${shore.cleared} of 8 coasts cleared`, 112, y + 58, 11, st === 'sealed' ? C.faint : C.goldSoft);
    const word = st === 'cleared' ? 'CLEARED' : st === 'start' ? 'TO SAIL' : st === 'next' ? 'CONTINUE' : 'BEYOND';
    text(ctx, word, 64 + shoreW - 16, y + 26, 10, st === 'sealed' ? C.faint : st === 'cleared' ? C.good : C.gold, { align: 'right', weight: 700 });
    text(ctx, `${shore.cleared}/8`, 64 + shoreW - 16, y + 58, 11, st === 'sealed' ? C.faint : C.dim, { align: 'right', font: FONTS.mono });
    if (st === 'sealed') {
      ctx.fillStyle = 'rgba(8,16,22,0.45)';
      roundRect(ctx, 64, y, shoreW, 74, 8);
      ctx.fill();
    }
  }

  // ---- the camp: four deployed of fourteen survivors ----
  text(ctx, 'THE CAMP', 64, 490, 10, C.faint, { weight: 700 });
  text(ctx, 'Four deploy. Click a card to swap her class.', 64, 504, 11, C.dim);
  for (const card of campRects(cv)) {
    const u = cv.roster?.[card.slot];
    if (!u) continue;
    const { x, y, w, h } = card;
    ctx.fillStyle = 'rgba(17,36,48,0.85)';
    roundRect(ctx, x, y, w, h, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(242,193,78,0.3)';
    ctx.stroke();
    const fake = { kind: u.key, cls: u.cls, facing: 1, bob: card.slot * 1.3, alive: true, soaked: 0, guard: 0, clotted: 0, hp: u.cls.maxHp, maxHp: u.cls.maxHp, team: 'crew' };
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, x, y, w, 64, 6);
    ctx.clip();
    drawUnitInRect(ctx, fake, x + w / 2, y + 58, 0.82, time);
    ctx.restore();
    text(ctx, u.cls.name, x + w / 2, y + 76, 12, C.text, { align: 'center', weight: 600 });
    text(ctx, u.cls.role, x + w / 2, y + 90, 9, C.faint, { align: 'center' });
  }


  // ---- the ledger ----
  const lx = 660;
  const lw = VIEW.w - lx - 64;
  text(ctx, 'THE LEDGER', lx, 210, 10, C.faint, { weight: 700 });
  ctx.fillStyle = 'rgba(17,36,48,0.78)';
  roundRect(ctx, lx, 222, lw, 322, 8);
  ctx.fill();
  ctx.strokeStyle = C.lineSoft;
  ctx.stroke();
  text(ctx, 'EVERY RUN THAT ENDED', lx + 18, 250, 10, C.dim, { weight: 700 });
  text(ctx, `${cv.won ?? 0} cleared · ${cv.lost ?? 0} lost`, lx + lw - 18, 250, 10, C.faint, { align: 'right' });
  ctx.strokeStyle = C.lineSoft;
  ctx.beginPath();
  ctx.moveTo(lx + 18, 262);
  ctx.lineTo(lx + lw - 18, 262);
  ctx.stroke();
  const entries = cv.entries ?? [];
  if (entries.length === 0) {
    text(ctx, 'Nothing logged yet.', lx + 18, 292, 18, C.dim);
    text(ctx, 'Clear a shore, or lose one, and the run', lx + 18, 316, 14, C.faint);
    text(ctx, 'is written here.', lx + 18, 334, 14, C.faint);
  } else {
    entries.forEach((e, i) => {
      const y = 288 + i * 52;
      const tone = e.here ? 'rgba(242,193,78,0.10)' : e.cleared ? 'rgba(99,214,160,0.10)' : 'rgba(255,128,128,0.08)';
      ctx.fillStyle = tone;
      roundRect(ctx, lx + 18, y - 20, lw - 36, 42, 5);
      ctx.fill();
      text(ctx, e.label, lx + 30, y, 18, C.text, { weight: 600 });
      const word = e.here ? 'TO CONTINUE' : e.cleared ? 'CLEARED' : 'LOST';
      text(ctx, word, lx + lw - 30, y, 10, e.here ? C.gold : e.cleared ? C.good : C.bad, { align: 'right', weight: 700 });
      text(ctx, e.here ? 'the shore you reached' : `round ${e.rounds ?? '?'}`, lx + 30, y + 14, 12, C.faint);
    });
  }
  // The fourteen who can walk out of camp, the four deployed in gold.
  text(ctx, 'THE FOURTEEN', lx, 562, 10, C.faint, { weight: 700 });
  const deployed = new Set((cv.roster ?? []).map((u) => u.cls.name));
  let nx = lx;
  let ny = 578;
  for (const c of cv.allClasses ?? []) {
    ctx.save();
    ctx.font = `600 10px ${FONTS.ui}`;
    const wid = ctx.measureText(c.cls.name).width + 12;
    ctx.restore();
    if (nx + wid > lx + lw) {
      nx = lx;
      ny += 14;
    }
    text(ctx, c.cls.name, nx, ny, 10, deployed.has(c.cls.name) ? C.goldSoft : C.dim, { weight: 600 });
    nx += wid;
  }

  // ---- the call to action ----
  const prompt = cv.shore > 0 ? `Sail to ${MAPS[cv.shore]?.name ?? 'the last coast'}` : 'Click to sail';
  const a = 0.65 + Math.sin(time * 3) * 0.25;
  ctx.fillStyle = 'rgba(242,193,78,0.14)';
  roundRect(ctx, 64, 648, 520, 44, 8);
  ctx.fill();
  ctx.strokeStyle = `rgba(242,193,78,${0.5 + Math.sin(time * 3) * 0.2})`;
  ctx.stroke();
  text(ctx, prompt, 84, 676, 18, C.goldSoft, { weight: 700, alpha: a });
  text(ctx, 'Click or press Enter', 564, 676, 12, C.faint, { align: 'right' });
  const footer = cv.shore > 0 ? 'R forgets the save   ·   H for how to play   ·   M to mute' : 'H for how to play   ·   M to mute';
  text(ctx, footer, VIEW.w - 64, 676, 12, C.faint, { align: 'right' });
  text(ctx, 'made for make.fun', VIEW.w - 24, VIEW.h - 16, 10, C.faint, { align: 'right' });
}
