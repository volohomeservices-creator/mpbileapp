import { alarmExpiry, startJobAlarm, stopJobAlarm } from './jobAlarm';

export interface PartnerJobAlertPayload {
  title: string;
  body: string;
  bookingId?: string;
  expiresAt?: number;
  onAcceptOrView?: () => void;
}

// The background handler may receive the job before React mounts.
// Keep the visible request and the ringing lifetime together.
let current: PartnerJobAlertPayload | null = null;
const listeners = new Set<() => void>();

export function subscribeJobAlert(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getJobAlert = () => current;

function publish(payload: PartnerJobAlertPayload | null) {
  current = payload;
  listeners.forEach(listener => listener());
}

export function showJobAlert(payload: PartnerJobAlertPayload, ring: (end: number) => void, silence: () => void) {
  const end = payload.expiresAt ?? alarmExpiry();
  if (!startJobAlarm(payload.bookingId, end, () => {
    silence();
    publish(null);
  })) return;
  publish({ ...payload, expiresAt: end });
  ring(end);
}
