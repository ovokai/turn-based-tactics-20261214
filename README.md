# Ashfall Tactics

[![make.fun competition](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/ovokai/turn-based-tactics-20261214/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/ovokai/turn-based-tactics-20261214/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

A complete, original turn-based squad tactics game that runs offline in a desktop
browser from static files — no build step, no network, no libraries. Built for the
make.fun "best turn-based tactics game" competition.

Lead **Ember Company** — Bram the Vanguard, Sella the Ranger, Odile the Pyro and
Tomas the Medic — through three missions in the ashlands against the Ashen
Covenant, ending with Warlord Vesskar on his cinder pyre.

## How to play

Open `game/index.html` in Chrome (or serve the folder: `npx serve game`).

- Each soldier has **2 actions per turn**: move, attack, or use a class ability.
- Click a soldier (or press 1–4 / Tab), then click a blue tile to move along the
  previewed path, or a red-ringed enemy to attack. Hovering an enemy shows the
  full attack preview: hit chance with every modifier itemised, damage range,
  distance.
- **Terrain matters.** Charwood forest gives −20% cover but costs 2 to enter.
  Cinder hills give +10% hit, +1 range for ranged units, and line of sight over
  walls. Basalt rock and ruined walls block shots; mire water is impassable.
- **Abilities (Q):** Shieldwall (+8 shield), Deadeye (+25% hit, +4 damage),
  Firestorm (area bombardment that hurts friend and foe alike), Field dressing
  (heal 10 HP).
- The Covenant AI focuses your weakest and most valuable soldiers, takes cover
  and high ground, and keeps its archers at range. Battles are seeded
  (`?seed=12345` replays identically) and every roll is written to the battle log.
- Keys: 1–4 select · Tab cycle · Q ability · Space end turn · R restart · H help.

## Layout

- `game/` — the playable game: `index.html`, `style.css`, and ES modules under
  `game/src/` (`data.js` missions/classes, `engine.js` rules + AI,
  `render.js` canvas art, `main.js` UI, `rng.js` seeded RNG).
- `screenshots/` — real renders of the game.
- `main.ts` — Node 22 handover program: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`
  (the kit's library, unchanged).

## License

MIT — see `LICENSE`.
