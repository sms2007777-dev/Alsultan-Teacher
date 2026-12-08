import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CalendarDays, CalendarOff, CalendarRange, ChevronDown, Loader2, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ar } from "@/lib/schedule-utils";
import { buildWeeks, DEFAULT_CALENDAR, isoDate, parseDate, semesterOf, weekOrdinal, type Holiday, type SchoolCalendar } from "@/lib/school-weeks";
import { Button } from "@/components/ui/button";
import stampAsset from "@/assets/school-stamp-clear.png.asset.json";
import stampOriginal from "@/assets/school-stamp-original.pdf.asset.json";
import { Stamp, Download, CheckCircle2 } from "lucide-react";
import { PrincipalSignatureSettings } from "@/components/principal-signature-settings";

export const Route = createFileRoute("/_authenticated/settings")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "الإعدادات العامة | منصة السلطان المدرسية" },
      { name: "description", content: "ختم المدرسة المعتمد والتقويم المدرسي والأسابيع الدراسية للعام 1448هـ." },
      { property: "og:title", content: "الإعدادات العامة | منصة السلطان المدرسية" },
      { property: "og:description", content: "ختم المدرسة المعتمد وضبط التقويم المدرسي والأسابيع الدراسية." },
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
    void supabase.from("school_calendar").select("first_week_start,total_weeks,holidays,second_semester_start,week_overrides").eq("id", 1).maybeSingle().then(({ data }) => {
      if (data) setCal({ first_week_start: data.first_week_start, total_weeks: data.total_weeks, holidays: (data.holidays as Holiday[]) ?? [], second_semester_start: data.second_semester_start, week_overrides: (data.week_overrides as SchoolCalendar["week_overrides"]) ?? {} });
      setLoading(false);
    });
  }, []);

  const weeks = useMemo(() => buildWeeks(cal), [cal]);
  const thisWeek = isoDate(sundayOf(new Date()));

  const setHoliday = (start: string, label: string | null) =>
    setCal((c) => ({ ...c, holidays: label === null ? c.holidays.filter((h) => h.start !== start) : [...c.holidays.filter((h) => h.start !== start), { start, label }] }));

  const setOverride = (start: string, patch: { number?: number | null; note?: string }) =>
    setCal((c) => {
      const cur = { ...(c.week_overrides?.[start] ?? {}) };
      if ("number" in patch) { if (patch.number) cur.number = patch.number; else delete cur.number; }
      if ("note" in patch) { if (patch.note) cur.note = patch.note; else delete cur.note; }
      const all = { ...(c.week_overrides ?? {}) };
      if (cur.number || cur.note) all[start] = cur; else delete all[start];
      return { ...c, week_overrides: all };
    });
  const overrideCount = Object.keys(cal.week_overrides ?? {}).length;

  const [dFrom, setDFrom] = useState("");
  const [dTo, setDTo] = useState("");
  const [dLabel, setDLabel] = useState("");
  const dayHolidays = useMemo(() => cal.holidays.filter((h) => h.end).sort((a, b) => a.start.localeCompare(b.start)), [cal.holidays]);
  const dayCount = (h: Holiday) => Math.round((parseDate(h.end ?? h.start).getTime() - parseDate(h.start).getTime()) / 86400000) + 1;
  const fmt = (x: string) => `${hijri(parseDate(x))} (${ar(parseDate(x).getDate())}/${ar(parseDate(x).getMonth() + 1)})`;
  const [editing, setEditing] = useState<Holiday | null>(null);
  const [editOpen, setEditOpen] = useState<string | null>(null);
  const same = (a: Holiday, b: Holiday) => a.start === b.start && a.end === b.end && a.label === b.label;
  const addDayHoliday = () => {
    if (!dFrom) { setMsg("اختر تاريخ بداية الإجازة"); return; }
    const end = dTo && dTo >= dFrom ? dTo : dFrom;
    const nh = { start: dFrom, end, label: dLabel.trim() || "إجازة" };
    setCal((c) => ({ ...c, holidays: [...c.holidays.filter((x) => !(editing && same(x, editing))), nh] }));
    setMsg(editing ? "عُدّلت الإجازة — اضغط «حفظ» لاعتمادها" : "أُضيفت الإجازة — اضغط «حفظ» لاعتمادها");
    setDFrom(""); setDTo(""); setDLabel(""); setEditing(null);
  };
  const startEdit = (h: Holiday) => { setEditing(h); setDFrom(h.start); setDTo(h.end && h.end !== h.start ? h.end : ""); setDLabel(h.label); setMsg(""); };
  const cancelEdit = () => { setEditing(null); setDFrom(""); setDTo(""); setDLabel(""); };
  const removeDayHoliday = (h: Holiday) => {
    if (editing && same(editing, h)) cancelEdit();
    setCal((c) => ({ ...c, holidays: c.holidays.filter((x) => !same(x, h)) }));
  };

  async function save() {
    setSaving(true); setMsg("");
    const { error } = await supabase.from("school_calendar").upsert({ id: 1, ...cal, second_semester_start: cal.second_semester_start || null, updated_at: new Date().toISOString() });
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

        <section className="mb-8 border-y border-border py-6" aria-label="ختم المدرسة المعتمد">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-lg"><Stamp className="h-5 w-5 text-gold" />ختم المدرسة</h2>
            <span className="flex items-center gap-2 text-sm text-status"><CheckCircle2 className="h-4 w-4" />محفوظ ومعتمد</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <div className="flex h-44 w-72 max-w-full items-center justify-center rounded-lg border border-border bg-print-paper p-4"><img src={stampAsset.url} alt="ختم ابتدائية طارق بن زياد بالدمام" className="h-full w-full object-contain" /></div>
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="outline"><a href={stampAsset.url} download="ختم-المدرسة.png" target="_blank" rel="noopener"><Download />الختم الواضح</a></Button>
              <Button asChild variant="outline"><a href={stampOriginal.url} target="_blank" rel="noopener"><Download />الملف الأصلي</a></Button>
            </div>
          </div>
        </section>
        <PrincipalSignatureSettings />
        {loading ? <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div> : (
          <>
            <section className="mb-6 rounded-xl border border-border bg-card shadow-sm p-5">
              <h2 className="mb-4 flex items-center gap-2 font-display text-lg"><CalendarRange className="h-5 w-5 text-gold" /> التقويم المدرسي</h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="text-sm">بداية الأسبوع الأول (الأحد)
                  <input type="date" value={cal.first_week_start} onChange={(e) => e.target.value && setCal((c) => ({ ...c, first_week_start: isoDate(sundayOf(parseDate(e.target.value))) }))} className="mt-1 w-full rounded-lg border border-border bg-background p-2" />
                  <span className="mt-1 block text-[11px] text-muted-foreground">{hijri(parseDate(cal.first_week_start))}</span>
                </label>
                <label className="text-sm">عدد الأسابيع الدراسية
                  <input type="number" min={1} max={60} value={cal.total_weeks} onChange={(e) => setCal((c) => ({ ...c, total_weeks: Math.max(1, Math.min(60, Number(e.target.value) || 1)) }))} className="mt-1 w-full rounded-lg border border-border bg-background p-2" />
                </label>
                <label className="text-sm">بداية الفصل الدراسي الثاني (الأحد)
                  <input type="date" value={cal.second_semester_start ?? ""} onChange={(e) => setCal((c) => ({ ...c, second_semester_start: e.target.value ? isoDate(sundayOf(parseDate(e.target.value))) : null }))} className="mt-1 w-full rounded-lg border border-border bg-background p-2" />
                  <span className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{cal.second_semester_start ? hijri(parseDate(cal.second_semester_start)) : "غير محدد"}</span>
                    {cal.second_semester_start && <button type="button" onClick={() => setCal((c) => ({ ...c, second_semester_start: null }))} className="text-destructive">مسح</button>}
                  </span>
                </label>
                <div className="flex items-end gap-2 sm:col-span-2">
                  <button onClick={save} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ
                  </button>
                  {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
                </div>
              </div>
            </section>

            <section className="mb-6 rounded-xl border border-border bg-card shadow-sm p-5">
              <h2 className="mb-1 flex items-center gap-2 font-display text-lg"><CalendarDays className="h-5 w-5 text-gold" /> إجازات بالأيام</h2>
              <p className="mb-4 text-xs text-muted-foreground">لليوم الوطني أو الإجازات المطوّلة أو أي أيام محددة؛ اختر من تاريخ إلى تاريخ (أو يومًا واحدًا). إن غطّت الإجازة أيام الأسبوع الخمسة كلها صار الأسبوع إجازة ولا يُحتسب في الترقيم.</p>
              <div className="mb-3 flex flex-wrap gap-2">
                {["اليوم الوطني", "يوم التأسيس", "يوم العلم", "إجازة الخريف", "إجازة عيد الفطر", "إجازة عيد الأضحى", "إجازة مطوّلة", "إجازة منتصف الفصل"].map((n) => (
                  <button key={n} type="button" onClick={() => setDLabel(n)} className={`rounded-full border px-3 py-1 text-xs transition-colors ${dLabel === n ? "border-gold bg-gold/15 text-gold" : "border-border hover:border-gold hover:text-gold"}`}>{n}</button>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <label className="text-sm">من تاريخ
                  <input type="date" value={dFrom} onChange={(e) => { setDFrom(e.target.value); if (dTo && e.target.value > dTo) setDTo(""); }} className="mt-1 w-full rounded-lg border border-border bg-background p-2" />
                </label>
                <label className="text-sm">إلى تاريخ (اختياري)
                  <input type="date" value={dTo} min={dFrom || undefined} onChange={(e) => setDTo(e.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background p-2" />
                </label>
                <label className="text-sm">اسم الإجازة
                  <input value={dLabel} onChange={(e) => setDLabel(e.target.value)} placeholder="مثال: اليوم الوطني" className="mt-1 w-full rounded-lg border border-border bg-background p-2" />
                </label>
                <div className="flex items-end gap-2">
                  <button onClick={addDayHoliday} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gold px-4 py-2 text-sm font-bold text-primary-foreground hover:opacity-90">{editing ? <><Save className="h-4 w-4" /> حفظ التعديل</> : <><Plus className="h-4 w-4" /> إضافة الإجازة</>}</button>
                  {editing && <button onClick={cancelEdit} className="rounded-lg border border-border px-3 py-2 text-sm">إلغاء</button>}
                </div>
              </div>
              {dayHolidays.length > 0 && (
                <ul className="mt-4 divide-y divide-border/60 rounded-lg border border-border">
                  {dayHolidays.map((h) => (
                    <li key={`${h.start}-${h.end}-${h.label}`} className={`flex items-center justify-between gap-2 p-3 text-sm ${editing && same(editing, h) ? "bg-gold/10" : ""}`}>
                      <div>
                        <div className="font-bold">{h.label}</div>
                        <div className="text-[11px] text-muted-foreground">{h.end && h.end !== h.start ? `من ${fmt(h.start)} إلى ${fmt(h.end)}` : fmt(h.start)} · {ar(dayCount(h))} {dayCount(h) === 1 ? "يوم" : "أيام"}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <button onClick={() => startEdit(h)} aria-label="تعديل الإجازة" className="text-primary hover:text-gold"><Pencil className="h-4 w-4" /></button>
                        <button onClick={() => removeDayHoliday(h)} aria-label="حذف الإجازة" className="text-destructive"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-[11px] text-muted-foreground">لا تنس الضغط على «حفظ» في أعلى الصفحة بعد الإضافة أو الحذف.</p>
            </section>

            <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
                <div>
                  <h2 className="flex items-center gap-2 font-display text-lg"><CalendarDays className="h-5 w-5 text-gold" /> الأسابيع الدراسية — تعديل يدوي</h2>
                  <p className="mt-1 text-xs text-muted-foreground">اضغط «تعديل يدوي» أمام أي أسبوع لتغيير رقمه أو تحويله إجازة أو كتابة ملاحظة، ثم اضغط «حفظ» في الأعلى.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-border bg-muted/50 px-3 py-1 text-[11px] text-muted-foreground">{ar(weeks.filter((x) => x.number).length)} أسبوعًا دراسيًا · {ar(weeks.filter((x) => x.holiday).length)} إجازة</span>
                  {overrideCount > 0 && <button onClick={() => setCal((c) => ({ ...c, week_overrides: {} }))} className="rounded-lg border border-border px-3 py-1.5 text-xs hover:border-destructive hover:text-destructive">إعادة ضبط التعديلات ({ar(overrideCount)})</button>}
                </div>
              </div>
              <ul className="divide-y divide-border/60">
                {weeks.map((w) => {
                  const s = parseDate(w.start); const e = new Date(s); e.setDate(e.getDate() + 4);
                  const current = w.start === thisWeek;
                  const open = editOpen === w.start;
                  const ov = cal.week_overrides?.[w.start];
                  return (
                    <li key={w.start} className={`transition-colors ${open ? "bg-muted/30" : current ? "bg-gold/[0.07]" : w.holiday ? "bg-muted/20" : ""}`}>
                      <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                        <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border text-base font-bold ${current ? "border-gold bg-gold/15 text-gold" : w.holiday ? "border-border bg-muted/50 text-muted-foreground" : "border-border bg-muted/40"}`}>
                          {w.number ? ar(w.number) : <CalendarOff className="h-5 w-5" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-display text-sm font-bold">{w.number ? `الأسبوع ${weekOrdinal(w.number)}` : w.holiday || "أسبوع إجازة"}</span>
                            {current && <span className="rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold text-primary-foreground">الأسبوع الحالي</span>}
                            {w.manual && <span className="rounded-full border border-gold/50 px-2 py-0.5 text-[10px] text-gold">رقم يدوي</span>}
                            {cal.second_semester_start && (
                              <span className={`rounded-full px-2 py-0.5 text-[10px] ${semesterOf(cal, w.start) === 2 ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>الفصل {semesterOf(cal, w.start) === 2 ? "الثاني" : "الأول"}</span>
                            )}
                            {cal.second_semester_start === w.start && <span className="rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold text-primary-foreground">بداية الفصل الثاني</span>}
                            {w.offDays && !w.fromDays && <span className="rounded-full border border-gold/50 bg-gold/10 px-2 py-0.5 text-[10px] text-gold">{w.offDays.map((o) => o.label).filter((v, i, a) => a.indexOf(v) === i).join("، ")} · {ar(w.offDays.length)} {w.offDays.length === 1 ? "يوم" : "أيام"}</span>}
                            {ov?.note && <span className="max-w-[16rem] truncate rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">{ov.note}</span>}
                          </div>
                          <div className="mt-1 text-[11px] text-muted-foreground">{hijri(s)} إلى {hijri(e)} <span className="opacity-70">({ar(s.getDate())}/{ar(s.getMonth() + 1)} — {ar(e.getDate())}/{ar(e.getMonth() + 1)})</span></div>
                        </div>
                        <button onClick={() => setEditOpen(open ? null : w.start)} aria-expanded={open} className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${open ? "border-gold bg-gold/15 text-gold" : "border-border hover:border-gold hover:text-gold"}`}>
                          <Pencil className="h-3.5 w-3.5" /> تعديل يدوي
                          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
                        </button>
                      </div>
                      {open && (
                        <div className="grid gap-4 border-t border-dashed border-border/70 bg-background/60 px-4 py-4 sm:grid-cols-3 sm:px-5">
                          <label className="text-xs font-bold">رقم الأسبوع
                            {w.number ? (
                              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                <input type="number" min={1} max={99} value={w.number} onChange={(ev) => { const v = Number(ev.target.value); setOverride(w.start, { number: v > 0 ? Math.min(99, v) : null }); }} aria-label="رقم الأسبوع" className="w-20 rounded-lg border border-border bg-background px-2 py-1.5 text-center text-sm" />
                                <span className="text-[11px] font-normal text-muted-foreground">الأسبوع {weekOrdinal(w.number)}</span>
                                {w.manual && <button onClick={() => setOverride(w.start, { number: null })} className="rounded border border-dashed border-border px-2 py-1 text-[10px] hover:border-gold hover:text-gold">تلقائي</button>}
                              </div>
                            ) : (
                              <p className="mt-1.5 text-[11px] font-normal text-muted-foreground">أسبوع إجازة — لا يُرقَّم. أزِل الإجازة من خانة «إجازة» ليرجع الترقيم.</p>
                            )}
                          </label>
                          <label className="text-xs font-bold">إجازة
                            {w.fromDays ? (
                              <p className="mt-1.5 text-[11px] font-normal text-muted-foreground">{w.holiday} (بالأيام) — تُعدَّل من قسم «إجازات بالأيام» أعلى الصفحة.</p>
                            ) : w.holiday !== undefined ? (
                              <div className="mt-1.5 flex items-center gap-2">
                                <input value={w.holiday} onChange={(ev) => setHoliday(w.start, ev.target.value)} placeholder="اسم الإجازة" className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm" />
                                <button onClick={() => setHoliday(w.start, null)} aria-label="إلغاء الإجازة" className="shrink-0 text-destructive"><Trash2 className="h-4 w-4" /></button>
                              </div>
                            ) : (
                              <div className="mt-1.5">
                                <button onClick={() => setHoliday(w.start, "إجازة")} className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-border px-3 py-1.5 text-xs hover:border-gold hover:text-gold"><Plus className="h-3.5 w-3.5" /> تحويل إلى إجازة</button>
                              </div>
                            )}
                          </label>
                          <label className="text-xs font-bold">ملاحظة
                            <input value={ov?.note ?? ""} onChange={(ev) => setOverride(w.start, { note: ev.target.value })} placeholder="مثال: اختبارات الفصل الأول" className="mt-1.5 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm" />
                          </label>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
