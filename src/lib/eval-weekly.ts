/** التذكير والملخص الأسبوعي للتقويم الخارجي: قراءة ما تُرجعه eval_weekly_summary(). */
export type WeeklyPerson = { user_id: string; name: string; uncovered: number; assigned: number };
export type WeeklyReq = { id: string; title: string; due_date?: string | null };
export type WeeklySummary = {
  from: string; to: string;
  done: { files: number; covered: number; submitted: number; approved: number; returned: number };
  no_upload: WeeklyPerson[]; pending: WeeklyReq[]; overdue: WeeklyReq[];
};
export type WeeklyState = { enabled: boolean; last_sent: string | null; next_run: string; next_off: string | null; recipients: number; summary: WeeklySummary };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const list = (v: unknown) => (Array.isArray(v) ? v.map(obj) : []);

export function readWeekly(data: unknown): WeeklyState | null {
  const d = obj(data); const s = obj(d["summary"]); const done = obj(s["done"]);
  if (!str(d["next_run"]) || !str(s["to"])) return null;
  return {
    enabled: d["enabled"] === true, last_sent: str(d["last_sent"]) || null, next_run: str(d["next_run"]), next_off: str(d["next_off"]) || null, recipients: num(d["recipients"]),
    summary: {
      from: str(s["from"]), to: str(s["to"]),
      done: { files: num(done["files"]), covered: num(done["covered"]), submitted: num(done["submitted"]), approved: num(done["approved"]), returned: num(done["returned"]) },
      no_upload: list(s["no_upload"]).map((p) => ({ user_id: str(p["user_id"]), name: str(p["name"]) || "بدون اسم", uncovered: num(p["uncovered"]), assigned: num(p["assigned"]) })),
      pending: list(s["pending"]).map((r) => ({ id: str(r["id"]), title: str(r["title"]) })),
      overdue: list(s["overdue"]).map((r) => ({ id: str(r["id"]), title: str(r["title"]), due_date: str(r["due_date"]) || null })),
    },
  };
}

/** حالة الإرسال القادم: متوقف، أو ضمن إجازة، أو سيُرسل. */
export function weeklyNextState(s: Pick<WeeklyState, "enabled" | "next_off">): "off" | "holiday" | "scheduled" {
  if (!s.enabled) return "off";
  return s.next_off ? "holiday" : "scheduled";
}
