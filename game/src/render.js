// Canvas renderer: terrain, highlights, units and transient effects.
// Everything is drawn with paths and gradients — no image assets.

import { COLS, ROWS, TILE, CLASSES } from './data.js';
import { terrainAt, dist } from './engine.js';

const W = COLS * TILE;
const H = ROWS * TILE;

// Deterministic per-tile hash so speckles/trees never shimmer between frames.
function hash(x, y, salt = 0) {
  let n = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  n = (n ^ (n >> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

const TILE_FILL = {
  '.': ['#4d4234', '#463b2f'],
  f: ['#33482e', '#2c3f29'],
  h: ['#6e5a3c', '#635134'],
  r: ['#4a463f', '#423e37'],
  w: ['#274b57', '#21414c'],
  b: ['#4d4234', '#463b2f'],
};

function drawTileBase(ctx, state, x, y) {
  const ch = state.grid[y][x];
  const [a, b] = TILE_FILL[ch];
  const px = x * TILE, py = y * TILE;
  const grad = ctx.createLinearGradient(px, py, px + TILE, py + TILE);
  grad.addColorStop(0, a);
  grad.addColorStop(1, b);
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, TILE, TILE);
  // Ash speckle.
  ctx.fillStyle = 'rgba(255,240,220,0.05)';
  for (let i = 0; i < 5; i++) {
    const sx = px + 6 + hash(x, y, i) * (TILE - 12);
    const sy = py + 6 + hash(y, x, i + 9) * (TILE - 12);
    ctx.fillRect(sx, sy, 2.4, 2.4);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawTree(ctx, cx, cy, s, tone) {
  // Charwood pine: trunk + three burnt-green tiers with ember tips.
  ctx.fillStyle = '#3a2a1c';
  ctx.fillRect(cx - 2 * s, cy + 8 * s, 4 * s, 9 * s);
  const tiers = [[15, 12], [11.5, 2], [8, -8]];
  for (const [w, dy] of tiers) {
    ctx.beginPath();
    ctx.moveTo(cx - w * s, cy + dy * s);
    ctx.lineTo(cx, cy + (dy - 15) * s);
    ctx.lineTo(cx + w * s, cy + dy * s);
    ctx.closePath();
    ctx.fillStyle = tone;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(244,150,70,0.85)';
  ctx.beginPath();
  ctx.arc(cx, cy - 23 * s, 1.8 * s, 0, Math.PI * 2);
  ctx.fill();
}

function drawTerrainFeature(ctx, state, x, y, now) {
  const ch = state.grid[y][x];
  const px = x * TILE, py = y * TILE;
  const cx = px + TILE / 2, cy = py + TILE / 2;
  if (ch === 'f') {
    drawTree(ctx, px + 20 + hash(x, y, 3) * 8, py + 40, 0.95, '#2e5230');
    drawTree(ctx, px + 42, py + 34 + hash(x, y, 4) * 8, 0.78, '#38603a');
    drawTree(ctx, px + 30, py + 52, 0.62, '#274a2b');
  } else if (ch === 'h') {
    // Cinder hill: terraced mound with a warm rim light on top.
    for (let i = 0; i < 3; i++) {
      const inset = 5 + i * 8;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 8 - i * 5, TILE / 2 - inset, TILE / 2 - inset - 6, 0, 0, Math.PI * 2);
      ctx.fillStyle = ['#7d6845', '#8d7650', '#9d855c'][i];
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,190,110,0.5)';
    ctx.beginPath();
    ctx.ellipse(cx - 6, cy - 12, 12, 5, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(30,20,10,0.75)';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▲', cx, cy + 2);
  } else if (ch === 'r') {
    const rocks = [[22, 42, 17], [42, 36, 21], [33, 50, 14]];
    for (const [ox, oy, r] of rocks) {
      ctx.beginPath();
      ctx.moveTo(px + ox - r, py + oy + r * 0.55);
      ctx.lineTo(px + ox - r * 0.45, py + oy - r * 0.8);
      ctx.lineTo(px + ox + r * 0.35, py + oy - r);
      ctx.lineTo(px + ox + r, py + oy + r * 0.4);
      ctx.closePath();
      const g = ctx.createLinearGradient(px + ox, py + oy - r, px + ox, py + oy + r);
      g.addColorStop(0, '#8b8f98');
      g.addColorStop(1, '#55585f');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.stroke();
    }
  } else if (ch === 'w') {
    ctx.strokeStyle = 'rgba(160,220,235,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 16 + Math.sin(now / 700 + x + i * 2) * 2;
      ctx.beginPath();
      for (let sx = 6; sx <= TILE - 6; sx += 6) {
        const yy = wy + Math.sin((sx + now / 9) / 9 + i) * 2.2;
        if (sx === 6) ctx.moveTo(px + sx, yy); else ctx.lineTo(px + sx, yy);
      }
      ctx.stroke();
    }
  } else if (ch === 'b') {
    // Ruined wall: staggered stone courses with a broken top.
    const rows = 4;
    for (let r = 0; r < rows; r++) {
      const wy = py + 8 + r * 13;
      const offset = r % 2 ? 11 : 0;
      for (let bx = -1; bx < 3; bx++) {
        const wx = px + 4 + bx * 22 + offset;
        if (r === 0 && hash(x, y, bx + 20) < 0.4) continue; // crumbled
        ctx.fillStyle = ['#7a6a58', '#6e5f4e', '#84735f'][(r + bx + 3) % 3];
        ctx.fillRect(wx, wy, 20, 11);
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.strokeRect(wx + 0.5, wy + 0.5, 19, 10);
      }
    }
  }
}

function drawUnit(ctx, unit, view, now) {
  const c = CLASSES[unit.cls];
  const anim = view.anims.get(unit.id);
  let fx = unit.x, fy = unit.y;
  if (anim && anim.kind === 'move' && anim.path.length > 1) {
    const t = Math.max(0, Math.min(1, (now - anim.start) / anim.dur));
    const path = anim.path;
    const seg = Math.max(0, Math.min(path.length - 2, Math.floor(t * (path.length - 1))));
    const local = t * (path.length - 1) - seg;
    fx = path[seg][0] + (path[seg + 1][0] - path[seg][0]) * local;
    fy = path[seg][1] + (path[seg + 1][1] - path[seg][1]) * local;
  }
  const cx = fx * TILE + TILE / 2;
  const bob = unit.side === 'player' && view.phase === 'player' && unit.ap > 0
    ? Math.sin(now / 380 + unit.id * 1.7) * 1.6 : 0;
  const cy = fy * TILE + TILE / 2 + bob;
  const spent = unit.side === 'player' && unit.ap <= 0;

  // Ground shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(cx, fy * TILE + TILE - 9, 19, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Targetable / selected rings under the token.
  if (view.targetIds.has(unit.id)) {
    const pulse = 24 + Math.sin(now / 160) * 2.5;
    ctx.strokeStyle = 'rgba(255,84,64,0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,84,64,0.14)';
    ctx.beginPath();
    ctx.arc(cx, cy, pulse, 0, Math.PI * 2);
    ctx.fill();
  }
  if (view.selectedId === unit.id && unit.side === 'player') {
    ctx.strokeStyle = '#f4b860';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = -now / 40;
    ctx.beginPath();
    ctx.arc(cx, cy, 27, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Body token.
  const r = 20;
  const grad = ctx.createRadialGradient(cx - 7, cy - 9, 4, cx, cy, r + 4);
  grad.addColorStop(0, '#fff6e8');
  grad.addColorStop(0.25, c.color);
  grad.addColorStop(1, shade(c.color, -38));
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = spent ? shade(c.color, -55) : grad;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = unit.side === 'player' ? 'rgba(255,240,210,0.9)' : 'rgba(20,8,6,0.85)';
  ctx.stroke();

  // Class glyph + side chevron.
  ctx.fillStyle = spent ? 'rgba(255,255,255,0.55)' : '#221305';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(c.glyph, cx, cy + 1);
  ctx.beginPath();
  if (unit.side === 'player') {
    ctx.moveTo(cx - 7, cy - r - 3); ctx.lineTo(cx + 7, cy - r - 3); ctx.lineTo(cx, cy - r + 4);
    ctx.fillStyle = '#5aa7e8';
  } else {
    ctx.moveTo(cx - 7, cy - r + 4); ctx.lineTo(cx + 7, cy - r + 4); ctx.lineTo(cx, cy - r - 3);
    ctx.fillStyle = '#e05a4e';
  }
  ctx.closePath();
  ctx.fill();

  // Shield arc.
  if (unit.shield > 0) {
    ctx.strokeStyle = 'rgba(120,200,255,0.9)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 4.5, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
  }
  if (unit.deadeye) {
    ctx.fillStyle = '#ffd98a';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText('◎', cx + r - 2, cy - r + 4);
  }

  // HP bar + AP pips.
  const bw = 40, bx = cx - bw / 2, by = fy * TILE + TILE - 8;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.35 ? (unit.side === 'player' ? '#7fc96b' : '#d97b5a') : '#e05a4e';
  ctx.fillRect(bx, by, bw * frac, 5);
  ctx.fillStyle = '#fff';
  ctx.font = '700 9.5px system-ui, sans-serif';
  ctx.fillText(String(unit.hp), cx, by + 2.6);
  if (unit.side === 'player') {
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = i < unit.ap ? '#f4b860' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(cx - 7 + i * 14, fy * TILE + 8, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.textBaseline = 'alphabetic';
}

function shade(hex, amt) {
  const n = Number.parseInt(hex.slice(1), 16);
  const clamp = (v) => Math.max(0, Math.min(255, v));
  const r = clamp((n >> 16) + amt), g = clamp(((n >> 8) & 0xff) + amt), b = clamp((n & 0xff) + amt);
  return `rgb(${r},${g},${b})`;
}

// view: {phase, selectedId, moveTiles:Set, abilityTiles:Set, targetIds:Set,
//        hover:{x,y}|null, path:[[x,y]]|null, anims:Map, floaters:[], effects:[]}
export function drawBoard(ctx, state, view, now) {
  ctx.clearRect(0, 0, W, H);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTileBase(ctx, state, x, y);

  // Movement / ability range washes.
  for (const k of view.moveTiles) {
    const [x, y] = k.split(',').map(Number);
    ctx.fillStyle = 'rgba(90,167,232,0.30)';
    ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
    ctx.strokeStyle = 'rgba(150,205,255,0.55)';
    ctx.strokeRect(x * TILE + 2.5, y * TILE + 2.5, TILE - 5, TILE - 5);
    ctx.fillStyle = 'rgba(220,240,255,0.85)';
    ctx.beginPath();
    ctx.arc(x * TILE + TILE / 2, y * TILE + TILE / 2, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const [x, y] of view.abilityTiles) {
    ctx.fillStyle = 'rgba(240,140,50,0.30)';
    ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
    ctx.strokeStyle = 'rgba(255,190,110,0.7)';
    ctx.strokeRect(x * TILE + 2.5, y * TILE + 2.5, TILE - 5, TILE - 5);
  }

  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrainFeature(ctx, state, x, y, now);

  // Hover + path preview.
  if (view.path && view.path.length > 1) {
    ctx.strokeStyle = 'rgba(255,230,170,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([2, 7]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    view.path.forEach(([x, y], i) => {
      const cx = x * TILE + TILE / 2, cy = y * TILE + TILE / 2;
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (view.hover) {
    const { x, y } = view.hover;
    ctx.strokeStyle = 'rgba(255,245,220,0.85)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x * TILE + 3.5, y * TILE + 3.5, TILE - 7, TILE - 7);
    const t = terrainAt(state, x, y);
    if (t.cover || t.height) {
      ctx.fillStyle = 'rgba(10,6,3,0.72)';
      const label = t.cover ? 'COVER −20%' : 'HIGH GROUND';
      ctx.font = '700 10px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 12;
      ctx.beginPath();
      ctx.roundRect(x * TILE + TILE / 2 - w / 2, y * TILE + 4, w, 16, 5);
      ctx.fill();
      ctx.fillStyle = '#ffd98a';
      ctx.textAlign = 'center';
      ctx.fillText(label, x * TILE + TILE / 2, y * TILE + 15.5);
    }
  }

  // Units sorted by row so lower ones overlap correctly.
  const sorted = state.units.filter((u) => u.alive).sort((a, b) => a.y - b.y);
  for (const u of sorted) drawUnit(ctx, u, view, now);

  // Transient effects: tracers, blasts, heal rings.
  view.effects = view.effects.filter((fx) => now - fx.start < fx.dur);
  for (const fx of view.effects) {
    const t = (now - fx.start) / fx.dur;
    if (fx.kind === 'tracer') {
      const x1 = fx.x1 * TILE + TILE / 2, y1 = fx.y1 * TILE + TILE / 2;
      const x2 = fx.x2 * TILE + TILE / 2, y2 = fx.y2 * TILE + TILE / 2;
      const hx = x1 + (x2 - x1) * Math.min(1, t * 1.6);
      const hy = y1 + (y2 - y1) * Math.min(1, t * 1.6) - Math.sin(Math.min(1, t * 1.6) * Math.PI) * 26;
      ctx.strokeStyle = `rgba(255,210,140,${0.75 * (1 - t)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - 34, hx, hy);
      ctx.stroke();
      ctx.fillStyle = `rgba(255,240,200,${1 - t})`;
      ctx.beginPath();
      ctx.arc(hx, hy, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'blast') {
      const cx = fx.x * TILE + TILE / 2, cy = fx.y * TILE + TILE / 2;
      const r = 18 + t * TILE * 1.35;
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
      g.addColorStop(0, `rgba(255,230,170,${0.9 * (1 - t)})`);
      g.addColorStop(0.55, `rgba(240,120,40,${0.55 * (1 - t)})`);
      g.addColorStop(1, 'rgba(180,50,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 14; i++) {
        const ang = hash(fx.x, fx.y, i) * Math.PI * 2;
        const rr = r * (0.35 + hash(fx.y, fx.x, i) * 0.6);
        ctx.fillStyle = `rgba(255,${150 + Math.floor(hash(i, fx.x) * 80)},60,${1 - t})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr - t * 22, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.kind === 'ring') {
      const cx = fx.x * TILE + TILE / 2, cy = fx.y * TILE + TILE / 2;
      ctx.strokeStyle = fx.color.replace('A', String(0.9 * (1 - t)));
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 10 + t * 30, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Floating combat text.
  view.floaters = view.floaters.filter((f) => now - f.start < 1150);
  ctx.textAlign = 'center';
  for (const f of view.floaters) {
    const t = (now - f.start) / 1150;
    const cx = f.x * TILE + TILE / 2;
    const cy = f.y * TILE + 14 - t * 34;
    ctx.font = `800 ${f.big ? 24 : 18}px system-ui, sans-serif`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = `rgba(10,5,2,${0.85 * (1 - t * 0.6)})`;
    ctx.fillStyle = f.color;
    ctx.globalAlpha = 1 - t * t;
    ctx.strokeText(f.text, cx, cy);
    ctx.fillText(f.text, cx, cy);
    ctx.globalAlpha = 1;
  }

  // Soft vignette to seat the board in the page.
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

export { dist };
