// The campaign's one small memory: which shore you reached, kept in local storage. The
// game never needs it to run; it only lets "continue" mean something on the title.
import { SAVE_KEY } from './config.js';

export function loadProgress() {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.shore !== 'number') return null;
    return data;
  } catch {
    return null;
  }
}

export function clearProgress() {
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // Nothing to clear, nothing to do.
  }
}

export function saveProgress(shore) {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ shore, at: Date.now() }));
  } catch {
    // Private mode or a full disk: the game plays the same, it just forgets.
  }
}
