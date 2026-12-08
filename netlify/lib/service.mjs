import { setTimeout as pause } from 'node:timers/promises';

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function validateWave(bytes) {
  const invalid = () => { throw new RequestError(400, '请重新录制一段单声道英文回答。'); };
  if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF'
      || bytes.toString('ascii', 8, 12) !== 'WAVE') invalid();
  const end = 8 + bytes.readUInt32LE(4);
  if (end !== bytes.length) invalid();
  let pcm = false;
  let samples;
  for (let i = 12; i + 8 <= end;) {
    const kind = bytes.toString('ascii', i, i + 4);
    const size = bytes.readUInt32LE(i + 4);
    const start = i + 8;
    if (start + size > end) invalid();
    if (kind === 'fmt ') {
      if (size < 16 || bytes.readUInt16LE(start) !== 1
          || bytes.readUInt16LE(start + 2) !== 1 || bytes.readUInt32LE(start + 4) !== 16000
          || bytes.readUInt32LE(start + 8) !== 32000 || bytes.readUInt16LE(start + 12) !== 2
          || bytes.readUInt16LE(start + 14) !== 16) invalid();
      pcm = true;
    }
    if (kind === 'data') {
      if (samples || size % 2 || size > 35 * 32000) invalid();
      samples = bytes.subarray(start, start + size);
    }
    i = start + size + (size % 2);
  }
  if (!pcm || !samples) invalid();
  let audible = 0;
  for (let i = 0; i < samples.length; i += 2) {
    if (Math.abs(samples.readInt16LE(i)) > 28) audible++;
  }
  if (samples.length < 3200 || audible < 128) {
    throw new RequestError(422, '这次没有听清英文，请靠近麦克风再说一次。');
  }
}

// Conditional writes preserve simultaneous attempts from the phone and desktop.
export async function updateBlob(store, key, change) {
  for (let n = 0; n < 7; n++) {
    const current = await store.getWithMetadata(key, { type: 'json' });
    const next = change(current?.data);
    if (!next.write) return next.result;
    const condition = current ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    const { modified } = await store.setJSON(key, next.data, condition);
    if (modified) return next.result;
    await pause(8 * (n + 1) + Math.random() * 22);
  }
  throw new RequestError(503, '进度正在从另一台设备同步，请稍后重试。');
}

export function appendAttempt(store, key, attempt) {
  return updateBlob(store, key, (events = []) => {
    const existing = events.find(event => event.eventId === attempt.eventId);
    if (existing) {
      for (const field of ['id', 'index', 'complete', 'assisted', 'usedTarget']) {
        if (existing[field] !== attempt[field]) {
          throw new RequestError(409, '这次提交的编号已用于另一次练习，请刷新进度。');
        }
      }
      return { result: existing };
    }
    const event = { ...attempt, at: new Date().toISOString() };
    return { write: true, data: [...events, event], result: event };
  });
}

// Every model call uses one slot. The shared counter also covers freshly paired devices.
export async function reserveModelCall(store, profile) {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  await updateBlob(store, 'ai-usage', previous => {
    const usage = previous?.day === day ? previous : { day, count: 0, recent: [] };
    usage.recent = usage.recent.filter(call => now - call.time < 60000);
    if (usage.recent.filter(call => call.profile === profile).length >= 16) {
      throw new RequestError(429, '这一分钟提交了较多录音和反馈，请稍后再试。');
    }
    const limit = Number(process.env.SAYBRIDGE_DAILY_AI_LIMIT) || 240;
    if (usage.count >= limit) throw new RequestError(429, '今天的在线练习额度已用完，请明天继续。');
    usage.count += 1;
    usage.recent.push({ time: now, profile });
    return { write: true, data: usage };
  });
}
