// Period compensation: a teacher who leaves on permission owes each covered period
// back to the same colleague who covered it, within a fixed grace window.
export const COMPENSATION_DAYS = 7;

export type CompPeriod = { period: number; grade?: string; section: string; subject?: string; substitute: string };
export type CompPermission = { id: string; person_name: string; request_date: string; status: string; permission_type: string; secured_periods: CompPeriod[] };
export type CompRecord = { permission_id: string; period_index: number; repaid_date: string; repaid_period: number | null };
export type Debt = { permissionId: string; index: number; debtor: string; creditor: string; period: CompPeriod; date: string; due: string; repaid: CompRecord | undefined; state: "repaid" | "open" | "late"; daysLeft: number };

export function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
const diff = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000);

/** Only approved permissions with secured periods create a debt. */
export function buildDebts(perms: CompPermission[], records: CompRecord[], today: string): Debt[] {
  const map = new Map(records.map((r) => [`${r.permission_id}:${r.period_index}`, r]));
  const out: Debt[] = [];
  for (const p of perms) {
    if (p.status !== "approved" || p.permission_type !== "with_secured_classes") continue;
    p.secured_periods.forEach((sp, index) => {
      if (!sp.substitute?.trim()) return;
      const due = addDays(p.request_date, COMPENSATION_DAYS);
      const repaid = map.get(`${p.id}:${index}`);
      const daysLeft = diff(due, today);
      out.push({ permissionId: p.id, index, debtor: p.person_name, creditor: sp.substitute.trim(), period: sp, date: p.request_date, due, repaid, daysLeft, state: repaid ? "repaid" : daysLeft < 0 ? "late" : "open" });
    });
  }
  const rank = { late: 0, open: 1, repaid: 2 } as const;
  return out.sort((a, b) => rank[a.state] - rank[b.state] || a.due.localeCompare(b.due));
}
