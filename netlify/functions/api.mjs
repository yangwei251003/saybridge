import { createHash } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import lessons from '../../lessons.json' with { type: 'json' };
import { assess, knownWordFeedback } from '../lib/gateway.mjs';
import { RequestError, appendAttempt, reserveModelCall } from '../lib/service.mjs';

const catalog = new Map(lessons.map(lesson => [lesson.id, lesson]));
const operations = new Map([['state', 'GET'], ['attempt', 'POST'], ['rating', 'POST'], ['feedback', 'POST']]);
const uuid = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export const config = { rateLimit: { action: 'rate_limit', windowLimit: 80, windowSize: 60, aggregateBy: ['ip'] } };

function allowOrigin(origin, request) {
  if (!origin || origin === new URL(request.url).origin || origin === 'https://yangwei251003.github.io' || origin === 'https://appassets.androidplatform.net') return true;
  if ((process.env.SAYBRIDGE_ALLOWED_ORIGINS || '').split(',').map(o => o.trim()).includes(origin)) return true;
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch { return false; }
}

function profileFrom(request) {
  const auth = request.headers.get('authorization') || '';
  const match = /^Bearer ([\da-f]{32})$/i.exec(auth);
  if (!match) throw new RequestError(401, '设备关联码无效，请检查后重新关联。');
  return createHash('sha256').update(match[1].toLowerCase()).digest('hex');
}

async function readBytes(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) throw new RequestError(413, '提交的内容过长，请缩短后重试。');
  if (!request.body) throw new RequestError(400, '请先提交本次练习内容。');
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new RequestError(413, '提交的内容过长，请缩短后重试。');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally { reader.releaseLock(); }
}

async function readBody(request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    throw new RequestError(415, '这次提交的格式无法识别。');
  }
  const raw = await readBytes(request, 10_240);
  try {
    const value = JSON.parse(raw.toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  throw new RequestError(400, '这次练习内容不完整，请刷新后重试。');
}

function requireCard(data) {
  const lesson = catalog.get(data.id);
  if (!lesson || !Number.isInteger(data.index) || data.index < 0 || data.index > 2 || !lesson.items[data.index]) {
    throw new RequestError(400, '没有找到这道练习题，请刷新题库。');
  }
  return lesson;
}

async function run(request, operation, profile) {
  const store = getStore({ name: 'saybridge-progress-v1', consistency: 'strong' });
  const progressKey = 'profiles/' + profile;
  if (operation === 'state') {
    return { events: (await store.get(progressKey, { type: 'json' })) || [] };
  }
  const data = await readBody(request);
  const lesson = requireCard(data);
  if (operation === 'feedback') {
    if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 1600) {
      throw new RequestError(400, '请检查输入的英文，字数需在 1600 个字符以内。');
    }
    const known = knownWordFeedback(lesson, lesson.items[data.index], data.text);
    if (known) return known;
    await reserveModelCall(store, profile);
    return assess(lesson, lesson.items[data.index], data.text.trim());
  }
  const { id, index, assisted, complete, usedTarget, eventId, qualityOK, rating } = data;
  if (typeof eventId !== 'string' || !uuid.test(eventId)) {
    throw new RequestError(400, '这次练习缺少有效编号，请重新提交。');
  }
  const identity = {id, index, eventId:eventId.toLowerCase()};
  let attempt;
  if (operation === 'rating') {
    if (!['again','hard','good'].includes(rating)) throw new RequestError(400, '请选择一档熟悉程度。');
    attempt = {...identity, mode:'rating', rating};
  } else {
    if ([assisted, complete, usedTarget].some(value => typeof value !== 'boolean') ||
        (qualityOK !== undefined && typeof qualityOK !== 'boolean')) throw new RequestError(400, '这次学习记录不完整。');
    attempt = {...identity, mode:'attempt', assisted, complete, usedTarget};
    if (qualityOK !== undefined) attempt.qualityOK = qualityOK;
  }
  return {event:await appendAttempt(store, progressKey, attempt)};
}

export default async function handler(request) {
  const origin = request.headers.get('origin');
  const headers = { 'Cache-Control': 'no-store', 'Vary': 'Origin', 'X-Content-Type-Options': 'nosniff' };
  try {
    if (!allowOrigin(origin, request)) throw new RequestError(403, '请从训练工具的正式网址登录。');
    if (origin) headers['Access-Control-Allow-Origin'] = origin;
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600' } });
    }
    const op = new URL(request.url).searchParams.get('op');
    if (op === 'transcribe') throw new RequestError(410, '请刷新至新版，直接用输入法听写或键入英文。');
    if (!operations.has(op)) throw new RequestError(404, '未找到该练习操作。');
    if (operations.get(op) !== request.method) throw new RequestError(405, '请求方式不正确。');
    const result = await run(request, op, profileFrom(request));
    return Response.json(result, { headers });
  } catch (error) {
    const known = error instanceof RequestError;
    if (!known) console.error('SayBridge storage or runtime error', error?.name);
    return Response.json({ error: known ? error.message : '练习服务暂时不可用，请稍后重试。' },
      { status: known ? error.status : 503, headers });
  }
}
