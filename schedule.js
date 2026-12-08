const DAY = 86_400_000;
const SHANGHAI_OFFSET = 8 * 3_600_000;
const legacyIntervals = [1, 3, 7, 14, 30];
const recallIntervals = [3, 7, 14, 30, 60];
const dailyMix = { word: 4, sentence: 6 };
const dailyGoal = dailyMix.word + dailyMix.sentence;
const weights = {again:3, hard:2, good:1};

function startOfDay(time) {
  return Math.floor((time + SHANGHAI_OFFSET) / DAY) * DAY - SHANGHAI_OFFSET;
}

function dayLabel(time) {
  return new Date(time + SHANGHAI_OFFSET).toISOString().slice(0, 10);
}

const taskKey = ({id, index}) => id + ':' + index;
const kindOf = lesson => lesson.kind === 'word' ? 'word' : 'sentence';
const itemCount = lesson => lesson.items?.length ?? (kindOf(lesson) === 'word' ? 1 : 3);
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

function ratingOf(event) {
  if (event.mode === 'rating') return event.rating;
  if (!event.complete) return 'again';
  if (event.assisted || !event.usedTarget || event.qualityOK === false) return 'hard';
  return 'good';
}

function isValid(lesson, event) {
  if (!lesson || !Number.isInteger(event.index) || event.index < 0 || event.index >= itemCount(lesson)
    || typeof event.eventId !== 'string' || !event.eventId || !Number.isFinite(Date.parse(event.at))) return false;
  if (event.mode === 'rating') return ['again', 'hard', 'good'].includes(event.rating);
  return (event.mode === 'attempt' || event.mode == null)
    && [event.assisted, event.complete, event.usedTarget].every(value => typeof value === 'boolean')
    && (event.qualityOK == null || typeof event.qualityOK === 'boolean');
}

function applyMemory(memory, event, time, rating) {
  const key = taskKey(event);
  const prior = memory[key];
  let streak = 0;
  let lastGoodDay = null;
  let focus = Boolean(prior?.focus);
  let intervalDays;
  let due;
  if (rating === 'again') {
    focus = true;
    intervalDays = 10 / 1440;
    due = time + 600_000;
  } else {
    if (rating === 'good') {
      lastGoodDay = dayLabel(time);
      streak = (prior?.streak ?? 0) + Number(prior?.lastGoodDay !== lastGoodDay);
      intervalDays = recallIntervals[Math.min(streak, recallIntervals.length) - 1];
      focus = Boolean(prior?.focus) && streak < 2;
    } else {
      // A previously well-established item can keep a short 2–3 day interval.
      intervalDays = Math.max(1, Math.min(3, Math.ceil((prior?.intervalDays ?? 0) / 4)));
    }
    due = startOfDay(time) + intervalDays * DAY;
  }
  memory[key] = {
    id:event.id, index:event.index, due:new Date(due).toISOString(), focus, streak, intervalDays,
    attempts:(prior?.attempts ?? 0) + 1, firstAt:prior?.firstAt ?? event.at,
    lastAt:event.at, lastRating:rating, lastGoodDay,
  };
}

function applyCard(cards, lesson, event, time, rating) {
  const card = cards[lesson.id] ?? {level:0, attempts:0};
  card.attempts++;
  card.lastAt = event.at;
  // A second device may revisit a previous scene without rewinding the pair.
  if (event.index >= (card.nextIndex ?? 0)) {
    card.level = rating === 'good' ? Math.min(5, card.level + 1) : 0;
    const lastIndex = itemCount(lesson) - 1;
    card.nextIndex = Math.min(lastIndex, event.index + 1);
    const gap = event.index === 0 && lastIndex > 0 ? 0 : legacyIntervals[Math.max(0, card.level - 1)];
    card.due = new Date(time + gap * DAY).toISOString();
  }
  cards[lesson.id] = card;
}

export function summarize(lessons, events, now = new Date()) {
  const byId = new Map(lessons.map(lesson => [lesson.id, lesson]));
  const history = events.filter(event => event && isValid(byId.get(event.id), event))
    .sort((a,b) => Date.parse(a.at) - Date.parse(b.at) || compare(a.eventId, b.eventId));
  const cards = Object.create(null);
  const memory = Object.create(null);
  const unique = [];
  const seen = new Set();
  const day = startOfDay(+now);
  let today = 0;
  for (const event of history) {
    if (seen.has(event.eventId)) continue;
    seen.add(event.eventId);
    unique.push(event);
    const time = Date.parse(event.at);
    const rating = ratingOf(event);
    applyMemory(memory, event, time, rating);
    applyCard(cards, byId.get(event.id), event, time, rating);
    if (startOfDay(time) === day && time <= +now) today++;
  }
  return {cards, today, memory, history:unique};
}

export function nextItem(lessons, progress, now = Date.now()) {
  const cards = progress.cards;
  const due = lessons.filter(l => cards[l.id] && Date.parse(cards[l.id].due) <= now);
  due.sort((a,b) => Date.parse(cards[a.id].due) - Date.parse(cards[b.id].due));
  const lesson = due[0] ?? lessons.find(l => !cards[l.id]);
  if (lesson) return {lesson, index: cards[lesson.id]?.nextIndex ?? 0};
  if (!lessons.length) return null;
  // When the learner elects to keep practising, offer the nearest review early.
  const earliest = [...lessons].sort((a,b) => Date.parse(cards[a.id].due) - Date.parse(cards[b.id].due))[0];
  return {lesson:earliest, index:cards[earliest.id].nextIndex, early:true};
}

function practiceLevel(history) {
  // Use the latest result per item so repeated retries cannot promote a learner.
  const recent = new Map();
  for (let i = history.length - 1; i >= 0 && recent.size < 24; i--) {
    const event = history[i];
    if (!recent.has(taskKey(event))) recent.set(taskKey(event), event);
  }
  const attempts = [...recent.values()];
  const days = new Set(attempts.map(event => startOfDay(Date.parse(event.at)))).size;
  const successes = attempts.filter(event => ratingOf(event) === 'good').length;
  if (attempts.length >= 24 && days >= 4 && successes / attempts.length >= 0.8) return 3;
  if (attempts.length >= 9 && days >= 2 && successes / attempts.length >= 0.7) return 2;
  return 1;
}

function dailyRank(id, day) {
  let value = 2166136261;
  for (const c of day + '/' + id) value = Math.imul(value ^ c.charCodeAt(0), 16777619);
  return value >>> 0;
}

function lessonOrder(lessons, level, day) {
  const score = lesson => {
    const difficulty = lesson.difficulty ?? 1;
    return difficulty > level ? 3 + difficulty - level : level - difficulty;
  };
  return [...lessons].sort((a,b) => score(a) - score(b)
    || dailyRank(a.id, day) - dailyRank(b.id, day) || compare(a.id, b.id));
}

// Balance words and sentences within each priority group. A queue of due focus
// items is always consumed before lower-priority items regardless of its mix.
function addGroup(plan, counts, candidates) {
  const words = candidates.filter(task => task.kind === 'word');
  const sentences = candidates.filter(task => task.kind === 'sentence');
  let w = 0, s = 0;
  while (plan.length < dailyGoal && (w < words.length || s < sentences.length)) {
    const preferWord = counts.word / dailyMix.word <= counts.sentence / dailyMix.sentence;
    const useWord = w < words.length && (s >= sentences.length || preferWord);
    const task = useWord ? words[w++] : sentences[s++];
    plan.push(task);
    counts[task.kind]++;
  }
}

function task(lesson, index, reason) {
  return {id:lesson.id, index, kind:kindOf(lesson), reason};
}

export function buildDailyPlan(lessons, progress, now = new Date()) {
  const current = +now;
  const start = startOfDay(current);
  const day = dayLabel(current);
  const history = progress.history ?? [];
  // Midnight is a shared cutoff. A session completed today can mark an existing
  // task done, but cannot replace the rest of today's agenda on either device.
  const prior = history.filter(event => Date.parse(event.at) < start);
  const {memory} = summarize(lessons, prior, start);
  const level = practiceLevel(prior);
  const ordered = lessonOrder(lessons, level, day);
  const byId = new Map(ordered.map(lesson => [lesson.id, lesson]));
  const priority = item => weights[item.lastRating] + Math.min(7, Math.max(0, (start - Date.parse(item.due)) / DAY));
  const known = Object.values(memory).sort((a,b) => priority(b) - priority(a) || Date.parse(a.due) - Date.parse(b.due)
    || compare(taskKey(a), taskKey(b)));
  const due = known.filter(item => Date.parse(item.due) <= start);
  const planned = [];
  const counts = {word:0, sentence:0};
  for (const focus of [true, false]) {
    addGroup(planned, counts, due.filter(entry => entry.focus === focus)
      .map(entry => task(byId.get(entry.id), entry.index, focus ? 'focus' : 'due')));
  }

  const followups = [], newTasks = [], delayedTransfers = [];
  for (const lesson of ordered) {
    const count = itemCount(lesson);
    if (!count) continue;
    const seen = index => memory[taskKey({id:lesson.id, index})];
    if (!seen(0)) newTasks.push(task(lesson, 0, 'new'));
    if (count > 1 && !seen(1)) {
      const queue = seen(0) ? followups : newTasks;
      queue.push(task(lesson, 1, 'pair'));
    }
    if (count > 2 && !seen(2)) {
      const queue = seen(1) ? followups : delayedTransfers;
      queue.push(task(lesson, 2, 'review'));
    }
  }
  // Reserve the 4/6 mix across new words and sentence followups together.
  addGroup(planned, counts, [...followups, ...newTasks]);
  addGroup(planned, counts, [...known.filter(entry => Date.parse(entry.due) > start)
    .map(entry => task(byId.get(entry.id), entry.index, 'review')), ...delayedTransfers]);
  const finished = new Set(history.filter(event => {
    const time = Date.parse(event.at);
    return time >= start && time <= current;
  }).map(taskKey));
  const items = planned.map(entry => ({...entry, done:finished.has(taskKey(entry))}));
  return {day, level, goal:items.length, completed:items.filter(item => item.done).length,
    items, next:items.find(item => !item.done) ?? null};
}
