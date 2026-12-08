import test from 'node:test';
import assert from 'node:assert/strict';
import {appendAttempt} from '../netlify/lib/service.mjs';
import {knownWordFeedback} from '../netlify/lib/gateway.mjs';

function memoryStore(seed = null) {
  let value = seed, version = seed ? 1 : 0;
  return {
    async getWithMetadata() { return value ? { data:structuredClone(value), etag:String(version) } : null; },
    async setJSON(_, data, options) {
      if (options.onlyIfNew ? value !== null : options.onlyIfMatch !== String(version)) return {modified:false};
      value = structuredClone(data); version++; return {modified:true};
    }
  };
}
test('a three-way grade is idempotent, and a changed grade cannot overwrite a prior submission', async () => {
  const store = memoryStore();
  const input = {eventId:'same-id',id:'w',index:0,mode:'rating',rating:'again'};
  const [one,two] = await Promise.all([appendAttempt(store,'profile',input),appendAttempt(store,'profile',input)]);
  assert.deepEqual(one,two);
  assert.equal((await store.getWithMetadata()).data.length,1);
  await assert.rejects(appendAttempt(store,'profile',{...input,rating:'good'}),{status:409});
});
test('an old output attempt without a mode can be replayed by a v1 client after an upgrade', async () => {
  const input = {eventId:'existing',id:'save-time',index:0,complete:true,assisted:false,usedTarget:true};
  const old = {...input,at:'2026-12-01T12:00:00Z'};
  const store = memoryStore([old]);
  assert.deepEqual(await appendAttempt(store,'profile',{...input,mode:'attempt'}),old);
  await assert.rejects(appendAttempt(store,'profile',{...input,mode:'rating',rating:'good'}),{status:409});
});
test('edited vocabulary reference, alternate and open answers remain distinct', () => {
  const word = {kind:'word'}, item={en:'public transit',alternatives:['public transport']};
  assert.equal(knownWordFeedback(word,item,' Public    Transit. ').usedTarget,true);
  assert.equal(knownWordFeedback(word,item,'public transport').qualityOK,true);
  assert.equal(knownWordFeedback(word,item,'public transport').usedTarget,false);
  assert.equal(knownWordFeedback(word,item,'private transport'),null);
  assert.equal(knownWordFeedback({kind:'sentence'},item,item.en),null);
});
