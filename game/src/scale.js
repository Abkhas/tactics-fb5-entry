// What the game counts, in one place so the footer, the campaign and the dossier cannot
// drift apart: the classes and skills you can field, the champions and coasts you meet,
// the foes, the statuses and the terrain the tide writes on.
import { ABILITIES, FOE_ABILITIES, STATUSES, CREW_ORDER, BOSSES } from './units.js';
import { MAPS, SHORES, TEMPLATES } from './maps.js';

const foeKinds = new Set();
for (const m of MAPS) for (const [kind] of m.foes) foeKinds.add(kind);

export const SCALE = {
  classes: CREW_ORDER.length,
  skills: Object.keys(ABILITIES).length,
  foeSkills: Object.keys(FOE_ABILITIES).length,
  champions: BOSSES.length,
  maps: MAPS.length,
  shores: SHORES.length,
  foes: foeKinds.size,
  statuses: STATUSES.length,
  terrains: new Set(Object.values(TEMPLATES).flat(2).flat().join('')).size,
};
