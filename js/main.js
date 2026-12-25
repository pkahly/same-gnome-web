/* Page wiring: input, menus and dialogs, ported from upstream/ui.c and upstream/input.c.
 * Copyright (c) 2004 Callum McKenzie. GPL-2.0-or-later. */
import { Controller } from './controller.js';
import { SIZES } from './game.js';
import { scoresFor } from './scores.js';
import * as storage from './storage.js';
import { View } from './view.js';

const THEMES = { stones: 'assets/stones.png', planets: 'assets/planets.png' };

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const view = new View(canvas, $('frame'));

const saved = storage.load('settings', {});
const settings = {
  size: Object.hasOwn(SIZES, saved.size) ? saved.size : 'small',
  theme: Object.hasOwn(THEMES, saved.theme) ? saved.theme : 'stones',
  fast: saved.fast === true,
};

const controller = new Controller({
  view,
  storage,
  settings,
  ui: {
    isPortrait: () => $('frame').clientHeight > $('frame').clientWidth,
    setMessage,
    refresh,
    gameOver: showGameOver,
  },
});

function setMessage(text) {
  $('message').textContent = text;
}

function refresh() {
  const { game } = controller;
  $('score').textContent = `Score: ${game.score}`;
  for (const button of document.querySelectorAll('[data-action="undo"]')) button.disabled = !game.canUndo;
  for (const button of document.querySelectorAll('[data-action="redo"]')) button.disabled = !game.canRedo;
}

function openDialog(id) {
  $(id).showModal();
  // Focusing the close button can scroll a tall dialog to its end.
  $(id).scrollTop = 0;
}

function fillScores(size, highlight = 0) {
  $('scores-size').value = size;
  const scores = scoresFor(storage.load('scores', {}), size);
  $('scores-list').replaceChildren(...scores.map(({ score, date }, i) => {
    const row = document.createElement('tr');
    row.classList.toggle('highlight', i + 1 === highlight);
    for (const text of [i + 1, score, new Date(date).toLocaleDateString()])
      row.insertCell().textContent = text;
    return row;
  }));
  $('scores-empty').hidden = scores.length > 0;
}

function showScores() {
  $('scores-heading').textContent = 'Same GNOME Scores';
  $('scores-message').textContent = '';
  $('scores-close').textContent = 'Close';
  fillScores(controller.game.size);
  openDialog('scores');
}

function showGameOver(place) {
  const { game } = controller;
  $('scores-heading').textContent = place ? 'Congratulations!' : 'Game over!';
  $('scores-message').textContent = {
    0: 'Unfortunately your score did not make the top ten.',
    1: 'Your score is the best!',
  }[place] ?? 'Your score has made the top ten.';
  $('scores-message').textContent += ` You scored ${game.score}.`;
  $('scores-close').textContent = 'New Game';
  fillScores(game.size, place);
  openDialog('scores');
}

function setTheme(theme) {
  settings.theme = theme;
  view.setTheme(THEMES[theme]).catch(() => setMessage('No theme data was found.'));
}

const actions = {
  new: () => controller.newGame(),
  scores: showScores,
  undo: () => controller.undo(),
  redo: () => controller.redo(),
  fullscreen: () => (document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen()),
  help: () => openDialog('help'),
  about: () => openDialog('about'),
};

const options = {
  size(value) {
    settings.size = value;
    controller.newGame();
  },
  theme: setTheme,
  fast(_, checked) { settings.fast = checked; },
};

const ARROWS = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

function setUpPointer() {
  const forward = (method) => (event) =>
    controller[method](event.clientX, event.clientY, event.pointerType === 'mouse');
  const press = forward('press');

  canvas.addEventListener('pointermove', forward('hover'));
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button === 0) press(event);
  });
  canvas.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') controller.leave();
  });
}

function setUpKeyboard() {
  canvas.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key in ARROWS) controller.moveCursor(...ARROWS[event.key]);
    else if (event.key === ' ' || event.key === 'Enter') controller.removeSelection();
    else return;
    event.preventDefault();
  });

  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || document.querySelector('dialog[open]')) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    if (key === 'y' || event.shiftKey) controller.redo();
    else controller.undo();
  });
}

function setUpMenus() {
  $('menu-size').append(...Object.entries(SIZES).map(([value, { label }]) => {
    const item = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'size', value });
    item.append(input, ` ${label}`);
    return item;
  }));

  for (const menu of document.querySelectorAll('.menu')) {
    const button = document.querySelector(`[popovertarget="${menu.id}"]`);
    menu.addEventListener('beforetoggle', () => {
      const { left, bottom } = button.getBoundingClientRect();
      menu.style.left = `${left}px`;
      menu.style.top = `${bottom}px`;
    });
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    button.closest('.menu')?.hidePopover();
    canvas.focus();
    actions[button.dataset.action]();
  });

  for (const input of document.querySelectorAll('.menu input')) {
    input.checked = input.type === 'radio' ? settings[input.name] === input.value : settings[input.name];
    input.addEventListener('change', () => {
      input.closest('.menu').hidePopover();
      canvas.focus();
      options[input.name](input.value, input.checked);
      storage.save('settings', settings);
    });
  }

  document.querySelector('[data-action="fullscreen"]').hidden = !document.fullscreenEnabled;
}

function setUpDialogs() {
  $('scores-size').append(...Object.entries(SIZES).map(([value, { label }]) => new Option(label, value)));
  $('scores-size').addEventListener('change', (event) => fillScores(event.target.value));
  $('scores').addEventListener('close', () => {
    if (controller.game.over) controller.newGame();
    canvas.focus();
  });
}

setUpPointer();
setUpKeyboard();
setUpMenus();
setUpDialogs();
setTheme(settings.theme);

controller.start();
canvas.focus();
