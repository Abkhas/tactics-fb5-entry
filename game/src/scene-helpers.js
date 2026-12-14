// The few battle queries the renderer needs, re-exported so render.js imports them from
// one small module instead of reaching into the rules engine directly.
export { tile, charTile, unitAt, moveRangeFor, attackScore, aliveUnits } from './battle.js';

export function capacityLeft(state, team) {
  return state.units.filter((u) => u.alive && u.team === team).length;
}
