// Ashfall Tactics — UI wiring, input, overlays and turn sequencing.
// Engine rules live in engine.js; drawing lives in render.js.

import { TILE, CLASSES, MISSIONS } from './data.js';
import {
  newBattle, byId, unitAt, living, reachable, pathTo, canAttack, hitChance,
  damageRange, resolveAttack, resolveAbility, abilityTargets, startPlayerTurn,
  planEnemyTurn, maxRange, dist,
} from './engine.js';
import { drawBoard } from './render.js';
import { seedFromUrl, makeRng } from './rng.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const ctx = canvas.getContext('2d');

const seed = seedFromUrl();
$('seed-label').textContent = `seed ${seed % 100000}`;

let state = null;
let campaign = { mission: 0, kills: 0, turns: 0, losses: 0 };
let armedAbility = false;
let busy = false; // enemy phase / animations lock input
const view = {
  phase: 'player', selectedId: null,
  moveTiles: new Set(), abilityTiles: [], targetIds: new Set(),
  hover: null, path: null, anims: new Map(), floaters: [], effects: [],
};

const selected = () => (state ? byId(state, state.selectedId) : null);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- logging
function log(html, cls = '') {
  const li = document.createElement('li');
  li.innerHTML = html;
  if (cls) li.className = cls;
  const list = $('log-list');
  list.prepend(li);
  while (list.children.length > 40) list.lastChild.remove();
}

function floater(unit, text, color, big = false) {
  view.floaters.push({ x: unit.x, y: unit.y, text, color, big, start: performance.now() });
}

// ------------------------------------------------------------- overlays
function showOverlay(html) {
  const ov = $('overlay');
  ov.innerHTML = html;
  ov.classList.add('show');
}
function hideOverlay() {
  $('overlay').classList.remove('show');
  $('overlay').innerHTML = '';
}

function titleScreen() {
  const cards = MISSIONS.map((m, i) => `
    <button class="mission-card" data-mission="${i}">
      <b>${m.name.replace(/^Mission \d+ — /, '')}</b>
      <span>${m.brief}</span>
      <span class="foes">${m.enemies.length} Covenant foes</span>
    </button>`).join('');
  showOverlay(`
    <div class="sheet">
      <div class="kicker">EMBER COMPANY · TURN-BASED TACTICS</div>
      <h2>ASHFALL TACTICS</h2>
      <p>Lead Bram, Sella, Odile and Tomas through three missions in the ashlands.
      Every soldier gets <b>2 actions</b> a turn — move, shoot, or use a class ability.
      Charwood gives cover, cinder hills give high ground, and the Covenant shoots back.</p>
      <div class="mission-cards">${cards}</div>
      <div class="row">
        <button class="btn primary" id="ov-campaign">Start campaign</button>
        <button class="btn" id="ov-help">How to play</button>
      </div>
    </div>`);
  $('ov-campaign').onclick = () => startMission(0, true);
  $('ov-help').onclick = () => helpScreen(titleScreen);
  document.querySelectorAll('[data-mission]').forEach((el) => {
    el.onclick = () => startMission(Number(el.dataset.mission), false);
  });
}

function helpScreen(back) {
  showOverlay(`
    <div class="sheet">
      <div class="kicker">FIELD MANUAL</div>
      <h2>How to play</h2>
      <div class="howto">
        <p><b>Goal.</b> Wipe out the Covenant force on the map before they wipe out your squad of four.</p>
        <p><b>Actions.</b> Each soldier has 2 actions per turn. Moving (blue tiles), attacking
        (red-ringed enemies) and abilities each cost 1. Click a soldier, then a destination or target.</p>
        <p><b>Terrain.</b> Charwood: −20% to be hit, costs 2 to enter. Cinder hill: +10% hit,
        +1 range for ranged units, and you can shoot over walls. Rock and ruined walls block shots;
        water is impassable.</p>
        <p><b>Classes.</b> Bram the Vanguard tanks with Shieldwall. Sella the Ranger snipes with
        Deadeye. Odile the Pyro lobs Firestorms that hurt everyone near the blast — friend or foe.
        Tomas the Medic heals 10 HP and still carries a pistol.</p>
        <p><b>Keys.</b> 1–4 select · Tab next soldier · Q ability · Space end turn · R restart · Esc cancel.</p>
      </div>
      <div class="row"><button class="btn primary" id="ov-back">Back</button></div>
    </div>`);
  $('ov-back').onclick = back;
}

function endScreen(won) {
  const survivors = living(state, 'player').length;
  const isLast = state.missionIndex >= MISSIONS.length - 1;
  const title = won ? (isLast && campaign.active ? 'THE ASHLANDS ARE QUIET' : 'MISSION COMPLETE') : 'SQUAD LOST';
  const sub = won
    ? (isLast && campaign.active
        ? 'Vesskar is dead and the Covenant scatters. Ember Company marches home under a clearing sky.'
        : `${state.mission.name} is yours. The Covenant falls back into the ash.`)
    : 'The ash takes another company. Regroup and try the mission again.';
  showOverlay(`
    <div class="sheet">
      <div class="kicker">${won ? 'VICTORY' : 'DEFEAT'} · ${state.mission.name.toUpperCase()}</div>
      <h2>${title}</h2>
      <p>${sub}</p>
      <div class="stats">
        <div class="stat"><b>${state.turn}</b><span>Turns</span></div>
        <div class="stat"><b>${survivors}/4</b><span>Survivors</span></div>
        <div class="stat"><b>${campaign.kills}</b><span>Campaign kills</span></div>
      </div>
      <div class="row">
        ${won && !isLast ? '<button class="btn primary" id="ov-next">Next mission →</button>' : ''}
        <button class="btn ${won && !isLast ? '' : 'primary'}" id="ov-retry">${won ? 'Replay mission' : 'Try again'}</button>
        <button class="btn" id="ov-menu">Mission select</button>
      </div>
    </div>`);
  const next = $('ov-next');
  if (next) next.onclick = () => startMission(state.missionIndex + 1, campaign.active);
  $('ov-retry').onclick = () => startMission(state.missionIndex, campaign.active);
  $('ov-menu').onclick = titleScreen;
}

// ------------------------------------------------------------- battle flow
function startMission(index, campaignRun) {
  if (campaignRun && index === 0) campaign = { mission: 0, kills: 0, turns: 0, losses: 0, active: true };
  if (!campaignRun) campaign.active = false;
  campaign.mission = index;
  state = newBattle(index, makeRng(seed + index * 7919));
  armedAbility = false;
  busy = false;
  view.floaters = [];
  view.effects = [];
  view.anims.clear();
  $('log-list').innerHTML = '';
  $('mission-name').textContent = state.mission.name;
  hideOverlay();
  log(`<b>${state.mission.name}</b> — ${state.mission.brief}`, 'sys');
  log(`Your move. ${living(state, 'enemy').length} Covenant foes on the field.`);
  refresh();
}

function refresh() {
  if (!state) return;
  view.phase = state.phase;
  view.selectedId = state.selectedId;
  const unit = selected();
  view.moveTiles = new Set();
  view.abilityTiles = [];
  view.targetIds = new Set();
  view.path = null;
  if (state.phase === 'player' && unit && unit.alive && unit.ap > 0 && !busy) {
    if (armedAbility) {
      view.abilityTiles = abilityTargets(state, unit);
    } else {
      view.moveTiles = new Set([...reachable(state, unit).keys()]
        .filter((k) => { const [x, y] = k.split(',').map(Number); return !unitAt(state, x, y); }));
      for (const foe of living(state, 'enemy')) {
        if (canAttack(state, unit, foe)) view.targetIds.add(foe.id);
      }
    }
  }
  const banner = $('turn-banner');
  banner.textContent = state.phase === 'player' ? 'YOUR TURN'
    : state.phase === 'enemy' ? 'COVENANT TURN' : state.phase === 'won' ? 'VICTORY' : 'DEFEAT';
  banner.className = `banner ${state.phase === 'player' ? 'player' : state.phase === 'enemy' ? 'enemy' : 'done'}`;
  $('turn-count').textContent = `Turn ${state.turn}`;
  $('btn-end').disabled = state.phase !== 'player' || busy;
  renderSquad();
  renderInspector();
  renderPreview();
}

function renderSquad() {
  const wrap = $('squad');
  wrap.innerHTML = '';
  for (const u of state.units.filter((x) => x.side === 'player')) {
    const c = CLASSES[u.cls];
    const btn = document.createElement('button');
    btn.className = 'unit-card' +
      (state.selectedId === u.id ? ' selected' : '') +
      (!u.alive ? ' dead' : u.ap <= 0 ? ' spent' : '');
    btn.innerHTML = `
      <span class="avatar" style="background:${c.color}">${c.glyph}</span>
      <span class="meta">
        <span class="name">${u.name} ${u.shield ? `🛡${u.shield}` : ''}</span>
        <span class="role">${c.title} · ${u.alive ? `${u.hp} HP` : 'down'}</span>
        <span class="hpbar"><i class="${u.hp / u.maxHp <= 0.35 ? 'low' : ''}" style="width:${(u.hp / u.maxHp) * 100}%"></i></span>
        <span class="pips"><span class="pip ${u.ap >= 1 ? 'on' : ''}"></span><span class="pip ${u.ap >= 2 ? 'on' : ''}"></span></span>
      </span>`;
    btn.onclick = () => selectUnit(u.id);
    wrap.appendChild(btn);
  }
}

function renderInspector() {
  const unit = selected();
  const title = $('insp-title');
  const body = $('insp-body');
  const actions = $('insp-actions');
  actions.innerHTML = '';
  if (!unit || !unit.alive) {
    title.textContent = 'Select a unit';
    body.innerHTML = '<p class="hint">Click one of your soldiers, or press Tab to cycle.</p>';
    return;
  }
  const c = CLASSES[unit.cls];
  title.textContent = `${unit.name} — ${c.title}`;
  body.innerHTML = `
    <div class="stat-grid">
      <div><b>${unit.hp}/${unit.maxHp}</b><span>Health</span></div>
      <div><b>${unit.ap}</b><span>Actions</span></div>
      <div><b>${c.move}</b><span>Move</span></div>
      <div><b>${c.range[0]}–${maxRange(state, unit)}</b><span>Range</span></div>
    </div>
    <p class="ability-note"><b>${c.weapon}</b> · ${c.dmg[0]}–${c.dmg[1]} dmg · ${c.acc}% base hit<br>
    <b>${c.ability.name}:</b> ${c.ability.text}</p>`;
  if (state.phase === 'player' && unit.ap > 0 && !busy) {
    const ab = document.createElement('button');
    ab.className = `btn ability ${armedAbility ? 'armed' : ''}`;
    ab.textContent = armedAbility ? 'Cancel ability' : `${c.ability.name} (Q)`;
    ab.onclick = () => useAbilityButton();
    actions.appendChild(ab);
    const wait = document.createElement('button');
    wait.className = 'btn';
    wait.textContent = 'Wait';
    wait.onclick = () => { unit.ap = 0; armedAbility = false; advanceSelection(); refresh(); };
    actions.appendChild(wait);
  }
}

function hoveredEnemy() {
  if (!view.hover || !state) return null;
  const u = unitAt(state, view.hover.x, view.hover.y);
  return u && u.side === 'enemy' ? u : null;
}

function renderPreview() {
  const box = $('preview');
  const unit = selected();
  const foe = hoveredEnemy();
  if (!unit || !foe || state.phase !== 'player' || busy || armedAbility || unit.ap <= 0) {
    box.classList.add('hidden');
    return;
  }
  const inRange = canAttack(state, unit, foe);
  const d0 = dist(unit.x, unit.y, foe.x, foe.y);
  const blocked = !inRange && d0 >= CLASSES[unit.cls].range[0] && d0 <= maxRange(state, unit);
  const { chance, mods } = hitChance(state, unit, foe);
  const [lo, hi] = damageRange(unit);
  const fc = CLASSES[foe.cls];
  box.classList.remove('hidden');
  box.innerHTML = `
    <h2>${inRange ? 'Attack preview' : blocked ? 'No line of sight — rock blocks the shot' : 'Out of range'}</h2>
    <div class="vs">
      <div class="who"><b>${unit.name}</b><span>${CLASSES[unit.cls].weapon}</span></div>
      <div class="arrow">➤</div>
      <div class="who"><b>${foe.name}</b><span>${fc.title} · ${foe.hp}/${foe.maxHp} HP</span></div>
    </div>
    <div class="odds">
      <div class="hit"><b>${inRange ? `${chance}%` : '—'}</b><span>Hit chance</span></div>
      <div><b>${lo}–${hi}</b><span>Damage</span></div>
      <div><b>${dist(unit.x, unit.y, foe.x, foe.y)}</b><span>Distance</span></div>
    </div>
    <div class="mods">${mods.map((m) =>
      `<span class="${m.value >= 0 ? 'plus' : 'minus'}">${m.value >= 0 ? '+' : ''}${m.value}</span> ${m.label}`).join(' · ')}</div>`;
}

// ------------------------------------------------------------- actions
function selectUnit(id) {
  if (!state || state.phase !== 'player' || busy) return;
  const u = byId(state, id);
  if (!u || !u.alive || u.side !== 'player') return;
  state.selectedId = id;
  armedAbility = false;
  refresh();
}

function advanceSelection() {
  const ready = living(state, 'player').filter((u) => u.ap > 0);
  if (ready.length) state.selectedId = ready[0].id;
}

function useAbilityButton() {
  const unit = selected();
  if (!unit || unit.ap <= 0 || busy) return;
  if (unit.cls === 'vanguard' || unit.cls === 'ranger') {
    const events = resolveAbility(state, unit, unit.x, unit.y);
    narrate(events);
    view.effects.push({
      kind: 'ring', x: unit.x, y: unit.y,
      color: unit.cls === 'vanguard' ? 'rgba(120,200,255,A)' : 'rgba(255,217,138,A)',
      start: performance.now(), dur: 550,
    });
    armedAbility = false;
    if (unit.ap <= 0) advanceSelection();
    refresh();
  } else {
    armedAbility = !armedAbility;
    refresh();
  }
}

function narrate(events) {
  for (const ev of events) {
    if (ev.type === 'attack') {
      const a = ev.attacker, t = ev.target;
      view.effects.push({
        kind: 'tracer', x1: a.x, y1: a.y, x2: t.x, y2: t.y,
        start: performance.now(), dur: 480,
      });
      if (!ev.hit) {
        floater(t, 'MISS', '#cfc4b0');
        log(`<b>${a.name}</b> attacks <b>${t.name}</b> (${ev.chance}%) — miss.`, a.side === 'enemy' ? 'foe' : '');
      }
    } else if (ev.type === 'damage') {
      floater(ev.unit, `−${ev.amount}${ev.crit ? ' CRIT' : ''}`, ev.unit.side === 'player' ? '#ff9a8a' : '#ffd98a', ev.crit);
      log(`<b>${ev.unit.name}</b> takes <b>${ev.amount}</b> damage${ev.crit ? ' (critical!)' : ''} — ${ev.unit.hp}/${ev.unit.maxHp} HP left.`,
        ev.unit.side === 'player' ? 'foe' : '');
    } else if (ev.type === 'shield') {
      floater(ev.unit, `🛡 −${ev.amount}`, '#9fd4ff');
    } else if (ev.type === 'death') {
      floater(ev.unit, 'DOWN', '#ff6a55', true);
      if (ev.unit.side === 'enemy') campaign.kills += 1; else campaign.losses += 1;
      log(`<b>${ev.unit.name}</b> (${CLASSES[ev.unit.cls].title}) is down!`, ev.unit.side === 'player' ? 'foe' : 'sys');
    } else if (ev.type === 'ability') {
      floater(ev.unit, ev.name.toUpperCase(), '#ffd98a');
      log(`<b>${ev.unit.name}</b> uses <b>${ev.name}</b>${ev.amount ? ` (+${ev.amount} shield)` : ''}.`);
    } else if (ev.type === 'firestorm') {
      view.effects.push({ kind: 'blast', x: ev.x, y: ev.y, start: performance.now(), dur: 650 });
      log(`<b>${ev.unit.name}</b> calls down a <b>Firestorm</b>!`);
    } else if (ev.type === 'heal') {
      floater(ev.unit, `+${ev.amount}`, '#8fd973');
      view.effects.push({ kind: 'ring', x: ev.unit.x, y: ev.unit.y, color: 'rgba(127,201,107,A)', start: performance.now(), dur: 550 });
      log(`<b>${ev.by.name}</b> patches up <b>${ev.unit.name}</b> for ${ev.amount} HP.`);
    }
  }
}

async function animateMove(unit, path) {
  const dur = Math.max(180, (path.length - 1) * 130);
  view.anims.set(unit.id, { kind: 'move', path, start: performance.now(), dur });
  await sleep(dur + 30);
  view.anims.delete(unit.id);
}

async function playerMove(unit, tx, ty) {
  const reach = reachable(state, unit);
  const path = pathTo(reach, unit, tx, ty);
  busy = true;
  refresh();
  await animateMove(unit, path);
  unit.x = tx; unit.y = ty;
  unit.ap -= 1;
  busy = false;
  if (unit.ap <= 0) advanceSelection();
  refresh();
}

async function playerAttack(unit, foe) {
  busy = true;
  refresh();
  const events = resolveAttack(state, unit, foe);
  narrate(events);
  await sleep(520);
  busy = false;
  if (state.phase === 'won' || state.phase === 'lost') return finishBattle();
  if (unit.ap <= 0 || !unit.alive) advanceSelection();
  refresh();
}

async function playerAbilityAt(unit, tx, ty) {
  busy = true;
  armedAbility = false;
  refresh();
  const events = resolveAbility(state, unit, tx, ty);
  narrate(events);
  await sleep(650);
  busy = false;
  if (state.phase === 'won' || state.phase === 'lost') return finishBattle();
  if (unit.ap <= 0 || !unit.alive) advanceSelection();
  refresh();
}

function finishBattle() {
  campaign.turns += state.turn;
  refresh();
  setTimeout(() => endScreen(state.phase === 'won'), 650);
}

async function endTurn() {
  if (!state || state.phase !== 'player' || busy) return;
  armedAbility = false;
  state.phase = 'enemy';
  busy = true;
  log(`— Covenant turn ${state.turn} —`, 'foe');
  refresh();
  await sleep(420);

  // Plan the whole enemy turn up front (engine mutates state), then replay
  // the steps with animation. Attack events were resolved during planning,
  // so re-derive narration from the step list.
  const snapshot = state.units.map((u) => ({ id: u.id, x: u.x, y: u.y, hp: u.hp, alive: u.alive, shield: u.shield }));
  const steps = planEnemyTurn(state);
  // Rewind positions/health, then play steps forward visually.
  const final = state.units.map((u) => ({ id: u.id, x: u.x, y: u.y, hp: u.hp, alive: u.alive, shield: u.shield, ap: u.ap }));
  for (const s of snapshot) Object.assign(byId(state, s.id), s);

  for (const step of steps) {
    if (step.kind === 'move') {
      await animateMove(step.unit, step.path);
      step.unit.x = step.path[step.path.length - 1][0];
      step.unit.y = step.path[step.path.length - 1][1];
      refresh();
    } else {
      // Recompute the outcome display from the pre-planned final state:
      // damage = hp before this step minus hp after (tracked below).
      const target = step.target;
      const hpBefore = target.hp;
      const shieldBefore = target.shield;
      // Find this attack's slice of the total change by replaying totals.
      step._hpBefore = hpBefore;
      step._shieldBefore = shieldBefore;
      view.effects.push({
        kind: 'tracer', x1: step.unit.x, y1: step.unit.y, x2: target.x, y2: target.y,
        start: performance.now(), dur: 480,
      });
      await sleep(430);
      // Apply the recorded end-state for this target if this was its last hit.
      const laterHits = steps.slice(steps.indexOf(step) + 1)
        .some((s) => s.kind === 'attack' && s.target === target);
      const fin = final.find((f) => f.id === target.id);
      if (!laterHits) {
        const dealt = Math.max(0, hpBefore - fin.hp);
        const absorbed = Math.max(0, shieldBefore - fin.shield);
        if (absorbed > 0) floater(target, `🛡 −${absorbed}`, '#9fd4ff');
        if (dealt > 0) {
          floater(target, `−${dealt}`, '#ff9a8a');
          log(`<b>${step.unit.name}</b> hits <b>${target.name}</b> for <b>${dealt}</b> — ${fin.hp}/${target.maxHp} HP left.`, 'foe');
        } else if (absorbed === 0) {
          floater(target, 'MISS', '#cfc4b0');
          log(`<b>${step.unit.name}</b> attacks <b>${target.name}</b> — miss.`, 'foe');
        }
        target.hp = fin.hp;
        target.shield = fin.shield;
        if (!fin.alive && target.alive) {
          target.alive = false;
          campaign.losses += 1;
          floater(target, 'DOWN', '#ff6a55', true);
          log(`<b>${target.name}</b> is down!`, 'foe');
        }
      } else {
        log(`<b>${step.unit.name}</b> attacks <b>${target.name}</b>!`, 'foe');
      }
      refresh();
      await sleep(160);
    }
  }
  // Settle exact final state (positions, ap, shields).
  for (const f of final) Object.assign(byId(state, f.id), f);
  busy = false;
  if (state.phase === 'won' || state.phase === 'lost') return finishBattle();
  startPlayerTurn(state);
  log(`— Your turn ${state.turn} —`, 'sys');
  refresh();
}

// ------------------------------------------------------------- input
function tileFromEvent(ev) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((ev.clientX - rect.left) / (rect.width / (canvas.width / TILE)));
  const y = Math.floor((ev.clientY - rect.top) / (rect.height / (canvas.height / TILE)));
  return { x, y };
}

canvas.addEventListener('mousemove', (ev) => {
  if (!state) return;
  const t = tileFromEvent(ev);
  view.hover = t;
  const unit = selected();
  view.path = null;
  if (unit && state.phase === 'player' && !busy && !armedAbility &&
      view.moveTiles.has(`${t.x},${t.y}`)) {
    view.path = pathTo(reachable(state, unit), unit, t.x, t.y);
  }
  renderPreview();
});
canvas.addEventListener('mouseleave', () => { view.hover = null; view.path = null; renderPreview(); });

canvas.addEventListener('click', (ev) => {
  if (!state || state.phase !== 'player' || busy) return;
  const { x, y } = tileFromEvent(ev);
  const clicked = unitAt(state, x, y);
  const unit = selected();

  if (armedAbility && unit) {
    if (view.abilityTiles.some(([ax, ay]) => ax === x && ay === y)) {
      playerAbilityAt(unit, x, y);
    } else {
      armedAbility = false;
      refresh();
    }
    return;
  }
  if (clicked && clicked.side === 'player') { selectUnit(clicked.id); return; }
  if (!unit || unit.ap <= 0) return;
  if (clicked && clicked.side === 'enemy' && canAttack(state, unit, clicked)) {
    playerAttack(unit, clicked);
    return;
  }
  if (view.moveTiles.has(`${x},${y}`)) playerMove(unit, x, y);
});

$('btn-end').onclick = endTurn;
$('btn-restart').onclick = () => { if (state) startMission(state.missionIndex, campaign.active); };
$('btn-help').onclick = () => helpScreen(() => { hideOverlay(); refresh(); });

document.addEventListener('keydown', (ev) => {
  if (!state || busy) return;
  const squad = state.units.filter((u) => u.side === 'player');
  if (ev.key >= '1' && ev.key <= '4') selectUnit(squad[Number(ev.key) - 1].id);
  else if (ev.key === 'Tab') {
    ev.preventDefault();
    const ready = living(state, 'player').filter((u) => u.ap > 0);
    const pool = ready.length ? ready : living(state, 'player');
    const idx = pool.findIndex((u) => u.id === state.selectedId);
    selectUnit(pool[(idx + 1) % pool.length].id);
  } else if (ev.key === ' ') { ev.preventDefault(); endTurn(); }
  else if (ev.key === 'q' || ev.key === 'Q') useAbilityButton();
  else if (ev.key === 'r' || ev.key === 'R') startMission(state.missionIndex, campaign.active);
  else if (ev.key === 'h' || ev.key === 'H') helpScreen(() => { hideOverlay(); refresh(); });
  else if (ev.key === 'Escape') { armedAbility = false; refresh(); }
});

// ------------------------------------------------------------- main loop
function frame(now) {
  if (state) drawBoard(ctx, state, view, now);
  requestAnimationFrame(frame);
}

// Boot on mission 1 behind the title sheet so the board is alive immediately.
state = newBattle(0, makeRng(seed));
$('mission-name').textContent = state.mission.name;
refresh();
titleScreen();
requestAnimationFrame(frame);

// Small hook for scripted screenshots / playtests (real state, real renders).
window.ASH = {
  start: (i) => startMission(i, false),
  state: () => state,
  select: (i) => selectUnit(state.units.filter((u) => u.side === 'player')[i].id),
  hover: (x, y) => { view.hover = { x, y }; renderPreview(); },
  endTurn,
  title: titleScreen,
};
