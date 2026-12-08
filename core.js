import {summarize, nextItem} from './schedule.js';

const locationURL = new URL(import.meta.url);
const bank = await fetch(new URL('./lessons.json', locationURL));
if (!bank.ok) throw new Error('题库加载失败，请刷新页面。');
export const lessons = await bank.json();

const keySlot = 'saybridge.pair.v1';
const production = 'https://saybridge-yangwei.netlify.app';
const localApi = ['localhost','127.0.0.1'].includes(locationURL.hostname) && locationURL.port === '8888';
const siteApi = locationURL.hostname.endsWith('.netlify.app') || localApi;
const endpoint = new URL('/.netlify/functions/api', siteApi ? locationURL.origin : production);
const cache = new Map();
const pattern = /^[0-9a-f]{32}$/;

export function getPairKey() {
  let key = localStorage.getItem(keySlot);
  if (!pattern.test(key ?? '')) {
    key = [...crypto.getRandomValues(new Uint8Array(16))].map(n=>n.toString(16).padStart(2,'0')).join('');
    localStorage.setItem(keySlot,key);
  }
  return key;
}

async function call(op, {key = getPairKey(), json} = {}) {
  const url = new URL(endpoint);
  url.searchParams.set('op',op);
  const headers = {Authorization:'Bearer ' + key};
  if (json) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(url, {
      method: json ? 'POST' : 'GET', headers, body:json ? JSON.stringify(json) : undefined,
      cache:'no-store', credentials:'omit', signal:AbortSignal.timeout(60000)
    });
  } catch (error) {
    throw new Error(error.name === 'TimeoutError' ? '在线服务响应超时，请重试。' : '无法连接训练服务，请检查网络后重试。');
  }
  const data = await response.json().catch(()=>({}));
  if (!response.ok) {
    const message = typeof data.error === 'string' ? data.error : data.error?.message ?? data.message;
    throw new Error(message || (response.status === 429 ? '请求较多，请稍后再试。' : '训练服务暂时不可用，请稍后再试。'));
  }
  return data;
}

function remember(key,events) {
  cache.set(key,events);
  return summarize(lessons,events);
}

async function readProgress(key) {
  const result = await call('state',{key});
  if (!Array.isArray(result.events)) throw new Error('进度格式异常，请重试。');
  return remember(key,result.events);
}

export function loadProgress() { return readProgress(getPairKey()); }
export function chooseLesson(progress) { return nextItem(lessons,progress); }

export async function usePairKey(input) {
  const key = String(input).toLowerCase().replace(/[\s-]/g,'');
  if (!pattern.test(key)) throw new Error('请输入另一台设备显示的完整关联码（32 位字母和数字）。');
  const progress = await readProgress(key);
  localStorage.setItem(keySlot,key);
  return progress;
}

async function saveEvent(op, payload) {
  const {eventId} = payload;
  const key = getPairKey();
  const {event} = await call(op,{key,json:payload});
  if (!event || event.eventId !== eventId) throw new Error('未确认保存结果，请重试。');
  // Read the authoritative stream, including practices from the other device.
  try { return await readProgress(key); }
  catch { return remember(key,[...(cache.get(key) ?? []),event]); }
}

export function recordAttempt({id,index,assisted,complete,usedTarget,eventId,qualityOK}) {
  return saveEvent('attempt',{id,index,assisted,complete,usedTarget,eventId,qualityOK});
}

export function recordRating({id,index,rating,eventId}) {
  return saveEvent('rating',{id,index,rating,eventId});
}

export function getFeedback({id,index,text}) { return call('feedback',{json:{id,index,text}}); }
