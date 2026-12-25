/* User interface, ported from upstream/ui.c and upstream/input.c.
 * Copyright (c) 2004 Callum McKenzie. GPL-2.0-or-later. */
import { Game, SIZES, findGroup, scoreFor } from './game.js';
import { addScore } from './scores.js';
import { load, save } from './storage.js';
import { View } from './view.js';

const THEMES = { stones: 'assets/stones.png', planets: 'assets/planets.png' };

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const view = new View(canvas, $('frame'));

const saved = load('settings', {});
const settings = {
  size: Object.hasOwn(SIZES, saved.size) ? saved.size : 'small',
  theme: Object.hasOwn(THEMES, saved.theme) ? saved.theme : 'stones',
  fast: saved.fast === true,
};

let game;
let selection = [];
let cursor = null;
let hovered = null;

function setMessage(text) {
  $('message').textContent = text;
}

function pointsMessage(count) {
  if (count < 2) return '';
  if (count === 2) return 'No points';
  const points = scoreFor(count);
  return points === 1 ? '1 point' : `${points} points`;
}

function refresh() {
  $('score').textContent = `Score: ${game.score}`;
  for (const button of document.querySelectorAll('[data-action="undo"]')) button.disabled = !game.canUndo;
  for (const button of document.querySelectorAll('[data-action="redo"]')) button.disabled = !game.canRedo;
}

function clearSelection() {
  if (selection.length) view.setSelection([]);
  selection = [];
  setMessage('');
}

/** Select the group at a cell. Returns false if that cell was already selected. */
function select({ x, y }) {
  if (selection.includes(y * game.board.width + x)) return false;
  selection = findGroup(game.board, x, y);
  view.setSelection(selection.length > 1 ? selection : []);
  setMessage(pointsMessage(selection.length));
  return true;
}

/** Select whatever the keyboard cursor or mouse is resting on. */
function reselect() {
  const cell = cursor ?? (hovered && view.cellAt(hovered.x, hovered.y));
  if (cell) select(cell);
}

function moveCursor(cell) {
  cursor = cell;
  view.setCursor(cell);
}

function removeSelection() {
  const removed = selection;
  const move = game.remove(removed);
  if (!move) return;

  selection = [];
  refresh();
  save('game', game.over ? null : game);
  const place = game.over ? recordScore() : 0;
  if (game.cleared) setMessage('1000 point bonus for clearing the board!');

  view.playTurn({
    removed,
    moves: move.moves,
    board: game.board,
    fast: settings.fast,
    done() {
      if (game.over) return showGameOver(place);
      setMessage('');
      reselect();
    },
  });
}

function showGame() {
  selection = [];
  setMessage('');
  moveCursor(null);
  view.setBoard(game.board);
  refresh();
}

function newGame() {
  const { clientWidth, clientHeight } = $('frame');
  game = Game.create(settings.size, clientHeight > clientWidth);
  save('game', game);
  showGame();
}

function stepHistory(step) {
  game[step]();
  selection = [];
  setMessage('');
  view.setBoard(game.board);
  refresh();
  save('game', game);
  reselect();
}

function recordScore() {
  const all = load('scores', {});
  const { scores, place } = addScore(all[game.size] ?? [], game.score, new Date().toISOString());
  save('scores', { ...all, [game.size]: scores });
  return place;
}

function openDialog(id) {
  $(id).showModal();
  // Focusing the close button can scroll a tall dialog to its end.
  $(id).scrollTop = 0;
}

function fillScores(size, highlight = 0) {
  $('scores-size').value = size;
  const scores = load('scores', {})[size] ?? [];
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
  fillScores(game.size);
  openDialog('scores');
}

function showGameOver(place) {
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
  new: newGame,
  scores: showScores,
  undo: () => stepHistory('undo'),
  redo: () => stepHistory('redo'),
  fullscreen: () => (document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen()),
  help: () => openDialog('help'),
  about: () => openDialog('about'),
};

const options = {
  size(value) {
    settings.size = value;
    newGame();
  },
  theme: setTheme,
  fast(_, checked) { settings.fast = checked; },
};

const KEYS = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

function setUpPointer() {
  const point = (event) => {
    hovered = event.pointerType === 'mouse' ? { x: event.clientX, y: event.clientY } : null;
    if (cursor) moveCursor(null);
    return view.cellAt(event.clientX, event.clientY);
  };

  canvas.addEventListener('pointermove', (event) => {
    const cell = point(event);
    if (!view.animating) select(cell);
  });
  // A mouse has already selected by hovering, so it removes on the first press;
  // touch selects on the first tap and removes on the second.
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const cell = point(event);
    if (!view.animating && !select(cell)) removeSelection();
  });
  canvas.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return;
    hovered = null;
    if (!view.animating) clearSelection();
  });
}

function setUpKeyboard() {
  canvas.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key in KEYS) {
      const { width, height } = game.board;
      const [dx, dy] = KEYS[event.key];
      moveCursor(cursor
        ? { x: (cursor.x + dx + width) % width, y: (cursor.y + dy + height) % height }
        : { x: 0, y: 0 });
      if (!view.animating) select(cursor);
    } else if (event.key === ' ' || event.key === 'Enter') {
      if (!view.animating) removeSelection();
    } else {
      return;
    }
    event.preventDefault();
  });

  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || document.querySelector('dialog[open]')) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    stepHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo');
  });
}

function setUpMenus() {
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
      save('settings', settings);
    });
  }

  document.querySelector('[data-action="fullscreen"]').hidden = !document.fullscreenEnabled;
}

function setUpDialogs() {
  $('scores-size').append(...Object.entries(SIZES).map(([value, { label }]) => new Option(label, value)));
  $('scores-size').addEventListener('change', (event) => fillScores(event.target.value));
  $('scores').addEventListener('close', () => {
    if (game.over) newGame();
    canvas.focus();
  });
}

setUpPointer();
setUpKeyboard();
setUpMenus();
setUpDialogs();
setTheme(settings.theme);

game = Game.fromJSON(load('game', null));
if (game) showGame();
else newGame();
canvas.focus();
