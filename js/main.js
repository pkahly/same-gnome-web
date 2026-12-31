/* Page wiring: input, settings and dialogs, ported from upstream/ui.c and upstream/input.c.
 * Copyright (c) 2004 Callum McKenzie. GPL-2.0-or-later. */
import { Controller } from './controller.js';
import { MAX_COLOURS, MIN_COLOURS, SIZES, coloursFor, isColourCount } from './game.js';
import { scoresFor, tableFor } from './scores.js';
import { keepUpdated } from '../offline.js';
import * as storage from './storage.js';
import { View } from './view.js';

/** The first sheet of a theme has the original four objects. `order` is that of View.setTheme(). */
const ORIGINALS = 4;
const THEMES = {
  shapes: { label: 'Shapes', urls: ['assets/shapes.svg', 'assets/shapes-extra.svg'] },
  stones: { label: 'Stones', urls: ['assets/stones.png', 'assets/stones-extra.png'] },
  planets: {
    label: 'Planets',
    urls: ['assets/planets.png', 'assets/planets-extra.webp'],
    order: [0, 1, 11, 4, 5, 6, 8, 7, 2, 3, 9, 10],
  },
};

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const view = new View(canvas, $('frame'), () => matchMedia('(prefers-reduced-motion: reduce)').matches);

/** A touch screen in one of the compact layouts in style.css. */
const PHONE = '(pointer: coarse) and ((max-width: 640px) or ((max-height: 480px) and (orientation: landscape)))';
const defaultSize = matchMedia(PHONE).matches ? 'tiny' : 'small';

const saved = storage.load('settings', {});
const settings = {
  size: Object.hasOwn(SIZES, saved.size) ? saved.size : defaultSize,
  theme: Object.hasOwn(THEMES, saved.theme) ? saved.theme : 'shapes',
  continuous: saved.continuous === true,
  /** The number of types of objects, or null for that of the board size. */
  colours: isColourCount(saved.colours) ? saved.colours : null,
  classic: saved.classic === true,
};

const controller = new Controller({
  view,
  storage,
  settings,
  ui: {
    isPortrait: () => $('frame').clientHeight > $('frame').clientWidth,
    setMessage,
    refresh,
    scored: showPoints,
    gameOver: showGameOver,
  },
});

function setMessage(text) {
  $('message').textContent = text;
}

const storedScores = ({ size, continuous, colours }) =>
  scoresFor(storage.load('scores', {}), tableFor(size, continuous, colours));

/** The value of a menu of types of objects, where the first option is the standard number. */
const parseColours = (value) => (value ? Number(value) : null);

function refresh() {
  const { game, canUndo, canRedo } = controller;
  $('score').textContent = game.score;
  $('best').textContent = Math.max(game.score, storedScores(game)[0]?.score ?? 0);
  document.querySelector('[data-action="undo"]').disabled = !canUndo;
  document.querySelector('[data-action="redo"]').disabled = !canRedo;
}

/** Float the points up from where a group was removed. */
function showPoints(points, group) {
  if (!points) return;
  const { x, y } = view.centreOf(group);
  const label = element('div', { className: 'points', ariaHidden: 'true' }, `+${points}`);
  Object.assign(label.style, { left: `${x}px`, top: `${y}px` });
  document.body.append(label);
  setTimeout(() => label.remove(), 800);
}

function openDialog(id) {
  $(id).showModal();
  // Focusing a button can scroll a tall dialog to it.
  $(id).scrollTop = 0;
}

function fillScores({ size, continuous, colours }, highlight = 0) {
  document.querySelector(`[name="scores-size"][value="${size}"]`).checked = true;
  $('scores-continuous').checked = continuous;
  $('scores-colours').value = colours === SIZES[size].colours ? '' : colours ?? '';
  const scores = storedScores({ size, continuous, colours });
  $('scores-list').replaceChildren(...scores.map(({ score, date }, i) => {
    const row = document.createElement('tr');
    row.classList.toggle('highlight', i + 1 === highlight);
    for (const text of [i + 1, score, new Date(date).toLocaleDateString()])
      row.insertCell().textContent = text;
    return row;
  }));
  document.querySelector('#scores table').hidden = scores.length === 0;
  $('scores-empty').hidden = scores.length > 0;
  $('scores-empty').textContent = continuous
    ? 'No scores yet. Starting a new game saves the score of a continuous one.'
    : 'No scores yet. Finish a game with these options to set one.';
}

/** Open the scores, headed by the result of a finished game if there is one. */
function openScores(heading, finished, place) {
  $('scores-heading').textContent = heading;
  $('result').hidden = !finished;
  $('scores-filter').hidden = finished;
  $('scores-new').hidden = !finished;
  // A stray click after the last move must not skip the result.
  $('scores').setAttribute('closedby', finished ? 'closerequest' : 'any');
  fillScores(controller.game, place);
  openDialog('scores');
}

function showGameOver(place) {
  const { cleared, score } = controller.game;
  $('result-score').textContent = score === 1 ? '1 point' : `${score} points`;
  $('result-place').textContent = place ? `Number ${place} in your top ten.` : 'Not in your top ten this time.';
  let heading = cleared ? 'Board cleared' : 'Game over';
  if (place === 1) heading = 'New best score';
  openScores(heading, true, place);
}

function setTheme(theme) {
  settings.theme = theme;
  view.setTheme(THEMES[theme].urls, THEMES[theme].order).catch(() => setMessage('No theme data was found.'));
}

const actions = {
  new: () => controller.newGame(),
  scores: () => openScores('High scores', false),
  undo: () => controller.undo(),
  redo: () => controller.redo(),
  fullscreen: () => (document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen()),
  help: () => openDialog('help'),
  settings: () => openDialog('settings'),
};

const options = {
  size(value) { settings.size = value; },
  theme: setTheme,
  continuous(_, checked) { settings.continuous = checked; },
  colours(value) { settings.colours = parseColours(value); },
  classic(_, checked) { settings.classic = checked; },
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

function element(tag, properties, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

/** A radio button inside its label, followed by `content`. */
const radio = (name, value, ...content) =>
  element('label', {}, element('input', { type: 'radio', name, value }), ...content);

function themePreview({ urls, order = [0, 1, 2, 3] }) {
  const tiles = order.slice(0, 4).map((i) => {
    const [url, row, rows] = i < ORIGINALS
      ? [urls[0], i, ORIGINALS]
      : [urls[1], i - ORIGINALS, MAX_COLOURS - ORIGINALS];
    const tile = element('i');
    tile.style.background = `url("${url}") 0 ${row * 100 / (rows - 1)}% / 1600% ${rows * 100}%`;
    return tile;
  });
  return element('span', { className: 'preview' }, ...tiles);
}

function setUpActions() {
  document.addEventListener('click', (event) => {
    const button = /** @type {Element} */ (event.target).closest('[data-action]');
    if (!button) return;
    canvas.focus();
    actions[button.dataset.action]();
  });
  document.querySelector('[data-action="fullscreen"]').hidden = !document.fullscreenEnabled;
}

function setUpSettings() {
  for (const group of document.querySelectorAll('[data-sizes]'))
    group.append(...Object.entries(SIZES).map(([value, { label, width, height }]) =>
      radio(group.dataset.sizes, value, element('span', {}, label),
        ...(group.dataset.sizes === 'size' ? [element('small', {}, `${width} × ${height}`)] : []))));
  $('themes').append(...Object.entries(THEMES).map(([value, theme]) =>
    radio('theme', value, themePreview(theme), element('span', {}, theme.label))));

  for (const select of document.querySelectorAll('[data-colours]')) {
    select.add(new Option('Standard', ''));
    for (let n = MIN_COLOURS; n <= MAX_COLOURS; n++) select.add(new Option(String(n)));
  }

  for (const input of $('settings').querySelectorAll('input, select')) {
    if (input.type === 'radio') input.checked = settings[input.name] === input.value;
    else if (input.type === 'checkbox') input.checked = settings[input.name];
    else input.value = settings[input.name] ?? '';
    input.addEventListener('change', () => {
      options[input.name](input.value, input.checked);
      storage.save('settings', settings);
    });
  }

  const rules = () => [settings.size, settings.continuous, coloursFor(settings.size, settings.colours)].join();
  let current = rules();
  $('settings').addEventListener('close', () => {
    if (rules() !== current) controller.newGame();
    current = rules();
    canvas.focus();
  });
}

function setUpDialogs() {
  $('scores-filter').addEventListener('change', () =>
    fillScores({
      size: document.querySelector('[name="scores-size"]:checked').value,
      continuous: $('scores-continuous').checked,
      colours: parseColours($('scores-colours').value),
    }));
  $('scores').addEventListener('close', () => {
    if (controller.game.over) controller.newGame();
    canvas.focus();
  });
}

setUpPointer();
setUpKeyboard();
setUpActions();
setUpSettings();
setUpDialogs();
setTheme(settings.theme);

controller.start();
canvas.focus();
keepUpdated();
