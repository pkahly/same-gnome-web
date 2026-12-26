# Same GNOME for the web

A browser port of Same GNOME, the SameGame puzzle from GNOME Games. It keeps the original rules,
scoring, themes, board sizes and animation timing, and works with mouse, keyboard and touch.

## Playing

Remove groups of two or more matching objects. A group of *n* scores (*n* − 2)², and clearing the
board earns 1000 points.

| Input    | Select           | Remove            |
| -------- | ---------------- | ----------------- |
| Mouse    | Point at a group | Click             |
| Touch    | Tap a group      | Tap it again      |
| Keyboard | Arrow keys       | Space or Enter    |

Ctrl+Z undoes and Ctrl+Shift+Z redoes. The current game, settings and top ten scores are stored in
the browser.

## Development

Plain ES modules with no runtime dependencies or build step.

    node --test                  # unit tests
    python3 -m http.server       # then open http://localhost:8000

The browser tests in `e2e/` use [Playwright](https://playwright.dev):

    npm ci                       # or: corepack npm@10 ci
    node_modules/.bin/playwright install chromium-headless-shell firefox
    node_modules/.bin/playwright test

- `js/game.js`: rules, scoring, undo
- `js/controller.js`: game flow, selection, saving
- `js/timeline.js`, `js/spinner.js`: animation timing
- `js/scores.js`, `js/storage.js`: high scores and persistence
- `js/view.js`: canvas rendering
- `js/main.js`: input, menus, dialogs

To host it, set GitHub Pages to deploy from the root of the `master` branch.

## Differences from the original

- When a new game starts in a portrait window, the board's width and height are swapped.
- Undo during an animation can be redone.
- Scores show a date instead of a player name.

## Credits and licence

Same GNOME was written by Callum McKenzie (2004), succeeding the 1997 game by Miguel de Icaza,
Federico Mena and Horacio Peña. `upstream/` holds the C source from
[gnome-games 2.28.2](https://download.gnome.org/sources/gnome-games/2.28/), the last stable
series to include it. The images in `assets/` come from the same release; the PNG icons are rendered from its
SVG icon.

GPL-2.0-or-later; see [LICENSE](LICENSE).
