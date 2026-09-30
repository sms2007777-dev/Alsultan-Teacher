import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CalendarRange, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ar } from "@/lib/schedule-utils";
import { buildWeeks, DEFAULT_CALENDAR, isoDate, parseDate, weekOrdinal, type Holiday, type SchoolCalendar } from "@/lib/school-weeks";

export const Route = createFileRoute("/_authenticated/settings")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "الإعدادات العامة | منصة السلطان الذكية" },
      { name: "description", content: "التقويم المدرسي والأسابيع الدراسية للعام 1448هـ." },
      { property: "og:title", content: "الإعدادات العامة | منصة السلطان الذكية" },
      { property: "og:description", content: "ضبط التقويم المدرسي والأسابيع الدراسية." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

const hijri = (d: Date) => new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long" }).format(d);
const sundayOf = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - x.getDay()); return x; };

function SettingsPage() {
  const [cal, setCal] = useState<SchoolCalendar>(DEFAULT_CALENDAR);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    void supabase.from("school_calendar").select("first_week_start,total_weeks,holidays").eq("id", 1).maybeSingle().then(({ data }) => {
      if (data) setCal({ first_week_start: data.first_week_start, total_weeks: data.total_weeks, holidays: (data.holidays as Holiday[]) ?? [] });
      setLoading(false);
    });
  }, []);

  const weeks = useMemo(() => buildWeeks(cal), [cal]);
  const thisWeek = isoDate(sundayOf(new Date()));

  const setHoliday = (start: string, label: string | null) =>
    setCal((c) => ({ ...c, holidays: label === null ? c.holidays.filter((h) => h.start !== start) : [...c.holidays.filter((h) => h.start !== start), { start, label }] }));

  async function save() {
    setSaving(true); setMsg("");
    const { error } = await supabase.from("school_calendar").upsert({ id: 1, ...cal, updated_at: new Date().toISOString() });
    setSaving(false);
    setMsg(error ? "تعذّر الحفظ" : "تم حفظ التقويم");
  }

  return (
    <div dir="rtl" className="min-h-screen bg-background px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex items-center gap-3">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div>
            <h1 className="font-display text-2xl">الإعدادات العامة</h1>
            <p className="text-sm text-muted-foreground">التقويم المدرسي والأسابيع الدراسية — 1448هـ</p>
          </div>
        </div>

        {loading ? <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div> : (
          <>
            <section className="ds-card mb-6 p-5">
              <h2 className="mb-4 flex items-center gap-2 font-display text-lg"><CalendarRange className="h-5 w-5 text-gold" /> التقويم المدرسي</h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="text-sm">بداية الأسبوع الأول (الأحد)
                  <input type="date" value={cal.first_week_start} onChange={(e) => e.target.value && setCal((c) => ({ ...c, first_week_start: isoDate(sundayOf(parseDate(e.target.value))) }))} className="mt-1 w-full rounded-lg border border-border bg-background p-2" />
                  <span className="mt-1 block text-[11px] text-muted-foreground">{hijri(parseDate(cal.first_week_start))}</span>
                </label>
                <label className="text-sm">عدد الأسابيع الدراسية
                  <input type="number" min={1} max={60} value={cal.total_weeks} onChange={(e) => setCal((c) => ({ ...c, total_weeks: Math.max(1, Math.min(60, Number(e.target.value) || 1)) }))} className="mt-1 w-full rounded-lg border border-border bg-background p-2" />
                </label>
                <div className="flex items-end gap-2">
                  <button onClick={save} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ
                  </button>
                  {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
                </div>
              </div>
            </section>

            <section className="ds-card overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-[12px]">
                  <tr><th className="p-2 text-start">الأسبوع</th><th className="p-2 text-start">من</th><th className="p-2 text-start">إلى</th><th className="p-2 text-start">إجازة</th></tr>
                </thead>
                <tbody>
                  {weeks.map((w) => {
                    const s = parseDate(w.start); const e = new Date(s); e.setDate(e.getDate() + 4);
                    const current = w.start === thisWeek;
                    return (
                      <tr key={w.start} className={`border-t border-border/60 ${current ? "bg-gold/10" : ""} ${w.holiday ? "text-muted-foreground" : ""}`}>
                        <td className="p-2 font-bold">
                          {w.number ? `الأسبوع ${weekOrdinal(w.number)}` : "إجازة"}
                          {current && <span className="ms-2 rounded-full bg-gold px-2 py-0.5 text-[10px] text-primary-foreground">الحالي</span>}
                        </td>
                        <td className="p-2">{hijri(s)} <span className="text-[11px] text-muted-foreground">({ar(s.getDate())}/{ar(s.getMonth() + 1)})</span></td>
                        <td className="p-2">{hijri(e)}</td>
                        <td className="p-2">
                          {w.holiday !== undefined ? (
                            <div className="flex items-center gap-1">
                              <input value={w.holiday} onChange={(ev) => setHoliday(w.start, ev.target.value)} placeholder="اسم الإجازة" className="w-32 rounded border border-border bg-background px-2 py-1 text-xs" />
                              <button onClick={() => setHoliday(w.start, null)} aria-label="إلغاء الإجازة" className="text-destructive"><Trash2 className="h-4 w-4" /></button>
                            </div>
                          ) : (
                            <button onClick={() => setHoliday(w.start, "إجازة")} className="inline-flex items-center gap-1 rounded border border-dashed border-border px-2 py-1 text-xs hover:border-gold hover:text-gold"><Plus className="h-3 w-3" /> إجازة</button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
