import test from 'node:test';
import assert from 'node:assert/strict';
import {summarize,nextItem} from '../schedule.js';

const bank = [{id:'time'}, {id:'trip'}];
const first = {id:'time',index:0,assisted:true,complete:true,usedTarget:true,eventId:'a',at:'2026-01-01T12:00:00Z'};
const pair = {...first,index:1,assisted:false,usedTarget:false,eventId:'b',at:'2026-01-01T12:10:00Z'};
test('daily prompt leads into the same expression in a CET context',()=>{
  const progress = summarize(bank,[first]);
  assert.deepEqual(nextItem(bank,progress,Date.parse(first.at)),{lesson:bank[0],index:1});
});
test('paraphrasing completes the sentence and still brings the expression back for recall',()=>{
  const progress = summarize(bank,[pair,first,first],new Date(pair.at));
  assert.equal(progress.today,2);
  assert.equal(progress.cards.time.attempts,2);
  assert.equal(progress.cards.time.level,0);
  assert.equal(progress.cards.time.due,'2026-01-02T12:10:00.000Z');
  assert.deepEqual(nextItem(bank,progress,Date.parse(pair.at)),{lesson:bank[1],index:0});
  assert.deepEqual(nextItem(bank,progress,Date.parse('2026-01-03')),{lesson:bank[0],index:2});
});
test('late duplicate scene from a second device cannot rewind the review schedule',()=>{
  const late = {...first,eventId:'c',at:'2026-01-01T12:11:00Z'};
  const {cards} = summarize(bank,[late,first,pair]);
  assert.equal(cards.time.nextIndex,2);
  assert.equal(cards.time.due,'2026-01-02T12:10:00.000Z');
});
