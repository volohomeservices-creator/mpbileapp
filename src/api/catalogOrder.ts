// Older catalog entries have no numeric position field. Electrical images use a
// different sequence from upload order. AC starts its own series after these.
const electricalOrder = new Map([
  "Door Bell Installation",
  "Tubelight Fitting & Installation",
  "Main Switch Installation",
  "Earthing Problem Inspection",
  "Electrical Power Point Installation",
  "5A/16A Socket Installation",
  "Switch Repair & Replacement",
  "Switch Board Repair",
  "Bell Switch Repair & Replacement",
  "Geyser Electrical Connection/ Installation",
  "Fan Capacitor Replacement",
  "Exhaust Fan Installation & Repair",
  "Fan Regulator Replacement",
  "MCB Installation & Replacement(single Pole)",
  "MCB Repair / Tripping Issue Inspection",
  "Electrical Wiring Repair",
  "New Wiring Installation",
  "Short Circuit Problem Diagnosis",
  "Distribution Board (DB)Installation",
  "Distribution Board (DB) Repair",
  "Ceiling Fan Installation",
  "Ceiling Fan Repaire",
  "Plug Top Replacement",
  "Fuse Box Repair / Replacement",
  "Rccb / Elcb Safety Breaker Installation",
  "MCB Installation(single Pole)",
  "MCB Installation(double Pole)",
  "MCB Replacement (Single Pole)",
  "MCB Replacement (Doble Pole)",
  "32 A MCB Installation",
  "MCB Repair Tripping/Issues",
  "Fuse Replacement",
  "Fuse Box Repair",
  "Fuse Box Replacement",
  "New Fuse Box Installation",
  "MCB Wiring Fault Repair",
  "Inverter Installation",
  "Inverter Battery Installation",
  "Inverter Wiring Connection",
  "Inverter Change Over Switch Installation",
  "Inverter Repair & Inspection",
  "Inverter Battery Check-Up",
  "Inverter Backup Problem Inspection",
  "Inverter & Battery General Maintenance",
  "Single Battery Inverter Replacement",
  "Inverter Battery Water Level Checkup",
  "Battery Water Level Check & Top-Up",
  "Double Battery Inverter / Heavy Ups Setup",
  "Inverter Fuse / Battery Terminal & Backup Repair",
  "Inverter Safety MCB Installation",
].map((name, index) => [name.toLowerCase(), index]));

type Service = { id: string; name: string; created_at?: string };

export function catalogOrder<T extends Service>(category: string, items: readonly T[]): T[] {
  const electrical = category.trim().toLowerCase() === 'electrician';
  const rank = (item: T) => electrical
    ? electricalOrder.get(item.name.trim().toLowerCase()) ?? electricalOrder.size
    : 0;
  // Plumbing and AC follow original entry order, including missing/repeated image numbers.
  return [...items].sort((a, b) =>
    rank(a) - rank(b) ||
    (a.created_at ?? '~').localeCompare(b.created_at ?? '~') ||
    a.id.localeCompare(b.id)
  );
}
