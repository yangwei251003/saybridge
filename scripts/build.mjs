import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const out = new URL('dist/', root);
await mkdir(out, { recursive: true });
const files = ['index.html', 'ui.js', 'ui.css', 'mark.svg', 'core.js', 'schedule.js', 'lessons.json', 'conversation.js', 'cues.js'];
for (const file of files) await cp(new URL(file, root), new URL(file, out));
try { await cp(new URL('assets/', root), new URL('assets/', out), {recursive: true}); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
await writeFile(new URL('.nojekyll', out), '');
const lessons = JSON.parse(await readFile(new URL('lessons.json', out), 'utf8'));
const ids = new Set();
for (const lesson of lessons) {
  const expected = lesson.kind === 'word' ? 1 : 3;
  if (ids.has(lesson.id) || lesson.items.length !== expected ||
      !lesson.items.every(item => item.zh && item.en && item.points?.length)) {
    throw Error('Invalid lesson: ' + lesson.id);
  }
  ids.add(lesson.id);
}
if (!ids.size) throw Error('Empty lesson bank');
console.log('Built ' + ids.size + ' sets at ' + fileURLToPath(out));
