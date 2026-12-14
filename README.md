# tactics-fb5-entry

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Abkhas/tactics-fb5-entry/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Abkhas/tactics-fb5-entry/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Saltwake: the drowned coast** is a turn-based tactics game for
[make.fun](https://make.fun)'s best turn-based tactics game bounty. Four survivors hold a
lighthouse against the drowned while the tide eats the map. Three shores, four crew classes,
terrain that soaks and coral that gives high ground.

## Play

The game is plain static files under `game/`, with no build step. Serve the folder and open
`game/index.html` in desktop Chrome:

```sh
node serve.ts
```

Then open <http://localhost:8080>. The first screen is the campaign: the three shores, the
four survivors, and a ledger of every run that ended. The board is isometric; a footer lists
your orders with their prices, and hovering a foe shows a HIT card with the odds, the damage
and whether the blow kills.

Controls: mouse for everything, plus Enter (confirm), Esc or right-click (back),
Tab (next crew member), 1-4 (abilities), E (end turn), H (help), M (mute), R (restart).

## Hand in

`main.ts` copies `game/` and `screenshots/` to the output directory and writes the dossier:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Screenshots

`screenshots/` holds four renders of the game, with their scenes in `shots.json`; each is
staged by `?shot=<name>&seed=<n>` on a fresh battle played forward by the real rules.

## Layout

- `game/` - the game: `index.html` and ES modules under `game/src/` (rules, AI, maps, render, scene)
- `screenshots/` - the four screenshots, the first by name is the cover
- `main.ts` - the entrypoint that hands the game in
- `serve.ts` - a small static server for local play
- `vendor/makefun-game.ts` - the make.fun dossier library, unchanged

## License

MIT. See `LICENSE`.
