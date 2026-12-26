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
    this.message = page.locator('#message');
    this.undo = page.getByRole('button', { name: 'Undo move', exact: true });
    this.redo = page.getByRole('button', { name: 'Redo move', exact: true });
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

  async menu(name, item) {
    await this.page.locator('#menubar').getByRole('button', { name, exact: true }).click();
    await this.page.locator('.menu:popover-open').getByText(item, { exact: true }).click();
    await expect(this.page.locator('.menu:popover-open')).toHaveCount(0);
  }
}

test('a first visit starts a small game', async ({ game }) => {
  await game.open();
  await expect(game.score).toHaveText('Score: 0');
  await expect(game.undo).toBeDisabled();
  await expect(game.redo).toBeDisabled();
  expect((await game.stored('game')).cells).toHaveLength(width * height);
});

test('a mouse click removes a group, with undo and redo', async ({ game, page }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  await game.hover(0);
  await expect(game.message).toHaveText('1 point');
  await game.click(0);
  await expect(game.score).toHaveText('Score: 6');
  await page.keyboard.press('Control+z');
  await expect(game.score).toHaveText('Score: 5');
  await page.keyboard.press('Control+Shift+Z');
  await expect(game.score).toHaveText('Score: 6');
  await game.undo.click();
  await expect(game.score).toHaveText('Score: 5');
  await page.keyboard.press('Control+y');
  await expect(game.score).toHaveText('Score: 6');
});

test('leaving the board clears the message', async ({ game, page }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  await game.hover(0);
  await expect(game.message).toHaveText('1 point');
  await page.locator('#statusbar').hover();
  await expect(game.message).toHaveText('');
});

test('only the main mouse button removes a group', async ({ game, page }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  await game.hover(0);
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await expect(game.score).toHaveText('Score: 5');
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
  await expect(game.score).toHaveText('Score: 6');
});

test('the game over dialog starts a new game from the keyboard', async ({ game, page }) => {
  await game.openRow([0, 0, 1]);
  await game.click(0);
  await page.keyboard.press('Control+z');
  await expect(game.scores).toBeVisible();
  await expect(game.scores.getByRole('heading')).toHaveText('Congratulations!');
  await expect(game.scores).toContainText('Your score is the best! You scored 5.');
  await expect(game.scores.locator('tbody tr.highlight')).toContainText('5');
  await page.keyboard.press('Enter');
  await expect(game.scores).toBeHidden();
  await expect(game.score).toHaveText('Score: 0');
  await expect(page.locator('#board')).toBeFocused();
});

test('the scores dialog lists each size and keeps the current game', async ({ game }) => {
  const date = '2026-01-02T12:00:00.000Z';
  await game.openRow([0, 0, 1], { scores: { small: [{ score: 9, date }, { score: 4, date }] } });
  await game.menu('Game', 'Scores');
  await expect(game.scores.locator('tbody tr')).toHaveCount(2);
  await game.scores.getByLabel('Size').selectOption('Large');
  await expect(game.scores.getByText('No scores yet.')).toBeVisible();
  await game.scores.getByRole('button', { name: 'Close' }).click();
  await expect(game.scores).toBeHidden();
  await expect(game.score).toHaveText('Score: 5');
});

test('undo shortcuts are ignored while a dialog is open', async ({ game, page }) => {
  await game.openRow([0, 0, 0, 1, 1]);
  await game.click(0);
  await game.menu('Help', 'Contents');
  await expect(page.locator('#help')).toBeVisible();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');
  await expect(page.locator('#help')).toBeHidden();
  await expect(game.score).toHaveText('Score: 6');
});

test('the About dialog opens', async ({ game, page }) => {
  await game.open();
  await game.menu('Help', 'About');
  await expect(page.locator('#about')).toBeVisible();
});

test('choosing a size starts a new game and is remembered', async ({ game, page }) => {
  await game.openRow([0, 0, 1]);
  await game.menu('Size', 'Medium');
  await expect(game.score).toHaveText('Score: 0');
  expect((await game.stored('game')).size).toBe('medium');
  await page.reload();
  await expect(page.locator('input[name=size][value=medium]')).toBeChecked();
  await game.menu('Game', 'New Game');
  expect((await game.stored('game')).size).toBe('medium');
});

test('theme and speed settings are remembered', async ({ game, page }) => {
  await game.open();
  await game.menu('View', 'Planets');
  await game.menu('View', 'Fast Animation');
  await page.reload();
  await expect(page.locator('input[value=planets]')).toBeChecked();
  await expect(page.locator('input[name=fast]')).toBeChecked();
});

test('unknown stored settings fall back to the defaults', async ({ game, page }) => {
  await game.open({ settings: { size: 'huge', theme: 'toString', fast: 'yes' }, scores: 'junk' });
  await expect(page.locator('input[value=small]')).toBeChecked();
  await expect(page.locator('input[value=stones]')).toBeChecked();
  await expect(page.locator('input[name=fast]')).not.toBeChecked();
  await game.menu('Game', 'Scores');
  await expect(game.scores.getByText('No scores yet.')).toBeVisible();
});

test.describe('with touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });

  test('the first tap selects and the second removes', async ({ game, page }) => {
    await game.openRow([0, 0, 0, 1, 1]);
    await page.touchscreen.tap(...await game.cell(0));
    await expect(game.message).toHaveText('1 point');
    await expect(game.score).toHaveText('Score: 5');
    await page.touchscreen.tap(...await game.cell(1));
    await expect(game.score).toHaveText('Score: 6');
  });

  test('a new game in a portrait window is portrait', async ({ game }) => {
    await game.open();
    const { width: columns, height: rows } = await game.stored('game');
    expect([columns, rows]).toEqual([height, width]);
  });
});
