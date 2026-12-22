// Polling and FCM may report the same offer in either order.
const seen = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | undefined;
let activeId: string | undefined;
let stop: (() => void) | undefined;

export function alarmExpiry(expiresAt?: string, sentAt = Date.now()) {
  const parsed = Date.parse(expiresAt || '');
  return Number.isFinite(parsed) ? parsed : sentAt + 120_000;
}

export function stopJobAlarm(bookingId?: string) {
  if (bookingId && activeId !== bookingId) return;
  if (timer) clearTimeout(timer);
  timer = undefined;
  activeId = undefined;
  const cleanup = stop;
  stop = undefined;
  cleanup?.();
}

export function startJobAlarm(id: string | undefined, expiry: number, cleanup: () => void) {
  const now = Date.now();
  for (const [key, end] of seen) if (end <= now) seen.delete(key);
  if (expiry <= now || (id && seen.has(id))) return false;
  stopJobAlarm();
  if (id) seen.set(id, expiry);
  activeId = id;
  stop = cleanup;
  timer = setTimeout(stopJobAlarm, expiry - now);
  return true;
}
