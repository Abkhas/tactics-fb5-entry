// Render every screenshot in shots.json against a running server, in order, so the first
// entry stays the cover. Usage: node tools/shots.mjs [baseUrl]
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:18420';
const shots = JSON.parse(readFileSync(new URL('../shots.json', import.meta.url), 'utf8'));
for (const shot of shots) {
  const out = `screenshots/${shot.name}`;
  console.log(`--> ${out}`);
  execFileSync(process.execPath, ['tools/snap.mjs', `${base}/${shot.query}`, out, '2500'], { stdio: 'inherit' });
}
