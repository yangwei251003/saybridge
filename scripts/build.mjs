import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const out = new URL('dist/', root);
await mkdir(out, { recursive: true });
const files = ['index.html', 'ui.js', 'ui.css', 'mark.svg', 'core.js', 'schedule.js', 'lessons.json'];
for (const file of files) await cp(new URL(file, root), new URL(file, out));
try { await cp(new URL('assets/', root), new URL('assets/', out), {recursive: true}); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
await writeFile(new URL('.nojekyll', out), '');
const lessons = JSON.parse(await readFile(new URL('lessons.json', out), 'utf8'));
if (!lessons.length || lessons.some(lesson => lesson.items.length !== 3)) throw Error('Invalid lesson bank');
console.log('Built ' + lessons.length + ' lesson groups at ' + fileURLToPath(out));
