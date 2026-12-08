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

async function call(op, {key = getPairKey(), json, audio} = {}) {
  const url = new URL(endpoint);
  url.searchParams.set('op',op);
  const headers = {Authorization:'Bearer ' + key};
  if (json) headers['Content-Type'] = 'application/json';
  if (audio) headers['Content-Type'] = 'audio/wav';
  let response;
  try {
    response = await fetch(url, {
      method: json || audio ? 'POST' : 'GET', headers, body:audio ?? (json ? JSON.stringify(json) : undefined),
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

export async function recordAttempt({id,index,assisted,complete,usedTarget,eventId}) {
  const key = getPairKey();
  const {event} = await call('attempt',{key,json:{id,index,assisted,complete,usedTarget,eventId}});
  if (!event || event.eventId !== eventId) throw new Error('未确认保存结果，请重试。');
  // Read the authoritative stream, including practices from the other device.
  try { return await readProgress(key); }
  catch { return remember(key,[...(cache.get(key) ?? []),event]); }
}

async function pcmWave(blob) {
  if (!blob?.size) throw new Error('录音没有声音，请重新录一句。');
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
  if (!Audio || !Offline) throw new Error('当前浏览器无法处理录音，请用新版 Chrome 或 Edge 打开。');
  const context = new Audio();
  let decoded;
  try { decoded = await context.decodeAudioData(await blob.arrayBuffer()); }
  catch { throw new Error('录音格式无法解码，请重新录音或更换浏览器。'); }
  finally { await context.close().catch(()=>{}); }
  if (decoded.duration < 0.2) throw new Error('录音太短，请说完一句再结束。');
  // A recorder may deliver its last frame slightly after the automatic stop.
  const n = Math.min(35 * 16000, Math.ceil(decoded.duration * 16000));
  const render = new Offline(1,n,16000);
  const source = render.createBufferSource();
  source.buffer = decoded;
  source.connect(render.destination);
  source.start();
  const samples = (await render.startRendering()).getChannelData(0);
  const out = new ArrayBuffer(44 + n * 2);
  const view = new DataView(out);
  const label = (n,s) => [...s].forEach((ch,i)=>view.setUint8(n+i,ch.charCodeAt(0)));
  label(0,'RIFF'); view.setUint32(4,out.byteLength-8,true); label(8,'WAVE'); label(12,'fmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,16000,true); view.setUint32(28,32000,true); view.setUint16(32,2,true);
  view.setUint16(34,16,true); label(36,'data'); view.setUint32(40,n*2,true);
  let peak = 0;
  for(let i=0;i<n;i++) {
    const value = Math.max(-1,Math.min(1,samples[i]));
    peak = Math.max(peak,Math.abs(value));
    view.setInt16(44+i*2,Math.round(value*(value<0?32768:32767)),true);
  }
  if (peak < 0.001) throw new Error('没有检测到声音，请检查麦克风后重试。');
  return new Blob([out], {type:'audio/wav'});
}

export async function transcribe(blob) {
  const {text} = await call('transcribe',{audio:await pcmWave(blob)});
  if (typeof text !== 'string' || !text.trim()) throw new Error('没有听清这句话，请再试一次。');
  return text.trim();
}

export function getFeedback({id,index,text}) { return call('feedback',{json:{id,index,text}}); }
