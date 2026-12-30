import { test as base, expect } from '@playwright/test';
import { NONE, SIZES } from '../js/game.js';

const { width, height } = SIZES.small;

/** `game` drives the page, which fails the test if it throws or logs an error. */
const test = base.extend({
  game: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await use(new GamePage(page));
    expect(errors).toEqual([]);
  },
});

class GamePage {
  constructor(page) {
    this.page = page;
    this.score = page.locator('#score');
    this.best = page.locator('#best');
    this.message = page.locator('#message');
    this.undo = page.getByRole('button', { name: 'Undo', exact: true });
    this.redo = page.getByRole('button', { name: 'Redo', exact: true });
    this.scores = page.locator('#scores');
  }

  /** Open the page with stored values that are kept across reloads. */
  async open(stored = {}) {
    await this.page.addInitScript((values) => {
      for (const [key, value] of Object.entries(values))
        localStorage.getItem(`same-gnome.${key}`) ?? localStorage.setItem(`same-gnome.${key}`, JSON.stringify(value));
    }, stored);
    await this.page.goto('/');
  }

  /** Open a small game whose bottom row starts with the given colours. */
  async openRow(colours, stored = {}) {
    const cells = Array(width * height).fill(NONE);
    colours.forEach((colour, x) => { cells[(height - 1) * width + x] = colour; });
    await this.open({ game: { size: 'small', score: 5, width, height, cells }, ...stored });
  }

  stored(key) {
    return this.page.evaluate((k) => JSON.parse(localStorage.getItem(`same-gnome.${k}`)), key);
  }

  /** Page coordinates of a cell in the bottom row. */
  async cell(column) {
    const box = await this.page.locator('#board').boundingBox();
    const tile = box.width / width;
    return [box.x + (column + 0.5) * tile, box.y + box.height - tile / 2];
  }

  async hover(column) { await this.page.mouse.move(...await this.cell(column)); }

  async click(column) {
    await this.hover(column);
    await this.page.mouse.down();
    await this.page.mouse.up();
  }

  async press(name) { await this.page.getByRole('button', { name, exact: true }).click(); }

  async setTypes(value) {
    await this.press('Settings');
    await this.page.locator('#settings').getByLabel('Types of objects').selectOption(value);
    await this.page.locator('#settings').getByRole('button', { name: 'Close' }).click();
    await expect(this.page.locator('#settings')).toBeHidden();
  }

  /** Choose options in the settings dialog, then close it. */
  async set(...names) {
    await this.press('Settings');
    for (const name of names) await this.page.locator('#settings').getByText(name, { exact: true }).click();
    await this.page.locator('#settings').getByRole('button', { name: 'Close' }).click();
    await expect(this.page.locator('#settings')).toBeHidden();
  }
}

test('a first visit starts a small game', async ({ game }) => {
  await game.open();
  await expect(game.score).toHaveText('0');
  await expect(game.undo).toBeDisabled();
  await expect(game.redo).toBeDisabled();
  expect((await game.stored('game')).cells).toHaveLength(width * height);
});

test('every script and stylesheet is requested by version', async ({ game, page }) => {
  const urls = [];
  page.on('request', (request) => urls.push(request.url()));
  await game.open();
  await expect(game.score).toHaveText('0');
  const code = urls.filter((url) => /\.(js|css)\b/.test(url));
  expect(code.length).toBeGreaterThan(2);
  expect(code.filter((url) => !/\?v=[0-9a-f]{10}$/.test(url))).toEqual([]);
});

test('a mouse click removes a group, with undo and redo', async ({ game, page }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  await game.hover(0);
  await expect(game.message).toHaveText('1 point');
  await game.click(0);
  await expect(game.score).toHaveText('6');
  await page.keyboard.press('Control+z');
  await expect(game.score).toHaveText('5');
  await page.keyboard.press('Control+Shift+Z');
  await expect(game.score).toHaveText('6');
  await game.undo.click();
  await expect(game.score).toHaveText('5');
  await page.keyboard.press('Control+y');
  await expect(game.score).toHaveText('6');
});

test('leaving the board clears the message', async ({ game, page }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  await game.hover(0);
  await expect(game.message).toHaveText('1 point');
  await page.getByRole('banner').hover();
  await expect(game.message).toHaveText('');
});

test('only the main mouse button removes a group', async ({ game, page }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  await game.hover(0);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await expect(game.score).toHaveText('5');
});

test('the keyboard plays without clicking the board first', async ({ game, page }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  // The first press shows the cursor in the top left corner.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await expect(game.message).toHaveText('1 point');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect(game.message).toHaveText('No points');
  await page.keyboard.press('ArrowDown');
  await expect(game.message).toHaveText('');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowLeft');
  await expect(game.message).toHaveText('1 point');
  await page.keyboard.press('Space');
  await expect(game.score).toHaveText('6');
});

test('the game over dialog starts a new game from the keyboard', async ({ game, page }) => {
  await game.openRow([0, 0, 1]);
  await game.click(0);
  await page.keyboard.press('Control+z');
  await expect(game.scores).toBeVisible();
  await expect(game.scores.getByRole('heading')).toHaveText('New best score');
  await expect(game.scores).toContainText('5 points');
  await expect(game.scores.locator('tbody tr.highlight')).toContainText('5');
  await page.keyboard.press('Enter');
  await expect(game.scores).toBeHidden();
  await expect(game.score).toHaveText('0');
  await expect(page.locator('#board')).toBeFocused();
});

test('a click outside does not dismiss a finished game', async ({ game, page }) => {
  await game.openRow([0, 0, 1]);
  await game.click(0);
  await expect(game.scores).toBeVisible();
  await page.mouse.click(5, 5);
  // A dismissed dialog would close before the next frame.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(game.scores).toBeVisible();
});

test('the scores dialog lists each size and keeps the current game', async ({ game }) => {
  const date = '2026-01-02T12:00:00.000Z';
  await game.openRow([0, 0, 1], { scores: { small: [{ score: 9, date }, { score: 4, date }] } });
  await game.press('High scores');
  await expect(game.scores.locator('tbody tr')).toHaveCount(2);
  await game.scores.getByText('Large', { exact: true }).click();
  await expect(game.scores.getByText('No scores yet.')).toBeVisible();
  await game.scores.getByRole('button', { name: 'Close' }).click();
  await expect(game.scores).toBeHidden();
  await expect(game.score).toHaveText('5');
});

test('undo shortcuts are ignored while a dialog is open', async ({ game, page }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  await game.click(0);
  await game.press('How to play');
  await expect(page.locator('#help')).toBeVisible();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');
  await expect(page.locator('#help')).toBeHidden();
  await expect(game.score).toHaveText('6');
});

test('help credits the original and links to the licence', async ({ game, page }) => {
  await game.open();
  await game.press('How to play');
  await expect(page.locator('#help')).toContainText('Callum McKenzie');
  await expect(page.locator('#help').getByRole('link', { name: 'GNU GPL' })).toBeVisible();
});

test('a new game can be undone', async ({ game }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  await game.press('New game');
  await expect(game.score).toHaveText('0');
  await expect(game.message).toContainText('Undo');
  await game.undo.click();
  await expect(game.score).toHaveText('5');
});

test('closing settings without a new size keeps the game', async ({ game }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  await game.set('Medium', 'Small', 'Stones');
  await expect(game.score).toHaveText('5');
});

test('the best score follows the size and the current score', async ({ game }) => {
  const date = '2026-01-02T12:00:00.000Z';
  await game.openRow([0, 0, 0, 1, 1], { scores: { small: [{ score: 5, date }], medium: [{ score: 70, date }] } });
  await expect(game.best).toHaveText('5');
  await game.click(0);
  await expect(game.best).toHaveText('6');
  await game.set('Medium');
  await expect(game.best).toHaveText('70');
});

test('every control stays on screen', async ({ game, page }) => {
  await game.open();
  for (const [w, h] of [[1280, 800], [390, 700], [320, 560], [900, 362]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const target of [...await page.locator('header button:visible, footer button').all(), page.locator('#surface')]) {
      const box = await target.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(w);
      expect(box.y + box.height).toBeLessThanOrEqual(h);
    }
  }
});

test('choosing a size starts a new game and is remembered', async ({ game, page }) => {
  await game.openRow([0, 0, 1]);
  await game.set('Medium');
  await expect(game.score).toHaveText('0');
  expect((await game.stored('game')).size).toBe('medium');
  await page.reload();
  await expect(page.locator('input[name=size][value=medium]')).toBeChecked();
  await game.press('New game');
  expect((await game.stored('game')).size).toBe('medium');
});

test('theme and speed settings are remembered', async ({ game, page }) => {
  await game.open();
  await game.set('Planets', 'Original animation speed');
  await page.reload();
  await expect(page.locator('input[value=planets]')).toBeChecked();
  await expect(page.locator('input[name=classic]')).toBeChecked();
});

test('unknown stored settings fall back to the defaults', async ({ game, page }) => {
  await game.open({ settings: { size: 'huge', theme: 'toString', classic: 'yes' }, scores: 'junk' });
  await expect(page.locator('input[name=size][value=small]')).toBeChecked();
  await expect(page.locator('input[value=shapes]')).toBeChecked();
  await expect(page.locator('input[name=classic]')).not.toBeChecked();
  await game.press('High scores');
  await expect(game.scores.getByText('No scores yet.')).toBeVisible();
});

test.describe('with touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });

  test('the first tap selects and the second removes', async ({ game, page }) => {
    await game.openRow([0, 0, 0, 1, 1]);
    await page.touchscreen.tap(...await game.cell(0));
    await expect(game.message).toHaveText('1 point · tap again to remove');
    await expect(game.score).toHaveText('5');
    await page.touchscreen.tap(...await game.cell(1));
    await expect(game.score).toHaveText('6');
  });

  test('a new game in a portrait window is portrait', async ({ game }) => {
    await game.open({ settings: { size: 'small' } });
    const { width: columns, height: rows } = await game.stored('game');
    expect([columns, rows]).toEqual([height, width]);
  });
});

test.describe('the default size', () => {
  /** Check the size of the first game in a window of the given dimensions. */
  async function expectSize(game, page, [w, h], size) {
    await page.setViewportSize({ width: w, height: h });
    await game.open();
    await expect(page.locator(`input[name=size][value=${size}]`)).toBeChecked();
    expect((await game.stored('game')).size).toBe(size);
  }

  test('is small in a narrow window with a mouse', ({ game, page }) => expectSize(game, page, [390, 700], 'small'));

  test.describe('with touch', () => {
    test.use({ hasTouch: true });

    test('is tiny on a portrait phone', ({ game, page }) => expectSize(game, page, [390, 700], 'tiny'));
    test('is tiny on a landscape phone', ({ game, page }) => expectSize(game, page, [844, 390], 'tiny'));
    test('is small on a tablet', ({ game, page }) => expectSize(game, page, [768, 1024], 'small'));

    test('gives way to a stored size', async ({ game, page }) => {
      await page.setViewportSize({ width: 390, height: 700 });
      await game.open({ settings: { size: 'small' } });
      expect((await game.stored('game')).size).toBe('small');
    });
  });
});

test('the size labels fit on a narrow phone', async ({ game, page }) => {
  await page.setViewportSize({ width: 320, height: 560 });
  await game.open();
  await game.press('Settings');
  const overflowing = await page.locator('#settings .segments label').evaluateAll((labels) =>
    labels.filter((label) => label.scrollWidth > label.clientWidth).map((label) => label.textContent));
  expect(overflowing).toEqual([]);
});

test('continuous mode refills the board and keeps its own scores', async ({ game, page }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  await game.set('Continuous mode');
  await expect(game.score).toHaveText('0');
  expect((await game.stored('game')).continuous).toBe(true);

  // Three matching balls in the corner of a full board.
  await page.evaluate(([w, h]) => {
    const cells = Array.from({ length: w * h }, (_, i) => (i % w + Math.floor(i / w)) % 3);
    cells.fill(0, w * (h - 1), w * (h - 1) + 3);
    localStorage.setItem('same-gnome.game',
      JSON.stringify({ size: 'small', continuous: true, score: 5, width: w, height: h, cells }));
  }, [width, height]);
  await page.reload();
  await expect(page.locator('input[name=continuous]')).toBeChecked();
  await game.click(0);
  await expect(game.score).not.toHaveText('5');
  expect((await game.stored('game')).cells).not.toContain(NONE);

  const score = await game.score.textContent();
  await game.press('New game');
  await expect(game.score).toHaveText('0');
  await expect(game.best).toHaveText(score);
  await game.press('High scores');
  await expect(game.scores.locator('tbody tr')).toHaveCount(1);
  await game.scores.getByText('Continuous mode', { exact: true }).click();
  await expect(game.scores.getByText('No scores yet.')).toBeVisible();
});

test('choosing a number of types starts a new game with its own scores', async ({ game, page }) => {
  const date = '2026-01-02T12:00:00.000Z';
  await game.openRow([0, 0, 1], { scores: { small: [{ score: 9, date }], 'small-12': [{ score: 7, date }] } });
  await expect(game.best).toHaveText('9');
  await game.setTypes('12');
  await expect(game.best).toHaveText('7');
  expect(new Set((await game.stored('game')).cells).size).toBe(12);
  await page.reload();
  await expect(page.locator('select[name=colours]')).toHaveValue('12');

  await game.press('High scores');
  await expect(game.scores.locator('tbody tr')).toContainText(['7']);
  await game.scores.getByLabel('Types of objects').selectOption('Standard');
  await expect(game.scores.locator('tbody tr')).toContainText(['9']);
});

test('choosing the number of types that a size already has keeps the game', async ({ game }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  await game.setTypes('3');
  await expect(game.score).toHaveText('5');
});

test('an unknown stored number of types falls back to the standard', async ({ game, page }) => {
  await game.open({ settings: { colours: 99 } });
  await expect(page.locator('select[name=colours]')).toHaveValue('');
  expect((await game.stored('game')).colours).toBe(3);
});

for (const theme of ['Shapes', 'Stones', 'Planets']) {
  test(`${theme} has a picture for every type`, async ({ game, page }) => {
    const types = Array.from({ length: 12 }, (_, i) => i);
    await game.openRow(types, { game: {
      size: 'small', colours: 12, score: 0, width, height,
      cells: Array.from({ length: width * height }, (_, i) => (i < width ? 0 : i % width % 12)),
    } });
    await game.set(theme);
    const pictures = () => page.locator('#board').evaluate((canvas, [columns, rows]) => {
      const tile = canvas.width / columns;
      return Array.from({ length: 12 }, (_, x) =>
        canvas.getContext('2d').getImageData(x * tile, (rows - 1) * tile, tile, tile).data.join());
    }, [width, height]);
    await expect.poll(async () => new Set(await pictures()).size).toBe(12);
  });
}

test('the planets preview shows the first four in the order of play', async ({ game, page }) => {
  await game.open();
  const tiles = await page.locator('label:has([value=planets]) .preview i').evaluateAll((nodes) =>
    nodes.map(({ style }) => [style.backgroundImage.match(/planets[^"]*/)[0], parseFloat(style.backgroundPositionY)]));
  expect(tiles.map(([file]) => file)).toEqual(['planets.png', 'planets.png', 'planets-extra.webp', 'planets-extra.webp']);
  expect(tiles.map(([, y]) => Math.round(y))).toEqual([0, 33, 100, 0]);
});
