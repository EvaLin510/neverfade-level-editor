// Shift every map element down 20px (2026-12-29 user): ground line
// y340 -> y360 (50 above the 410 bottom), ground thickness h70 -> h50.
// Idempotent: a document whose ground is already at y360 is skipped, so
// re-running never shifts twice. Only exact numeric `y` fields move;
// x/width/values/menus/global settings are untouched.
import fs from 'node:fs';
import path from 'node:path';
const root = new URL('..', import.meta.url).pathname;
export function shiftDocument(doc) {
  const grounds = [];
  (function find(o) {
    if (Array.isArray(o)) o.forEach(find);
    else if (o && typeof o === 'object') {
      if (o.id === 'ground' && typeof o.y === 'number') grounds.push(o);
      Object.values(o).forEach(find);
    }
  })(doc);
  if (grounds.length && grounds.every(g => g.y === 360)) return 'already-shifted';
  (function walk(o) {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== 'object') return;
    if (typeof o.y === 'number') o.y += 20;
    if (o.id === 'ground' && o.y === 360 && o.h === 70) o.h = 50;
    Object.values(o).forEach(walk);
  })(doc);
  return 'shifted';
}
const files = ['data/default-world.json', 'published/camp.json',
  ...fs.readdirSync(path.join(root, 'published/stages')).sort().map(f => 'published/stages/' + f)];
for (const file of files) {
  const full = path.join(root, file);
  const doc = JSON.parse(fs.readFileSync(full, 'utf8'));
  const result = shiftDocument(doc);
  if (result === 'shifted') fs.writeFileSync(full, JSON.stringify(doc, null, 2) + '\n');
  console.log(file, result);
}
