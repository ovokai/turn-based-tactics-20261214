// Battle engine: state, movement, line of sight, combat maths and enemy AI.
// Pure logic — no DOM, no canvas. main.js drives it and render.js draws it.

import { COLS, ROWS, TERRAIN, CLASSES, SQUAD, MISSIONS } from './data.js';

let nextId = 1;

function makeUnit(cls, name, side, x, y) {
  const c = CLASSES[cls];
  return {
    id: nextId++, cls, name, side, x, y,
    hp: c.hp, maxHp: c.hp, ap: 2, shield: 0, deadeye: false, alive: true,
  };
}

export function newBattle(missionIndex, rng) {
  const mission = MISSIONS[missionIndex];
  const grid = mission.map.map((row) => [...row]);
  const units = [];
  SQUAD.forEach((s, i) => {
    const [x, y] = mission.deploy[i];
    units.push(makeUnit(s.cls, s.name, 'player', x, y));
  });
  for (const e of mission.enemies) units.push(makeUnit(e.cls, e.name, 'enemy', e.x, e.y));
  return {
    missionIndex, mission, grid, units, rng,
    turn: 1, phase: 'player', // player | enemy | won | lost
    selectedId: units[0].id, log: [],
  };
}

export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const terrainAt = (state, x, y) => TERRAIN[state.grid[y][x]];
export const unitAt = (state, x, y) =>
  state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const byId = (state, id) => state.units.find((u) => u.id === id) || null;
export const dist = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
export const living = (state, side) => state.units.filter((u) => u.alive && u.side === side);

// Dijkstra over terrain move costs. Returns Map "x,y" -> {cost, px, py}
// for every tile the unit can reach with its move points (start excluded).
export function reachable(state, unit) {
  const budget = CLASSES[unit.cls].move;
  const best = new Map();
  const key = (x, y) => `${x},${y}`;
  best.set(key(unit.x, unit.y), { cost: 0, px: -1, py: -1 });
  const queue = [[0, unit.x, unit.y]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [cost, x, y] = queue.shift();
    if (cost > best.get(key(x, y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      const step = terrainAt(state, nx, ny).move;
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue; // cannot pass enemies
      const total = cost + step;
      if (total > budget) continue;
      const k = key(nx, ny);
      if (!best.has(k) || total < best.get(k).cost) {
        best.set(k, { cost: total, px: x, py: y });
        queue.push([total, nx, ny]);
      }
    }
  }
  // Keep every node (paths may pass through allies); callers filter out
  // occupied tiles when they need legal destinations.
  best.delete(key(unit.x, unit.y));
  return best;
}

// Path from the unit to (tx, ty) using a reachable() map, start..target inclusive.
export function pathTo(reach, unit, tx, ty) {
  const path = [];
  let x = tx, y = ty;
  while (!(x === unit.x && y === unit.y)) {
    path.unshift([x, y]);
    const node = reach.get(`${x},${y}`);
    if (!node || node.px < 0) return [[unit.x, unit.y], ...path];
    x = node.px; y = node.py;
  }
  return [[unit.x, unit.y], ...path];
}

// Bresenham line between tile centres; intermediate rock/wall tiles block.
// A shooter on a hill sees over low blockers adjacent to the target only if
// the blocker is not itself beside the shooter — kept simple: hills ignore
// blockers that are not adjacent to either endpoint.
export function hasLineOfSight(state, ax, ay, bx, by) {
  const dx = Math.abs(bx - ax), dy = Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1, sy = ay < by ? 1 : -1;
  let err = dx - dy, x = ax, y = ay;
  const fromHill = terrainAt(state, ax, ay).height > 0;
  for (let guard = 0; guard < 64; guard++) {
    if (x === bx && y === by) return true;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === bx && y === by) return true;
    if (terrainAt(state, x, y).blocks) {
      const nearEnd = dist(x, y, ax, ay) <= 1 || dist(x, y, bx, by) <= 1;
      if (!fromHill || nearEnd) return false;
    }
  }
  return true;
}

export function maxRange(state, unit) {
  const c = CLASSES[unit.cls];
  const hillBonus = c.ranged && terrainAt(state, unit.x, unit.y).height > 0 ? 1 : 0;
  return c.range[1] + hillBonus;
}

export function canAttack(state, attacker, target) {
  if (!attacker.alive || !target.alive || attacker.side === target.side) return false;
  const d = dist(attacker.x, attacker.y, target.x, target.y);
  const c = CLASSES[attacker.cls];
  if (d < c.range[0] || d > maxRange(state, attacker)) return false;
  if (c.ranged && d > 1 && !hasLineOfSight(state, attacker.x, attacker.y, target.x, target.y)) return false;
  return true;
}

// Hit chance with an itemised modifier list for the preview panel.
export function hitChance(state, attacker, target) {
  const c = CLASSES[attacker.cls];
  const mods = [{ label: `${c.weapon} base`, value: c.acc }];
  let total = c.acc;
  const cover = terrainAt(state, target.x, target.y).cover;
  if (cover) { mods.push({ label: 'Target in charwood cover', value: -cover }); total -= cover; }
  const ah = terrainAt(state, attacker.x, attacker.y).height;
  const th = terrainAt(state, target.x, target.y).height;
  if (ah > th) { mods.push({ label: 'High ground', value: 10 }); total += 10; }
  if (th > ah) { mods.push({ label: 'Target holds the hill', value: -10 }); total -= 10; }
  if (attacker.deadeye) { mods.push({ label: 'Deadeye', value: 25 }); total += 25; }
  const d = dist(attacker.x, attacker.y, target.x, target.y);
  if (c.ranged && d >= 5) { mods.push({ label: 'Long shot', value: -10 }); total -= 10; }
  return { chance: Math.max(30, Math.min(95, total)), mods };
}

export function damageRange(attacker) {
  const [lo, hi] = CLASSES[attacker.cls].dmg;
  const bonus = attacker.deadeye ? 4 : 0;
  return [lo + bonus, hi + bonus];
}

function applyDamage(state, target, amount, events) {
  let remaining = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
    if (absorbed > 0) events.push({ type: 'shield', unit: target, amount: absorbed });
  }
  target.hp -= remaining;
  if (target.hp <= 0) {
    target.hp = 0;
    target.alive = false;
    events.push({ type: 'death', unit: target });
  }
  return remaining;
}

// Resolve one attack. Returns event list for animation/log; spends 1 AP.
export function resolveAttack(state, attacker, target) {
  const events = [];
  attacker.ap -= 1;
  const { chance } = hitChance(state, attacker, target);
  const roll = state.rng.int(1, 100);
  const hit = roll <= chance;
  events.push({ type: 'attack', attacker, target, chance, roll, hit });
  if (hit) {
    const [lo, hi] = damageRange(attacker);
    let dmg = state.rng.int(lo, hi);
    const crit = state.rng.chance(0.1);
    if (crit) dmg = Math.round(dmg * 1.5);
    const dealt = applyDamage(state, target, dmg, events);
    events.push({ type: 'damage', unit: target, amount: dealt, crit });
  }
  attacker.deadeye = false;
  checkEnd(state, events);
  return events;
}

// Class abilities. kind: shieldwall | deadeye | firestorm | heal.
export function resolveAbility(state, unit, tx, ty) {
  const events = [];
  unit.ap -= 1;
  if (unit.cls === 'vanguard') {
    unit.shield += 8;
    events.push({ type: 'ability', unit, name: 'Shieldwall', amount: 8 });
  } else if (unit.cls === 'ranger') {
    unit.deadeye = true;
    events.push({ type: 'ability', unit, name: 'Deadeye' });
  } else if (unit.cls === 'pyro') {
    events.push({ type: 'firestorm', unit, x: tx, y: ty });
    for (const u of state.units) {
      if (!u.alive) continue;
      if (dist(u.x, u.y, tx, ty) <= 1) {
        const dmg = state.rng.int(6, 9);
        const dealt = applyDamage(state, u, dmg, events);
        events.push({ type: 'damage', unit: u, amount: dealt, crit: false });
      }
    }
  } else if (unit.cls === 'medic') {
    const target = unitAt(state, tx, ty);
    if (target && target.side === 'player') {
      const healed = Math.min(10, target.maxHp - target.hp);
      target.hp += healed;
      events.push({ type: 'heal', unit: target, amount: healed, by: unit });
    }
  }
  checkEnd(state, events);
  return events;
}

export function abilityTargets(state, unit) {
  // Tiles the player may click while the ability is armed.
  const tiles = [];
  if (unit.cls === 'pyro') {
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (dist(unit.x, unit.y, x, y) <= 4 && dist(unit.x, unit.y, x, y) >= 2 &&
          hasLineOfSight(state, unit.x, unit.y, x, y)) tiles.push([x, y]);
    }
  } else if (unit.cls === 'medic') {
    for (const u of living(state, 'player')) {
      if (u.hp < u.maxHp && dist(unit.x, unit.y, u.x, u.y) <= 3) tiles.push([u.x, u.y]);
    }
  }
  return tiles;
}

export function checkEnd(state, events) {
  if (state.phase === 'won' || state.phase === 'lost') return;
  if (living(state, 'enemy').length === 0) {
    state.phase = 'won';
    events.push({ type: 'won' });
  } else if (living(state, 'player').length === 0) {
    state.phase = 'lost';
    events.push({ type: 'lost' });
  }
}

export function startPlayerTurn(state) {
  state.turn += 1;
  state.phase = 'player';
  for (const u of living(state, 'player')) { u.ap = 2; u.shield = 0; u.deadeye = false; }
  const first = living(state, 'player').find((u) => u.ap > 0);
  state.selectedId = first ? first.id : null;
}

// ---- Enemy AI -------------------------------------------------------------
// Each enemy: if it can attack someone now, hit the weakest reachable target;
// otherwise move to the reachable tile that best sets up an attack (preferring
// cover/hills and keeping ranged units at distance), then attack if possible.
// Returns a list of steps for main.js to animate: {kind:'move'|'attack', ...}.
export function planEnemyTurn(state) {
  const steps = [];
  for (const enemy of living(state, 'enemy')) {
    if (state.phase === 'won' || state.phase === 'lost') break;
    enemy.ap = 2;
    enemy.shield = 0;
    let acted = 0;
    while (enemy.ap > 0 && enemy.alive && acted < 2) {
      acted += 1;
      const target = bestTarget(state, enemy);
      if (target) {
        steps.push({ kind: 'attack', unit: enemy, target });
        resolveAttack(state, enemy, target);
        continue;
      }
      const dest = bestMove(state, enemy);
      if (!dest) { enemy.ap = 0; break; }
      const reach = reachable(state, enemy);
      const path = pathTo(reach, enemy, dest[0], dest[1]);
      enemy.x = dest[0]; enemy.y = dest[1];
      enemy.ap -= 1;
      steps.push({ kind: 'move', unit: enemy, path });
    }
  }
  return steps;
}

function bestTarget(state, enemy) {
  const targets = living(state, 'player').filter((p) => canAttack(state, enemy, p));
  if (!targets.length) return null;
  // Weakest first, medics and pyros are priority prey at equal health.
  const priority = { medic: 0, pyro: 1, ranger: 2, vanguard: 3 };
  targets.sort((a, b) =>
    (a.hp + priority[a.cls] * 2) - (b.hp + priority[b.cls] * 2));
  return targets[0];
}

function bestMove(state, enemy) {
  const reach = reachable(state, enemy);
  const players = living(state, 'player');
  if (!players.length) return null;
  const c = CLASSES[enemy.cls];
  let best = null, bestScore = -Infinity;
  const consider = (x, y) => {
    const nearest = Math.min(...players.map((p) => dist(x, y, p.x, p.y)));
    let score = -nearest * 10;
    // Can we shoot someone from here next action?
    const ghost = { ...enemy, x, y };
    if (players.some((p) => canAttack(state, ghost, p))) score += 60;
    const t = terrainAt(state, x, y);
    score += t.cover * 0.35 + t.height * 7;
    if (c.ranged && nearest < 2) score -= 25; // archers dislike company
    if (c.ranged && nearest >= 3 && nearest <= 5) score += 8;
    score += state.rng.next() * 2; // break ties, seeded
    if (score > bestScore) { bestScore = score; best = [x, y]; }
  };
  consider(enemy.x, enemy.y);
  for (const k of reach.keys()) {
    const [x, y] = k.split(',').map(Number);
    if (unitAt(state, x, y)) continue; // occupied: not a destination
    consider(x, y);
  }
  if (best && best[0] === enemy.x && best[1] === enemy.y) return null;
  return best;
}
