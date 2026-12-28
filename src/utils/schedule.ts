export const slots = [
  { hour: 9, label: '9 AM – 11 AM' },
  { hour: 11, label: '11 AM – 1 PM' },
  { hour: 14, label: '2 PM – 4 PM' },
  { hour: 16, label: '4 PM – 6 PM' },
  { hour: 18, label: '6 PM – 8 PM' },
];

export function slotStart(offset: number, hour: number, now = Date.now()) {
  const day = new Date(now + 330 * 60000);
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + offset, hour, -330));
}

export function appointment(iso: string) {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
}

type Order = { status: string; scheduled_at: string | null; created_at: string };
export function orderStatus(order: Order, now = Date.now()) {
  const scheduled = order.scheduled_at && Date.parse(order.scheduled_at) > now;
  switch (order.status) {
    case 'IN_PROGRESS': return 'Service in progress';
    case 'ARRIVED': return 'Partner has arrived';
    case 'ON_THE_WAY': return 'Partner on the way';
    case 'WORKER_ACCEPTED': return scheduled ? 'Upcoming service' : 'Partner confirmed';
    case 'WORKER_ASSIGNED': return 'Awaiting Partner confirmation';
    case 'MANUAL_ASSIGNMENT_REQUIRED': return 'Our team is finding a Partner';
    case 'PENDING_ASSIGNMENT':
      return order.scheduled_at && Date.parse(order.scheduled_at) > now + 86400000
        ? 'Scheduled · Matching starts 24h before' : 'Finding your Partner';
    default: return order.status.replace(/_/g, ' ');
  }
}

export function orderPriority(order: Order) {
  if (['IN_PROGRESS', 'ARRIVED', 'ON_THE_WAY'].includes(order.status)) return 0;
  return Date.parse(order.scheduled_at || order.created_at);
}
