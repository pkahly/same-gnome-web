const PREFIX = 'same-gnome.';

export function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

/** Best effort: storage can be full or blocked, and the game still works without it. */
export function save(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch { /* unavailable */ }
}
