import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ShieldCheck, Sparkles, Plus, Minus, X, Ban, Save, Trash2, Printer, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import moeLogo from "@/assets/moe-official-logo.png";

export const Route = createFileRoute("/_authenticated/discipline_/supervision")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "الإشراف على الفسحة | منصة السلطان الذكية" },
      { name: "description", content: "جدول أسبوعي لمشرفي الفسحة بتوليد تلقائي عادل أو اختيار يدوي." },
      { property: "og:title", content: "الإشراف على الفسحة | منصة السلطان الذكية" },
      { property: "og:description", content: "جدول مشرفي الفسحة الأسبوعي." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SupervisionPage,
});

type Person = { id: string; full_name: string; staff: boolean; role: string };
type Slot = { person_id: string; person_name: string; is_staff: boolean; location: string };
const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس"];
const ar = (n: number) => n.toLocaleString("ar-SA");
const coll = new Intl.Collator("ar-SA");

function SupervisionPage() {
  const { isAdmin, user } = Route.useRouteContext();
  const [people, setPeople] = useState<Person[]>([]);
  const [grid, setGrid] = useState<Slot[][]>([[], [], [], [], []]);
  const [counts, setCounts] = useState<number[]>([4, 4, 4, 4, 4]);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [picker, setPicker] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [myIds, setMyIds] = useState<string[]>([]);

  useEffect(() => {
    (async () => {
      const [t, s, r, st, mine] = await Promise.all([
        supabase.from("teachers").select("id,full_name,specialization"),
        isAdmin ? supabase.from("staff").select("id,full_name,position").eq("is_active", true) : Promise.resolve({ data: [] as any[] }),
        supabase.from("recess_supervision").select("day,person_id,person_name,is_staff,location").order("created_at"),
        supabase.from("supervision_settings").select("*").eq("id", 1).maybeSingle(),
        supabase.from("teachers").select("id").eq("user_id", user.id),
      ]);
      setMyIds((mine.data ?? []).map((x: any) => x.id));
      const ps: Person[] = [
        ...(t.data ?? []).map((x: any) => ({ id: x.id, full_name: x.full_name, staff: false, role: "معلم" })),
        ...(s.data ?? []).map((x: any) => ({ id: x.id, full_name: x.full_name, staff: true, role: x.position })),
      ].sort((a, b) => coll.compare(a.full_name, b.full_name));
      setPeople(ps);
      const g: Slot[][] = [[], [], [], [], []];
      for (const x of (r.data ?? []) as any[]) if (x.day >= 0 && x.day < 5) g[x.day]!.push(x);
      setGrid(g);
      if (st.data) {
        setCounts((st.data.day_counts as number[]) ?? [4, 4, 4, 4, 4]);
        setExcluded(new Set((st.data.excluded as string[]) ?? []));
      }
    })();
  }, []);

  const load = useMemo(() => {
    const m = new Map<string, number>();
    grid.flat().forEach((s) => m.set(s.person_id, (m.get(s.person_id) ?? 0) + 1));
    return m;
  }, [grid]);

  const touch = () => { setDirty(true); setMsg(""); };

  function generate() {
    const pool = people.filter((p) => !excluded.has(p.id));
    if (!pool.length) { setMsg("لا يوجد أشخاص متاحون للإشراف"); return; }
    const cnt = new Map<string, number>(pool.map((p) => [p.id, 0]));
    const g: Slot[][] = [[], [], [], [], []];
    for (let d = 0; d < 5; d++) {
      const need = Math.min(counts[d]!, pool.length);
      const order = [...pool].sort((a, b) => (cnt.get(a.id)! - cnt.get(b.id)!) || Math.random() - 0.5);
      for (const p of order.slice(0, need)) {
        g[d]!.push({ person_id: p.id, person_name: p.full_name, is_staff: p.staff, location: "" });
        cnt.set(p.id, cnt.get(p.id)! + 1);
      }
    }
    setGrid(g); touch();
  }

  function add(d: number, p: Person) {
    if (grid[d]!.some((s) => s.person_id === p.id)) return;
    const g = grid.map((x) => [...x]);
    g[d]!.push({ person_id: p.id, person_name: p.full_name, is_staff: p.staff, location: "" });
    setGrid(g); touch();
    if (g[d]!.length >= counts[d]!) setPicker(null);
  }
  const setLoc = (d: number, id: string, v: string) => { setGrid(grid.map((x, i) => (i === d ? x.map((s) => (s.person_id === id ? { ...s, location: v } : s)) : x))); touch(); };
  const remove = (d: number, id: string) => { setGrid(grid.map((x, i) => (i === d ? x.filter((s) => s.person_id !== id) : x))); touch(); };
  const setCount = (d: number, v: number) => { const c = [...counts]; c[d] = Math.max(0, Math.min(20, v)); setCounts(c); touch(); };
  const toggleEx = (id: string) => {
    const n = new Set(excluded); n.has(id) ? n.delete(id) : n.add(id); setExcluded(n);
    if (n.has(id)) setGrid(grid.map((x) => x.filter((s) => s.person_id !== id)));
    touch();
  };

  async function save() {
    setSaving(true);
    const { error: e0 } = await supabase.from("recess_supervision").delete().gte("day", 0);
    const rows = grid.flatMap((x, d) => x.map((s) => ({ day: d, ...s })));
    const [a, b] = await Promise.all([
      rows.length ? supabase.from("recess_supervision").insert(rows) : Promise.resolve({ error: null }),
      supabase.from("supervision_settings").upsert({ id: 1, day_counts: counts, excluded: [...excluded], updated_at: new Date().toISOString() }),
    ]);
    setSaving(false);
    const err = e0 || a.error || b.error;
    setMsg(err ? "تعذّر الحفظ: " + err.message : "تم حفظ جدول الإشراف ✓");
    if (!err) setDirty(false);
  }

  const total = grid.flat().length;
  const need = counts.reduce((a, b) => a + b, 0);
  const filtered = people.filter((p) => p.full_name.includes(q.trim()));

  return (
    <div className="min-h-screen bg-background pb-28" dir="rtl">
      <style>{`.sup-doc{display:none}@media print{@page{size:A4 portrait;margin:10mm 12mm} body *{visibility:hidden} header{display:none!important} .sup-doc,.sup-doc *{visibility:visible} .sup-doc{display:block;position:absolute;inset:0;background:#fff;color:#000} .no-print{display:none!important}}`}</style>
      <datalist id="sup-locs">{["الساحة الرئيسية", "المقصف", "الممرات", "دورات المياه", "البوابة", "الملاعب", "المصلى", "الدور العلوي"].map((l) => <option key={l} value={l} />)}</datalist>
      <div className="sup-doc" dir="rtl" style={{ fontSize: "10.5pt" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "2px solid #000", paddingBottom: 6, marginBottom: 8 }}>
          <div style={{ fontSize: "9pt", lineHeight: 1.6 }}>المملكة العربية السعودية<br />وزارة التعليم</div>
          <img src={moeLogo} alt="" style={{ height: 52 }} />
          <div style={{ fontSize: "9pt", lineHeight: 1.6, textAlign: "left" }}>العام الدراسي ١٤٤٨هـ<br />{new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura").format(new Date())}</div>
        </div>
        <h2 style={{ textAlign: "center", fontSize: "14pt", fontWeight: 700, margin: "4px 0 8px" }}>جدول الإشراف على الفسحة</h2>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr>{["اليوم", "م", "اسم المشرف", "الصفة", "مكان الإشراف", "التوقيع"].map((h) => <th key={h} style={{ border: "1px solid #000", background: "#eee", padding: "4px 6px" }}>{h}</th>)}</tr></thead>
          <tbody>
            {DAYS.map((dn, d) => {
              const rows = grid[d]!.length ? grid[d]! : [null];
              return rows.map((s, i) => (
                <tr key={dn + i} style={{ breakInside: "avoid" }}>
                  {i === 0 && <td rowSpan={rows.length} style={{ border: "1px solid #000", padding: "4px 6px", fontWeight: 700, textAlign: "center", width: "12%" }}>{dn}</td>}
                  <td style={{ border: "1px solid #000", padding: "4px 6px", textAlign: "center", width: "5%" }}>{s ? ar(i + 1) : ""}</td>
                  <td style={{ border: "1px solid #000", padding: "4px 6px" }}>{s?.person_name ?? "—"}</td>
                  <td style={{ border: "1px solid #000", padding: "4px 6px", width: "13%" }}>{s ? (s.is_staff ? people.find((p) => p.id === s.person_id)?.role ?? "إداري" : "معلم") : ""}</td>
                  <td style={{ border: "1px solid #000", padding: "4px 6px", width: "20%" }}>{s?.location ?? ""}</td>
                  <td style={{ border: "1px solid #000", padding: "4px 6px", width: "20%", height: 26 }}></td>
                </tr>
              ));
            })}
          </tbody>
        </table>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24, fontSize: "10pt" }}>
          <div>وكيل الشؤون التعليمية: ....................</div>
          <div>مدير المدرسة: ....................</div>
        </div>
      </div>
      <header className="no-print sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="ds-glyph h-10 w-10"><ShieldCheck className="h-5 w-5" /></div>
          <div className="flex-1">
            <h1 className="font-display text-lg">الإشراف على الفسحة</h1>
            <p className="text-xs text-muted-foreground">جدول أسبوعي · {ar(total)} من {ar(need)} مقعد إشراف</p>
          </div>
          <button onClick={() => window.print()} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card hover:border-gold" aria-label="طباعة"><Printer className="h-4 w-4" /></button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        {isAdmin && (
          <div className="no-print flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-4">
            <button onClick={generate} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow transition hover:-translate-y-0.5">
              <Sparkles className="h-4 w-4" /> توليد تلقائي بعدالة
            </button>
            <button onClick={() => { setGrid([[], [], [], [], []]); touch(); }} className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm hover:border-destructive hover:text-destructive">
              <Trash2 className="h-4 w-4" /> تفريغ الجدول
            </button>
            <span className="text-xs text-muted-foreground">يختار الأقل إشرافًا من المعلمين والهيئة الإدارية، ويستثني المُلغى إشرافهم ({ar(excluded.size)}).</span>
          </div>
        )}

        <div className="sup-print">
          <h2 className="mb-3 hidden text-center font-display text-lg print:block">جدول الإشراف على الفسحة</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {DAYS.map((dn, d) => {
              const full = grid[d]!.length >= counts[d]!;
              return (
                <section key={d} className="ds-rise flex flex-col rounded-2xl border border-border bg-card p-4 transition hover:border-gold/60 hover:shadow-lg" style={{ animationDelay: `${d * 70}ms` }}>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-display text-base">{dn}</h3>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] ${full ? "bg-primary/10 text-primary" : "bg-gold/15 text-gold"}`}>{ar(grid[d]!.length)}/{ar(counts[d]!)}</span>
                  </div>
                  {isAdmin && (
                    <div className="no-print mb-3 flex items-center justify-between rounded-lg bg-muted/50 px-2 py-1 text-xs">
                      <span className="text-muted-foreground">عدد المشرفين</span>
                      <div className="flex items-center gap-1">
                        <button onClick={() => setCount(d, counts[d]! - 1)} className="grid h-6 w-6 place-items-center rounded-md border border-border bg-card" aria-label="إنقاص"><Minus className="h-3 w-3" /></button>
                        <span className="w-5 text-center font-medium">{ar(counts[d]!)}</span>
                        <button onClick={() => setCount(d, counts[d]! + 1)} className="grid h-6 w-6 place-items-center rounded-md border border-border bg-card" aria-label="زيادة"><Plus className="h-3 w-3" /></button>
                      </div>
                    </div>
                  )}
                  <ul className="flex-1 space-y-2">
                    {grid[d]!.map((s, i) => (
                      <li key={s.person_id} className={`group flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-sm transition ${myIds.includes(s.person_id) ? "border-gold bg-gold/10" : "border-border bg-background"}`}>
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] text-primary">{ar(i + 1)}</span>
                        <span className="flex-1 truncate">{s.person_name}</span>
                        {s.is_staff && <span className="rounded-full bg-gold/15 px-1.5 text-[10px] text-gold">إداري</span>}
                        {isAdmin ? (
                          <input list="sup-locs" value={s.location} onChange={(e) => setLoc(d, s.person_id, e.target.value)} placeholder="مكان الإشراف" className="order-last w-full rounded-lg border border-border bg-muted/40 px-2 py-1 text-xs outline-none focus:border-gold" />
                        ) : s.location ? <span className="order-last w-full text-[11px] text-muted-foreground">📍 {s.location}</span> : null}
                        {isAdmin && <button onClick={() => remove(d, s.person_id)} className="no-print text-muted-foreground hover:text-destructive" aria-label="إزالة"><X className="h-4 w-4" /></button>}
                      </li>
                    ))}
                    {Array.from({ length: Math.max(0, counts[d]! - grid[d]!.length) }).map((_, i) => (
                      <li key={"e" + i}>
                        <button disabled={!isAdmin} onClick={() => { setPicker(d); setQ(""); }} className="flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-border px-3 py-2 text-xs text-muted-foreground transition enabled:hover:border-primary enabled:hover:text-primary">
                          {isAdmin ? <><Plus className="h-3 w-3" /> اختيار مشرف</> : "—"}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>

        {isAdmin && (
          <section className="no-print rounded-2xl border border-border bg-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base">المتاحون للإشراف</h3>
              <span className="text-xs text-muted-foreground">اضغط <Ban className="inline h-3 w-3" /> لإلغاء الإشراف عن شخص</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {people.map((p) => {
                const ex = excluded.has(p.id);
                return (
                  <div key={p.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition ${ex ? "border-destructive/30 bg-destructive/5 opacity-70" : "border-border"}`}>
                    <div className="min-w-0 flex-1">
                      <p className={`truncate ${ex ? "line-through" : ""}`}>{p.full_name}</p>
                      <p className="text-[11px] text-muted-foreground">{p.role}{ex ? " · لا يُسند إليه" : ` · ${ar(load.get(p.id) ?? 0)} يوم`}</p>
                    </div>
                    <button onClick={() => toggleEx(p.id)} className={`grid h-8 w-8 place-items-center rounded-lg border transition ${ex ? "border-destructive bg-destructive text-destructive-foreground" : "border-border hover:border-destructive hover:text-destructive"}`} aria-label="إلغاء الإشراف"><Ban className="h-4 w-4" /></button>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {picker !== null && (
        <div className="no-print fixed inset-0 z-40 flex items-end justify-center bg-foreground/40 sm:items-center" onClick={() => setPicker(null)}>
          <div className="max-h-[80vh] w-full max-w-md overflow-hidden rounded-t-2xl bg-card sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-border p-4">
              <h3 className="font-display">مشرف يوم {DAYS[picker]}</h3>
              <button onClick={() => setPicker(null)} aria-label="إغلاق"><X className="h-5 w-5" /></button>
            </div>
            <div className="p-3">
              <div className="flex items-center gap-2 rounded-lg border border-border px-3"><Search className="h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم" className="w-full bg-transparent py-2 text-sm outline-none" /></div>
            </div>
            <div className="max-h-[55vh] overflow-y-auto px-3 pb-3">
              {(["المعلمون", "الهيئة الإدارية"] as const).map((grp, gi) => {
                const list = filtered.filter((p) => p.staff === (gi === 1));
                if (!list.length) return null;
                return (
                  <div key={grp} className="mb-2">
                    <p className="px-1 py-1 text-xs text-muted-foreground">{grp}</p>
                    {list.map((p) => {
                      const taken = grid[picker]!.some((s) => s.person_id === p.id);
                      const ex = excluded.has(p.id);
                      return (
                        <button key={p.id} disabled={taken || ex} onClick={() => add(picker, p)} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-right text-sm transition enabled:hover:bg-muted disabled:opacity-40">
                          <span className="flex-1">{p.full_name}</span>
                          <span className="text-[11px] text-muted-foreground">{ex ? "مُلغى" : taken ? "مضاف" : `${p.role} · ${ar(load.get(p.id) ?? 0)}`}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {isAdmin && (dirty || msg) && (
        <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
            <span className="flex-1 text-sm text-muted-foreground">{msg || "لديك تغييرات غير محفوظة"}</span>
            {dirty && <button onClick={save} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm text-primary-foreground disabled:opacity-60"><Save className="h-4 w-4" />{saving ? "جارٍ الحفظ…" : "حفظ الجدول"}</button>}
          </div>
        </div>
      )}
    </div>
  );
}
