// Static game data: terrain, unit classes and the three campaign missions.
// Maps are hand-authored ASCII; each character is one tile of the 13x10 board.

export const COLS = 13;
export const ROWS = 10;
export const TILE = 64;

// Terrain: move = action-point cost to enter (Infinity = impassable),
// cover = hit-chance penalty for shots at a unit standing here,
// height = elevation tier, blocks = stops ranged line of sight.
export const TERRAIN = {
  '.': { name: 'Ash plain', move: 1, cover: 0, height: 0, blocks: false },
  f: { name: 'Charwood', move: 2, cover: 20, height: 0, blocks: false },
  h: { name: 'Cinder hill', move: 2, cover: 0, height: 1, blocks: false },
  r: { name: 'Basalt rock', move: Infinity, cover: 0, height: 0, blocks: true },
  w: { name: 'Mire water', move: Infinity, cover: 0, height: 0, blocks: false },
  b: { name: 'Ruined wall', move: Infinity, cover: 0, height: 0, blocks: true },
};

// dmg is [min, max] rolled on a hit. range is [min, max] Manhattan distance.
// acc is base hit chance in percent before terrain modifiers.
export const CLASSES = {
  vanguard: {
    title: 'Vanguard', glyph: 'V', color: '#e8873a', hp: 30, move: 4,
    range: [1, 1], dmg: [8, 12], acc: 90, ranged: false,
    weapon: 'Ember maul',
    ability: { name: 'Shieldwall', text: 'Gain 8 shield until your next turn. Costs 1 action.' },
  },
  ranger: {
    title: 'Ranger', glyph: 'R', color: '#7fc96b', hp: 20, move: 4,
    range: [2, 5], dmg: [6, 10], acc: 85, ranged: true,
    weapon: 'Ashwood longbow',
    ability: { name: 'Deadeye', text: 'Next shot this turn: +25% hit and +4 damage. Costs 1 action.' },
  },
  pyro: {
    title: 'Pyro', glyph: 'P', color: '#e05a4e', hp: 18, move: 3,
    range: [2, 4], dmg: [5, 8], acc: 80, ranged: true,
    weapon: 'Cinder lobber',
    ability: { name: 'Firestorm', text: 'Bombard a tile: 6–9 damage to everything on and beside it. Costs 1 action, range 4.' },
  },
  medic: {
    title: 'Medic', glyph: 'M', color: '#5aa7e8', hp: 20, move: 4,
    range: [1, 3], dmg: [4, 7], acc: 85, ranged: true,
    weapon: 'Field pistol',
    ability: { name: 'Field dressing', text: 'Heal an ally in range 3 for 10 HP. Costs 1 action.' },
  },
  // Enemy classes (the Ashen Covenant).
  brute: {
    title: 'Ash Brute', glyph: 'B', color: '#9a8f85', hp: 26, move: 3,
    range: [1, 1], dmg: [6, 10], acc: 82, ranged: false, weapon: 'Slag club',
  },
  archer: {
    title: 'Covenant Archer', glyph: 'A', color: '#b08cc9', hp: 16, move: 3,
    range: [2, 5], dmg: [4, 8], acc: 80, ranged: true, weapon: 'Bone bow',
  },
  zealot: {
    title: 'Cinder Zealot', glyph: 'Z', color: '#d96f22', hp: 18, move: 4,
    range: [1, 2], dmg: [6, 9], acc: 84, ranged: true, weapon: 'Flame brand',
  },
  warlord: {
    title: 'Warlord Vesskar', glyph: 'W', color: '#c22f2f', hp: 44, move: 3,
    range: [1, 2], dmg: [9, 14], acc: 88, ranged: true, weapon: 'Heartfire axe',
  },
};

export const SQUAD = [
  { cls: 'vanguard', name: 'Bram' },
  { cls: 'ranger', name: 'Sella' },
  { cls: 'pyro', name: 'Odile' },
  { cls: 'medic', name: 'Tomas' },
];

// Deployment tiles (left edge) and enemy spawns per mission.
export const MISSIONS = [
  {
    name: 'Mission 1 — The Charwood Road',
    brief: 'Covenant raiders hold the road through the burnt forest. Clear them out.',
    map: [
      '.............',
      '..ff....rr...',
      '..ff..h......',
      '......hh..f..',
      '....rr....ff.',
      '....rrww.....',
      '.....ww...h..',
      '..f.......hh.',
      '..ff....rr...',
      '.............',
    ],
    deploy: [[0, 3], [0, 4], [0, 5], [0, 6]],
    enemies: [
      { cls: 'brute', name: 'Raider', x: 9, y: 4 },
      { cls: 'brute', name: 'Raider', x: 10, y: 6 },
      { cls: 'archer', name: 'Lookout', x: 11, y: 2 },
      { cls: 'zealot', name: 'Acolyte', x: 8, y: 7 },
      { cls: 'archer', name: 'Lookout', x: 11, y: 8 },
    ],
  },
  {
    name: 'Mission 2 — Ruins of Kell',
    brief: 'The Covenant digs in the ruined chapel. Walls block shots — flank through the trees.',
    map: [
      '....bb.......',
      '.f..b..ff....',
      '.f.....bb..h.',
      '...rr........',
      '......bb..f..',
      '..h...b...ff.',
      '..hh......rr.',
      '.....ww......',
      '.ff..ww...f..',
      '.............',
    ],
    deploy: [[0, 4], [0, 5], [1, 5], [0, 6]],
    enemies: [
      { cls: 'brute', name: 'Chapel Guard', x: 8, y: 3 },
      { cls: 'brute', name: 'Chapel Guard', x: 9, y: 5 },
      { cls: 'archer', name: 'Roost Archer', x: 11, y: 1 },
      { cls: 'archer', name: 'Roost Archer', x: 12, y: 4 },
      { cls: 'zealot', name: 'Flame Acolyte', x: 7, y: 6 },
      { cls: 'zealot', name: 'Flame Acolyte', x: 10, y: 8 },
      { cls: 'brute', name: 'Dig Foreman', x: 11, y: 7 },
    ],
  },
  {
    name: 'Mission 3 — Vesskar’s Pyre',
    brief: 'Warlord Vesskar makes his stand on the cinder hills. End the Covenant here.',
    map: [
      '..f....hh....',
      '....rr.hhh...',
      '.ff....hh..f.',
      '......rr.....',
      '.h..........h',
      '.hh...bb...hh',
      '......bb.....',
      '..f....ww..f.',
      '....h..ww....',
      '.............',
    ],
    deploy: [[0, 4], [0, 5], [1, 4], [1, 6]],
    enemies: [
      { cls: 'warlord', name: 'Vesskar', x: 10, y: 4 },
      { cls: 'brute', name: 'Pyre Guard', x: 9, y: 3 },
      { cls: 'brute', name: 'Pyre Guard', x: 9, y: 6 },
      { cls: 'archer', name: 'Hill Archer', x: 11, y: 1 },
      { cls: 'archer', name: 'Hill Archer', x: 12, y: 8 },
      { cls: 'zealot', name: 'Pyre Acolyte', x: 8, y: 5 },
      { cls: 'zealot', name: 'Pyre Acolyte', x: 11, y: 6 },
      { cls: 'brute', name: 'Ash Houndmaster', x: 7, y: 2 },
    ],
  },
];
