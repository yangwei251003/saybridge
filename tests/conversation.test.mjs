import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pickLines} from '../conversation.js';
import {cues} from '../cues.js';
const bank=JSON.parse(readFileSync(new URL('../lessons.json',import.meta.url)));
test('每一句都能独立接话',()=>{
 for(const l of bank.filter(l=>l.kind==='sentence')){
  assert.equal(cues[l.id].length,l.items.length);
  assert.ok(cues[l.id].every(q=>q.length>4));
 }
});
test('先到期重点，再到期，最后配套补足',()=>{
 const memory={'bring:2':{id:'bring',index:2,due:'2024-06-03',focus:true},'reach:1':{id:'reach',index:1,due:'2024-06-01'},'word-diet:0':{id:'word-diet',index:0,due:'2021-01-01',focus:true}};
 const p=pickLines(bank,{memory},Date.parse('2024-06-04'));
 assert.deepEqual(p.map(x=>x.rank),[0,1,3]);assert.equal(p[0].prompt,cues.bring[2]);assert.equal(p[1].prompt,cues.reach[1]);
 const starter=pickLines(bank,{});
 assert.deepEqual(starter.map(x=>x.id),['save-time','on-foot','on-time']);
});