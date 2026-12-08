import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const bank = JSON.parse(await readFile(new URL('../lessons.json', import.meta.url), 'utf8'));
const ids = new Set();
const prompts = new Set();
const counts = { sentence: [0, 0, 0], word: [0, 0, 0] };
const knownSources = new Set(['F', 'T', 'C', 'R', 'G']);
let answers = 0;
let meaningUnits = 0;

for (const lesson of bank) {
  assert(!ids.has(lesson.id), `Duplicate ID: ${lesson.id}`);
  ids.add(lesson.id);
  assert.match(lesson.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert([1, 2, 3].includes(lesson.difficulty), lesson.id);
  assert(['word', 'sentence'].includes(lesson.kind), lesson.id);
  assert(lesson.hint?.trim() && lesson.topic?.trim() && lesson.target?.trim(), lesson.id);
  const isWord = lesson.kind === 'word';
  assert.equal(lesson.items.length, isWord ? 1 : 3, lesson.id);
  assert.equal(lesson.id.startsWith('word-'), isWord, lesson.id);
  if (isWord) {
    assert(['attested-concept', 'thematic-extension'].includes(lesson.evidence), lesson.id);
    assert(lesson.sourceRefs.length && lesson.sourceRefs.every(source => knownSources.has(source)), lesson.id);
    assert.equal(lesson.items[0].en, lesson.target, lesson.id);
  }
  counts[lesson.kind][lesson.difficulty - 1] += 1;
  for (const item of lesson.items) {
    assert(item.zh.trim() && !prompts.has(item.zh), item.zh);
    prompts.add(item.zh);
    assert(item.alternatives.length > 0 && !item.alternatives.includes(item.en), lesson.id);
    assert(item.points.length >= (isWord ? 1 : 2), lesson.id);
    assert.equal(item.points.length, item.keywords.length, lesson.id);
    for (const aliases of item.keywords) {
      assert(aliases.length >= 2 && aliases.every(alias => alias.trim()), lesson.id);
    }
    for (const sample of [item.en, ...item.alternatives]) {
      const text = sample.toLowerCase();
      assert(text.trim(), lesson.id);
      for (const aliases of item.keywords) {
        assert(aliases.some(alias => text.includes(alias.toLowerCase())), `${lesson.id} | ${sample} | ${aliases}`);
      }
      answers += 1;
    }
    meaningUnits += item.points.length;
  }
}

assert(counts.sentence.every(count => count > 0) && counts.word.every(count => count > 0));
assert(counts.sentence.reduce((a, b) => a + b) >= 80);
assert(counts.word.reduce((a, b) => a + b) >= 100);
console.log(JSON.stringify({ groupsByLevel: counts, prompts: prompts.size, answers, meaningUnits }, null, 2));
