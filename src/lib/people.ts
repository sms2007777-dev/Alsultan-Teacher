import { normName } from "@/lib/schedule-utils";

/**
 * دمج صاحب الوظيفتين (معلم + إداري) في سطر واحد: يبقى سجل المعلم ويُضاف المسمى الإداري بجانب وظيفته.
 */
export function mergeDual<T extends Record<string, any>>(list: T[], nameKey: keyof T = "full_name", roleKey: keyof T = "role", defaultRole = "معلم"): T[] {
  const sorted = [...list].sort((a, b) => Number(!!a.staff) - Number(!!b.staff));
  const map = new Map<string, T>();
  for (const p of sorted) {
    const k = normName(String(p[nameKey] ?? ""));
    const prev = map.get(k);
    if (!k || !prev) { map.set(k || String(Math.random()), { ...p }); continue; }
    const roles = [String(prev[roleKey] || (prev.staff ? "" : defaultRole)), String(p[roleKey] || "")].filter(Boolean);
    map.set(k, { ...prev, [roleKey]: [...new Set(roles)].join(" · "), dual: true });
  }
  const order = new Map(list.map((p, i) => [p, i]));
  return [...map.values()].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
}
