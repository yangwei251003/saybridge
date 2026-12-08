import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDailyPlan, summarize } from '../schedule.js';

const words = Array.from({length:18}, (_, i) => ({
  id:'w' + i, kind:'word', difficulty:1 + Math.floor(i / 6), items:[{}],
}));
const sentences = Array.from({length:18}, (_, i) => ({
  id:'s' + i, kind:'sentence', difficulty:1 + Math.floor(i / 6), items:[{}, {}, {}],
}));
const bank = [...words, ...sentences];
const key = item => item.id + ':' + item.index;
const keys = plan => plan.items.map(key);
const day1 = '2026-03-01T08:00:00Z';

function rating(id, index, value, at, eventId = [id, index, at, value].join('/')) {
  return {id, index, mode:'rating', rating:value, at, eventId};
}

function planAt(events, at, lessons = bank) {
  const now = new Date(at);
  return buildDailyPlan(lessons, summarize(lessons, events, now), now);
}

test('individual cards keep separate recall histories and require good recalls on two Shanghai dates', () => {
  const a = rating('s0', 0, 'again', day1);
  const b = rating('s0', 0, 'good', '2026-03-01T08:15:00Z');
  const c = rating('s0', 0, 'good', '2026-03-01T09:00:00Z');
  const d = rating('s0', 0, 'good', '2026-03-01T16:01:00Z');
  const e = rating('s0', 1, 'hard', day1);
  const mem = events => summarize(bank, events).memory;
  assert.equal(mem([a])['s0:0'].due, '2026-03-01T08:10:00.000Z');
  assert.equal(mem([a,e])['s0:1'].due, '2026-03-01T16:00:00.000Z');
  assert.equal(mem([a,b,c,c])['s0:0'].focus, true);
  assert.equal(mem([a,b,c])['s0:0'].streak, 1);
  const result = mem([e,d,c,a,b]);
  assert.equal(result['s0:0'].streak, 2);
  assert.equal(result['s0:0'].focus, false);
  assert.equal(result['s0:0'].intervalDays, 7);
  assert.equal(result['s0:0'].attempts, 4);
  assert.equal(result['s0:1'].focus, false);
  assert.equal(mem([a,{...e,index:0,eventId:'keep',at:'2026-03-02T08:00:00Z'}])['s0:0'].focus, true);
});

test('automatic and explicit grades distinguish semantically incomplete, assisted, and independent recall', () => {
  const base = {id:'w0',index:0,at:day1,eventId:'a',complete:true,usedTarget:true,assisted:false};
  const recall = extras => summarize(bank, [{...base,...extras}]).memory['w0:0'].lastRating;
  assert.equal(recall({}), 'good');
  assert.equal(recall({mode:'attempt',qualityOK:false}), 'hard');
  assert.equal(recall({usedTarget:false}), 'hard');
  assert.equal(recall({assisted:true}), 'hard');
  assert.equal(recall({complete:false}), 'again');
  assert.equal(recall({mode:'rating',rating:'good'}), 'good');
  assert.equal(summarize(bank,[{...base,mode:'rating',rating:'oops'}, {...base,index:1}]).history.length,0);
});

test('good recalls grow through five interval steps; hard recalls shorten the interval without flagging a new focus item', () => {
  const good = Array.from({length:6}, (_, i) => rating('w0', 0, 'good', '2026-03-0'+(i+1)+'T10:00:00Z'));
  for (let i = 0; i < good.length; i++) {
    assert.equal(summarize(bank,good.slice(0,i+1)).memory['w0:0'].intervalDays, [3,7,14,30,60,60][i]);
  }
  const hard = rating('w0',0,'hard','2026-03-08T09:00:00Z');
  const result = summarize(bank,[...good,hard]).memory['w0:0'];
  assert.equal(result.intervalDays,3);
  assert.equal(result.focus,false);
  assert.equal(result.streak,0);
});

test('new daily plan is easy, balanced, unique and puts the everyday sentence before its CET pair', () => {
  const plan = planAt([],day1);
  assert.equal(plan.goal,10);
  assert.equal(plan.completed,0);
  assert.equal(plan.level,1);
  assert.equal(plan.items.filter(t => t.kind==='word').length,4);
  assert.equal(new Set(keys(plan)).size,10);
  for (const [idx,t] of plan.items.entries()) {
    assert.equal(bank.find(x=>x.id===t.id).difficulty,1);
    if (t.index===1) assert.ok(plan.items.slice(0,idx).some(x => x.id===t.id && x.index===0));
    assert.notEqual(t.index,2);
  }
});

test('new paired transfer takes priority among sentences after having learned the first two scenes on another day', () => {
  const first = rating('s0',0,'good','2026-02-28T03:00:00Z');
  const pair = rating('s0',1,'good','2026-02-28T03:15:00Z');
  const today = planAt([pair,first],day1);
  assert.deepEqual(today.items.find(t=>t.kind==='sentence'), {id:'s0',index:2,kind:'sentence',reason:'review',done:false});
});

test('focus due comes before normal due and they both precede new content, even with a one-sided backlog', () => {
  const focus = words.slice(0,8).map(w => rating(w.id,0,'again','2026-02-24T10:00:00Z'));
  const ordinary = rating('s0',0,'good','2026-02-24T10:00:00Z');
  const {items} = planAt([...focus, ordinary],day1);
  assert.deepEqual(items.map(x=>x.reason).slice(0,9), [...Array(8).fill('focus'),'due']);
  assert.equal(items.length,10);
  assert.equal(new Set(items.map(key)).size,10);
});

test('a Shanghai day shares the same agenda across retries, manual extra practice, devices and completion', () => {
  const now = '2026-03-01T16:00:00Z';
  const before = planAt([],now);
  assert.equal(before.day,'2026-03-02');
  assert.equal(planAt([],'2026-03-01T15:59:59Z').day,'2026-03-01');
  const t = before.next;
  const first = rating(t.id,t.index,'again','2026-03-01T16:01:00Z');
  const again = rating(t.id,t.index,'good','2026-03-01T16:17:00Z');
  const extra = rating('w17',0,'again','2026-03-01T17:00:00Z');
  const today = planAt([extra,again,first,first],'2026-03-02T12:00:00Z');
  assert.deepEqual(keys(before), keys(today));
  assert.equal(today.completed,1);
  assert.notEqual(key(today.next),key(t));
  const finish = before.items.map(item => rating(item.id,item.index,'hard','2026-03-02T13:00:00Z'));
  assert.equal(planAt(finish,'2026-03-02T15:59:00Z').next,null);
  assert.equal(planAt(finish,'2026-03-02T16:00:00Z').completed,0);
});

test('practice levels use a cross-day sample of independently recalled unique items', () => {
  const history = bank.slice(0,24).map((l,i)=>rating(l.id,0,'good','2026-02-2'+(4+i%4)+'T05:00:00Z'));
  assert.equal(planAt(history.slice(0,9),day1).level,2);
  assert.equal(planAt(history,day1).level,3);
  assert.equal(planAt(history.map(e=>({...e,id:'w0'})),day1).level,1);
  assert.equal(planAt(history.map(e=>({...e,rating:'hard'})),day1).level,1);
});

test('small or empty catalogs cap the goal and never duplicate an item', () => {
  const small = [words[0],sentences[0]];
  const fresh = planAt([],day1,small);
  assert.equal(fresh.goal,4);
  assert.equal(new Set(keys(fresh)).size,4);
  const yesterday = small.flatMap(l=>l.items.map((_,i)=>rating(l.id,i,'good','2026-02-28T17:00:00Z')));
  const review = planAt(yesterday,'2026-03-01T17:00:00Z',small);
  assert.equal(review.goal,4);
  assert.ok(review.items.every(i=>i.reason==='review'));
  assert.equal(planAt([],day1,[]).goal,0);
});
