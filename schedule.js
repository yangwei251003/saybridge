const DAY = 86400000;
const reviewDays = [1, 3, 7, 14, 30];

export function summarize(lessons, events, now = new Date()) {
  const valid = new Set(lessons.map(x => x.id));
  const cards = Object.create(null);
  const day = now.toLocaleDateString();
  const seen = new Set();
  let today = 0;
  const entries = [...events].sort((a,b) => Date.parse(a.at) - Date.parse(b.at) || a.eventId.localeCompare(b.eventId));
  for (const event of entries) {
    if (seen.has(event.eventId) || !valid.has(event.id)) continue;
    const time = Date.parse(event.at);
    if (!Number.isFinite(time)) continue;
    seen.add(event.eventId);
    const card = cards[event.id] ?? {level:0, attempts:0};
    const previousIndex = card.nextIndex ?? 0;
    card.attempts++;
    card.lastAt = event.at;
    if (new Date(time).toLocaleDateString() === day) today++;
    // A practice in an older scene can never rewind a newer scene on another device.
    if (event.index >= previousIndex) {
      const recalled = event.complete && event.usedTarget && !event.assisted;
      card.level = recalled ? Math.min(5, card.level + 1) : 0;
      card.nextIndex = Math.min(2, event.index + 1);
      const gap = event.index === 0 ? 0 : reviewDays[Math.max(0, card.level - 1)];
      card.due = new Date(time + gap * DAY).toISOString();
    }
    cards[event.id] = card;
  }
  return {cards, today};
}

export function nextItem(lessons, progress, now = Date.now()) {
  const cards = progress.cards;
  const due = lessons.filter(l => cards[l.id] && Date.parse(cards[l.id].due) <= now);
  due.sort((a,b) => Date.parse(cards[a.id].due) - Date.parse(cards[b.id].due));
  const lesson = due[0] ?? lessons.find(l => !cards[l.id]);
  if (lesson) return {lesson, index: cards[lesson.id]?.nextIndex ?? 0};
  // When the learner elects to keep practising, offer the nearest review early.
  const earliest = [...lessons].sort((a,b) => Date.parse(cards[a.id].due) - Date.parse(cards[b.id].due))[0];
  return {lesson:earliest, index:cards[earliest.id].nextIndex, early:true};
}
