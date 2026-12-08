import { setTimeout as pause } from 'node:timers/promises';

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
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
      if ((existing.mode ?? 'attempt') !== (attempt.mode ?? 'attempt')) {
        throw new RequestError(409, '该记录编号已用于其他练习模式。');
      }
      for (const field of ['id', 'index', 'complete', 'assisted', 'usedTarget', 'qualityOK', 'rating']) {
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
      throw new RequestError(429, '这一分钟提交的反馈请求较多，请稍后再试。');
    }
    const limit = Number(process.env.SAYBRIDGE_DAILY_AI_LIMIT) || 240;
    if (usage.count >= limit) throw new RequestError(429, '今天的在线练习额度已用完，请明天继续。');
    usage.count += 1;
    usage.recent.push({ time: now, profile });
    return { write: true, data: usage };
  });
}
