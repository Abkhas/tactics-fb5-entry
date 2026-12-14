// The campaign's small memory: which shore you reached and a ledger of the runs that got
// you there, kept in local storage. The game never needs it to run; it only lets
// "continue" and the title's ledger mean something.
import { SAVE_KEY } from './config.js';

export function loadProgress() {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.shore !== 'number') return null;
    if (!Array.isArray(data.ledger)) data.ledger = [];
    if (!Array.isArray(data.roster) || data.roster.length !== 4) data.roster = null;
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

/**
 * Save the shore to continue from, and add one entry to the ledger when a run ends.
 * `entry` is { shore, won, rounds }, or null for a plain checkpoint.
 */
export function saveProgress(shore, entry = null, roster = null) {
  const prev = loadProgress();
  const ledger = prev?.ledger ?? [];
  const crew = roster ?? prev?.roster ?? null;
  if (entry) ledger.push({ ...entry, at: Date.now() });
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ shore, at: Date.now(), ledger: ledger.slice(-8), roster: crew }));
  } catch {
    // Private mode or a full disk: the game plays the same, it just forgets.
  }
}
