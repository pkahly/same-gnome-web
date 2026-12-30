# Same GNOME for the web

A browser port of Same GNOME, the SameGame puzzle from GNOME Games. It keeps the original rules,
scoring, themes and board sizes, plus a tiny board for phones, in an interface made for the web, and
works with mouse, keyboard and touch.

## Playing

Remove groups of two or more matching objects. A group of *n* scores (*n* − 2)², and clearing the
board earns 1000 points.

In continuous mode, a switch in settings, new objects drop in from the top to replace the removed ones.
Starting a new game saves the score. Each board size has separate high scores for this mode.

The number of types of objects can be set from 3 to 12 in settings. Each number has its own high scores.
With 12, the Planets theme has the four originals and all eight planets from
[Slingshot](https://github.com/pkahly/slingshot-web).

| Input    | Select           | Remove            |
| -------- | ---------------- | ----------------- |
| Mouse    | Point at a group | Click             |
| Touch    | Tap a group      | Tap it again      |
| Keyboard | Arrow keys       | Space or Enter    |

Ctrl+Z undoes and Ctrl+Shift+Z redoes. Undo also brings back an unfinished game replaced by a new one,
until the first move. The current game, settings and top ten scores are stored in
the browser.

## Development

Plain ES modules with no runtime dependencies or build step.

    npm test                     # unit tests, and browser checks from web-game-kit
    python3 -m http.server       # then open http://localhost:8000

After changing a script, a style, a picture or the page, update the versions in `index.html` that keep browsers from
using stale cached files. A test checks them.

    npm run stamp

The browser tests use [Playwright](https://playwright.dev). Set it up once, then run those in `e2e/`:

    npm ci                       # or: corepack npm@10 ci
    node_modules/.bin/playwright install chromium firefox
    node_modules/.bin/playwright test

- `js/game.js`: rules, scoring, undo
- `js/controller.js`: game flow, selection, saving
- `js/timeline.js`, `js/spinner.js`: animation timing
- `js/scores.js`, `js/storage.js`: high scores and persistence
- `js/view.js`: canvas rendering
- `js/main.js`: input, settings, dialogs
- `offline.js`, `sw.js`: offline play and updates, written by `npm run stamp` from
  [web-game-kit](https://github.com/pkahly/web-game-kit)

`scripts/extra_tiles.py` makes the `*-extra` images in `assets/`, for the types after the first four. It requires
numpy and Pillow, and a copy of the Slingshot source.

To host it, set GitHub Pages to deploy from the root of the `master` branch.

## Differences from the original

- A Tiny board size, 12 × 8, is new. It is the default on phones.
- Continuous mode is new.
- The number of types of objects can be chosen, and each theme has eight more.
- The third and fourth planets are from Slingshot. The original ones appear in games with more types.
- When a new game starts in a portrait window, the board's width and height are swapped.
- Undo during an animation can be redone.
- Turns animate faster. Settings has a switch for the original speed.
- The default theme, Shapes, is new. The original Stones and Planets are in settings.
- Animations are skipped when the system asks for reduced motion.
- Scores show a date instead of a player name.

## Credits and licence

Same GNOME was written by Callum McKenzie (2004), succeeding the 1997 game by Miguel de Icaza,
Federico Mena and Horacio Peña. `upstream/` holds the C source from
[gnome-games 2.28.2](https://download.gnome.org/sources/gnome-games/2.28/), the last stable
series to include it. The images in `assets/` come from the same release, except `shapes.svg` and the
`*-extra` images; the PNG icons are rendered from its SVG icon. `planets-extra.webp` is made from the planets of
Slingshot, copyright © 2007 Jonathan Musther and Bart Mak, GPL-2.0-or-later. `stones-extra.png` recolours the
original stones.

GPL-2.0-or-later; see [LICENSE](LICENSE).
