import { ServiceTile } from "@/components/record-presentation";
import { printPage } from "@/lib/print";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CheckCheck, ChevronDown, ChevronUp, FileUp, History, Loader2, Pencil, Plus, Printer, Search, StickyNote, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { IconAdmins } from "@/components/sultan-icons";
import { PrintHeader } from "@/components/print-header";
import { pdfToImages } from "@/lib/schedule-utils";
import { extractRoleTasks, type FollowTask } from "@/lib/admin-followup.functions";

export const Route = createFileRoute("/_authenticated/admin-followup")({
  beforeLoad: async ({ context }) => {
    if (context.isAdmin) return { myCodes: null as string[] | null };
    const { data } = await supabase.rpc("my_followup_codes");
    const myCodes = (data as string[] | null) ?? [];
    if (!myCodes.length) throw redirect({ to: "/dashboard" });
    return { myCodes };
  },
  head: () => ({
    meta: [
      { title: "متابعة الإداريين | منصة السلطان المدرسية" },
      { name: "description", content: "رصد مهام الإداريين واستخراجها من ملفات المهام وقياس نسب الإنجاز." },
      { property: "og:title", content: "متابعة الإداريين | منصة السلطان المدرسية" },
      { property: "og:description", content: "استمارات متابعة ذكية لكل دور إداري مع نسب الإنجاز والسجل." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminFollowupPage,
});

const ROLES = [
  "وكيل شؤون الطلاب", "وكيل الشؤون التعليمية", "وكيل الشؤون المدرسية", "الموجه الطلابي", "رائد النشاط", "الموجه الصحي",
  "محضر المختبر", "معلم الموهوبين", "معلم التربية الخاصة", "أمين مصادر التعلم", "المساعد الإداري/السكرتير",
  "منسق الأمن والسلامة", "مشرف النقل المدرسي", "حارس المدرسة", "مسجل المعلومات", "عامل الخدمات",
];
type Status = "done" | "progress" | "not";
const ST: Record<Status, { label: string; dot: string; on: string }> = {
  done: { label: "منجز", dot: "🟢", on: "border-success bg-success/15 text-success" },
  progress: { label: "جاري المتابعة", dot: "🟡", on: "border-gold bg-gold/15 text-gold" },
  not: { label: "غير منجز", dot: "🔴", on: "border-destructive bg-destructive/15 text-destructive" },
};
type RoleRow = { code: string; person_name: string; file_name: string; tasks: FollowTask[] };
type Mark = { id?: string; role_code: string; task_id: string; mark_date: string; status: Status; note: string };

const today = () => new Date().toLocaleDateString("en-CA");
const ad = (s: string | number) => String(s).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d] ?? d);
const fmtDate = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

function stats(tasks: FollowTask[], marks: Mark[]) {
  const m = new Map(marks.map((x) => [x.task_id, x.status]));
  let done = 0, progress = 0, not = 0;
  for (const t of tasks) { const s = m.get(t.id); if (s === "done") done++; else if (s === "progress") progress++; else if (s === "not") not++; }
  const total = tasks.length;
  return { total, done, progress, not, unmarked: total - done - progress - not, pct: total ? Math.round((done * 100 + progress * 50) / total) : 0 };
}
const tone = (p: number) => (p >= 80 ? "text-success" : p >= 50 ? "text-gold" : "text-destructive");

function AdminFollowupPage() {
  const { myCodes } = Route.useRouteContext();
  const readOnly = myCodes !== null;
  const visibleRoles = readOnly ? ROLES.filter((r) => myCodes.includes(r)) : ROLES;
  const [roles, setRoles] = useState<Record<string, RoleRow>>({});
  const [marks, setMarks] = useState<Mark[]>([]);
  const [date, setDate] = useState(today());
  const [open, setOpen] = useState<string | null>(null);
  const [printing, setPrinting] = useState<string | "all" | null>(null);

  const loadRoles = async () => {
    const { data } = await supabase.from("admin_followup_roles").select("code, person_name, file_name, tasks");
    setRoles(Object.fromEntries((data ?? []).map((r) => [r.code, { ...r, tasks: (r.tasks as unknown as FollowTask[]) ?? [] }])));
  };
  const loadMarks = async (d: string) => {
    const { data } = await supabase.from("admin_followup_marks").select("id, role_code, task_id, mark_date, status, note").eq("mark_date", d);
    setMarks((data ?? []) as Mark[]);
  };
  useEffect(() => { void loadRoles(); }, []);
  useEffect(() => { void loadMarks(date); }, [date]);

  const marksOf = (code: string) => marks.filter((m) => m.role_code === code);
  const roleRow = (c: string) => roles[c] ?? { code: c, person_name: "", file_name: "", tasks: [] as FollowTask[] };
  const configured = visibleRoles.filter((r) => roles[r]?.tasks.length);
  const overall = useMemo(() => {
    const all = configured.map((c) => stats(roleRow(c).tasks, marksOf(c)));
    const sum = (k: keyof ReturnType<typeof stats>) => all.reduce((a, s) => a + s[k], 0);
    const total = sum("total");
    return { total, done: sum("done"), progress: sum("progress"), not: sum("not"), unmarked: sum("unmarked"), pct: total ? Math.round((sum("done") * 100 + sum("progress") * 50) / total) : 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roles, marks]);

  if (printing) {
    const list = printing === "all" ? configured : [printing];
    return (
      <div className="print-portrait mx-auto max-w-[210mm] bg-background p-6 text-foreground">
        <div className="no-print mb-4 flex gap-2">
          <button onClick={() => setPrinting(null)} className="rounded-lg border px-4 py-2 text-sm">رجوع</button>
          <button onClick={() => printPage()} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">طباعة / حفظ PDF</button>
        </div>
        <PrintHeader title="تقرير متابعة الإداريين" sub={fmtDate(date)} />
        {printing === "all" && (
          <table className="mt-4 w-full border-collapse text-sm">
            <thead><tr className="bg-muted">{["الدور", "المسؤول", "المهام", "منجز", "جاري", "غير منجز", "لم يُرصد", "النسبة"].map((h) => <th key={h} className="border border-border p-1.5">{h}</th>)}</tr></thead>
            <tbody>{list.map((c) => { const s = stats(roleRow(c).tasks, marksOf(c)); return (
              <tr key={c}><td className="border border-border p-1.5">{c}</td><td className="border border-border p-1.5">{roleRow(c).person_name || "—"}</td>
                {[s.total, s.done, s.progress, s.not, s.unmarked].map((v, i) => <td key={i} className="border border-border p-1.5 text-center">{ad(v)}</td>)}
                <td className="border border-border p-1.5 text-center font-bold">{ad(s.pct)}٪</td></tr>); })}</tbody>
          </table>
        )}
        {list.map((c) => { const ms = new Map(marksOf(c).map((m) => [m.task_id, m])); const s = stats(roleRow(c).tasks, marksOf(c)); return (
          <section key={c} className="mt-6 break-inside-avoid-page">
            <h2 className="mb-2 text-base font-bold">{c}{roleRow(c).person_name ? ` — ${roleRow(c).person_name}` : ""} <span className="text-sm font-normal">(نسبة الإنجاز {ad(s.pct)}٪)</span></h2>
            <table className="w-full border-collapse text-[13px]">
              <thead><tr className="bg-muted"><th className="w-8 border border-border p-1">م</th><th className="border border-border p-1">المهمة</th><th className="w-24 border border-border p-1">الحالة</th><th className="w-40 border border-border p-1">ملاحظة</th></tr></thead>
              <tbody>{roleRow(c).tasks.map((t, i) => { const m = ms.get(t.id); return (
                <tr key={t.id}><td className="border border-border p-1 text-center">{ad(i + 1)}</td><td className="border border-border p-1">{t.text}</td>
                  <td className="border border-border p-1 text-center">{m ? ST[m.status].label : "—"}</td><td className="border border-border p-1">{m?.note}</td></tr>); })}</tbody>
            </table>
          </section>); })}
        <div className="mt-10 flex justify-end text-sm"><div className="text-center">مدير المدرسة<div className="mt-8">التوقيع: ....................</div></div></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8">
          <Link to="/plans" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="العودة إلى الخطط والمتابعة والتقارير"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الخطط والمتابعة والتقارير / <span className="font-medium text-foreground">متابعة الإداريين</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-8">
        <div className="mb-6 flex flex-wrap items-center gap-4">
          <div className="ds-glyph"><IconAdmins className="h-6 w-6" /></div>
          <div className="flex-1"><h1 className="font-display text-2xl sm:text-3xl">متابعة الإداريين</h1><p className="mt-1 text-sm text-muted-foreground">{readOnly ? "متابعة مهامك ومدى إنجازك كما يرصدها المشرف." : "ارفع ملف المهام لكل دور، ثم ارصد بنقرة واحدة."}</p></div>
          <label className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm"><History className="h-4 w-4 text-primary" />
            <input type="date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} className="bg-transparent outline-none" aria-label="تاريخ الرصد" />
          </label>
          <button onClick={() => setPrinting("all")} disabled={!configured.length} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-50"><Printer className="h-4 w-4" />تقرير شامل</button>
        </div>
        {date !== today() && <div className="mb-4 rounded-lg border border-gold/40 bg-gold/10 px-4 py-2 text-sm">تعرض الآن سجل يوم {fmtDate(date)} {readOnly ? "" : "— يمكنك تعديله."} <button className="font-bold text-primary underline" onClick={() => setDate(today())}>العودة لليوم</button></div>}

        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[["نسبة الإنجاز", `${ad(overall.pct)}٪`, tone(overall.pct)], ["منجز", ad(overall.done), "text-success"], ["جاري", ad(overall.progress), "text-gold"], ["غير منجز", ad(overall.not), "text-destructive"], ["لم يُرصد", ad(overall.unmarked), "text-muted-foreground"]].map(([l, v, c]) => (
            <div key={l} className="rounded-xl border border-border bg-card p-3 text-center"><div className={`text-2xl font-bold ${c}`}>{v}</div><div className="text-xs text-muted-foreground">{l}</div></div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {visibleRoles.map((code) => { const r = roles[code]; const s = stats(r?.tasks ?? [], marksOf(code)); return (
            <ServiceTile asChild legacy key={code}><button key={code} onClick={() => setOpen(code)} className="section-nav-card group !min-h-0 !flex-col !items-stretch !gap-2 text-start">
              <div className="flex items-center justify-between gap-2"><h2 className="font-display text-[15px] font-bold leading-6">{code}</h2>{r?.tasks.length ? <span className={`text-lg font-bold ${tone(s.pct)}`}>{ad(s.pct)}٪</span> : null}</div>
              <div className="text-xs text-muted-foreground">{r?.person_name || "لم يُحدد المسؤول"}</div>
              {r?.tasks.length ? (<>
                <div className="flex h-2 overflow-hidden rounded-full bg-muted">
                  <div className="bg-success" style={{ width: `${(s.done / s.total) * 100}%` }} /><div className="bg-gold" style={{ width: `${(s.progress / s.total) * 100}%` }} /><div className="bg-destructive" style={{ width: `${(s.not / s.total) * 100}%` }} />
                </div>
                <div className="flex gap-3 text-[11px]"><span>🟢 {ad(s.done)}</span><span>🟡 {ad(s.progress)}</span><span>🔴 {ad(s.not)}</span><span className="text-muted-foreground">من {ad(s.total)}</span></div>
                {s.not > 0 && <div className="text-[11px] font-bold text-destructive">{ad(s.not)} مهام غير منجزة</div>}
              </>) : <div className="inline-flex items-center gap-1 text-xs text-primary"><FileUp className="h-3.5 w-3.5" />{readOnly ? "لم تُعتمد المهام بعد" : "ارفع ملف المهام"}</div>}
            </button></ServiceTile>); })}
        </div>
      </main>
      {open && <RolePanel readOnly={readOnly} code={open} row={roles[open]} date={date} marks={marksOf(open)} onClose={() => setOpen(null)}
        onPrint={() => { setPrinting(open); setOpen(null); }}
        onRoleSaved={loadRoles} onMarks={(next) => setMarks((all) => [...all.filter((m) => m.role_code !== open), ...next])} />}
    </div>
  );
}

function RolePanel({ readOnly = false, code, row, date, marks, onClose, onPrint, onRoleSaved, onMarks }: {
  readOnly?: boolean; code: string; row: RoleRow | undefined; date: string; marks: Mark[]; onClose: () => void; onPrint: () => void; onRoleSaved: () => Promise<void>; onMarks: (m: Mark[]) => void;
}) {
  const extract = useServerFn(extractRoleTasks);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ person: string; file: string; tasks: FollowTask[] } | null>(row?.tasks.length || readOnly ? null : { person: row?.person_name ?? "", file: row?.file_name ?? "", tasks: row?.tasks ?? [] });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [history, setHistory] = useState<{ d: string; pct: number }[] | null>(null);
  const [people, setPeople] = useState<{ name: string; hint: string }[]>([]);
  useEffect(() => {
    Promise.all([supabase.from("teachers").select("full_name"), supabase.from("staff").select("full_name,position").eq("is_active", true)]).then(([t, s]) => {
      const rows = [
        ...(t.data ?? []).map((x) => ({ name: x.full_name, hint: "معلم" })),
        ...(s.data ?? []).map((x) => ({ name: x.full_name, hint: x.position || "إداري" })),
      ];
      const seen = new Set<string>();
      const uniq = rows.filter((r) => r.name?.trim() && !seen.has(r.name) && seen.add(r.name));
      uniq.sort((a, b) => a.name.localeCompare(b.name, "ar"));
      setPeople(uniq);
    });
  }, []);
  const byTask = new Map(marks.map((m) => [m.task_id, m]));
  const s = stats(row?.tasks ?? [], marks);

  const upload = async (f: File) => {
    if (!/\.pdf$/i.test(f.name)) { toast.error("اختر ملف PDF"); return; }
    setBusy(true);
    try {
      const tasks = await extract({ data: { role: code, images: await pdfToImages(f, 12) } });
      setEdit((e) => ({ person: e?.person ?? row?.person_name ?? "", file: f.name, tasks }));
      toast.success(`استُخرجت ${ad(tasks.length)} مهمة — راجعها ثم احفظ`);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const saveRole = async () => {
    if (!edit) return;
    const tasks = edit.tasks.map((t) => ({ ...t, text: t.text.trim() })).filter((t) => t.text);
    const { error } = await supabase.from("admin_followup_roles").upsert({ code, person_name: edit.person.trim(), file_name: edit.file, tasks: tasks as never, updated_at: new Date().toISOString() });
    if (error) { toast.error("تعذّر الحفظ"); return; }
    toast.success("حُفظت الاستمارة"); setEdit(null); await onRoleSaved();
  };
  const setStatus = async (ids: string[], status: Status) => {
    const rows = ids.map((task_id) => ({ role_code: code, task_id, mark_date: date, status, note: byTask.get(task_id)?.note ?? "", updated_at: new Date().toISOString() }));
    const next = [...marks.filter((m) => !ids.includes(m.task_id)), ...rows];
    onMarks(next);
    const { error } = await supabase.from("admin_followup_marks").upsert(rows, { onConflict: "role_code,task_id,mark_date" });
    if (error) { toast.error("تعذّر حفظ الرصد"); onMarks(marks); }
  };
  const saveNote = async (task_id: string, note: string) => {
    const cur = byTask.get(task_id);
    const row2 = { role_code: code, task_id, mark_date: date, status: cur?.status ?? "progress", note: note.slice(0, 300), updated_at: new Date().toISOString() };
    onMarks([...marks.filter((m) => m.task_id !== task_id), row2 as Mark]);
    await supabase.from("admin_followup_marks").upsert(row2, { onConflict: "role_code,task_id,mark_date" });
    setNoteFor(null);
  };
  const loadHistory = async () => {
    const { data } = await supabase.from("admin_followup_marks").select("mark_date, task_id, status").eq("role_code", code).order("mark_date", { ascending: false }).limit(2000);
    const g = new Map<string, Mark[]>();
    for (const m of (data ?? []) as Mark[]) g.set(m.mark_date, [...(g.get(m.mark_date) ?? []), m]);
    setHistory([...g].map(([d, ms]) => ({ d, pct: stats(row?.tasks ?? [], ms).pct })));
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-foreground/30" onClick={onClose}>
      <div className="flex h-full w-full max-w-2xl flex-col bg-background shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-border p-4">
          <div className="flex-1"><h2 className="font-display text-lg font-bold">{code}</h2><p className="text-xs text-muted-foreground">{row?.person_name || "—"} · {fmtDate(date)}</p></div>
          {row?.tasks.length ? <span className={`text-xl font-bold ${tone(s.pct)}`}>{ad(s.pct)}٪</span> : null}
          <button onClick={onClose} className="rounded-lg p-2 hover:bg-muted" aria-label="إغلاق"><X className="h-5 w-5" /></button>
        </div>
        <input ref={fileRef} type="file" accept="application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />

        <div className="flex-1 overflow-y-auto p-4">
          {edit ? (
            <div className="space-y-3">
              <div className="block text-sm font-medium">المسؤولون (يمكن إضافة أكثر من شخص)
                {(() => {
                  const list = edit.person.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
                  const save = (xs: string[]) => setEdit({ ...edit, person: xs.join("، ") });
                  return (
                    <div className="mt-1 space-y-2">
                      {list.length > 0 && <div className="flex flex-wrap gap-2">{list.map((n) => (
                        <span key={n} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">{n}
                          <button type="button" aria-label={`حذف ${n}`} onClick={() => save(list.filter((x) => x !== n))} className="text-destructive">✕</button></span>
                      ))}</div>}
                      <NamePicker names={people.filter((p) => !list.includes(p.name))} value="" onChange={(v) => { const t = v.trim(); if (t && !list.includes(t)) save([...list, t]); }} />
                    </div>
                  );
                })()}
              </div>
              <button disabled={busy} onClick={() => fileRef.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 p-5 text-sm text-primary disabled:opacity-60">
                {busy ? <><Loader2 className="h-5 w-5 animate-spin" />جارٍ قراءة الملف واستخراج المهام…</> : <><FileUp className="h-5 w-5" />{edit.file ? `استبدال الملف (${edit.file})` : "رفع ملف المهام PDF"}</>}
              </button>
              {edit.tasks.map((t, i) => (
                <div key={t.id} className="flex items-start gap-2">
                  <div className="flex flex-col items-center">
                    <button type="button" disabled={i === 0} onClick={() => { const a = [...edit.tasks]; [a[i - 1], a[i]] = [a[i]!, a[i - 1]!]; setEdit({ ...edit, tasks: a }); }} className="rounded p-0.5 text-primary hover:bg-primary/10 disabled:opacity-30" aria-label="تحريك لأعلى"><ChevronUp className="h-4 w-4" /></button>
                    <span className="w-6 text-center text-xs text-muted-foreground">{ad(i + 1)}</span>
                    <button type="button" disabled={i === edit.tasks.length - 1} onClick={() => { const a = [...edit.tasks]; [a[i + 1], a[i]] = [a[i]!, a[i + 1]!]; setEdit({ ...edit, tasks: a }); }} className="rounded p-0.5 text-primary hover:bg-primary/10 disabled:opacity-30" aria-label="تحريك لأسفل"><ChevronDown className="h-4 w-4" /></button>
                  </div>
                  <textarea rows={2} value={t.text} onChange={(e) => setEdit({ ...edit, tasks: edit.tasks.map((x) => (x.id === t.id ? { ...x, text: e.target.value } : x)) })} className="flex-1 rounded-lg border border-input bg-card px-2 py-1.5 text-sm" />
                  <button onClick={() => setEdit({ ...edit, tasks: edit.tasks.filter((x) => x.id !== t.id) })} className="mt-1 rounded p-1.5 text-destructive hover:bg-destructive/10" aria-label="حذف المهمة"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
              <button onClick={() => setEdit({ ...edit, tasks: [...edit.tasks, { id: crypto.randomUUID(), text: "" }] })} className="inline-flex items-center gap-1 text-sm text-primary"><Plus className="h-4 w-4" />إضافة مهمة يدويًا</button>
              <div className="flex gap-2 pt-2">
                <button onClick={saveRole} disabled={!edit.tasks.length} className="flex-1 rounded-lg bg-primary py-2 text-sm text-primary-foreground disabled:opacity-50">حفظ الاستمارة</button>
                {row?.tasks.length ? <button onClick={() => setEdit(null)} className="rounded-lg border px-4 py-2 text-sm">إلغاء</button> : null}
              </div>
            </div>
          ) : history ? (
            <div className="space-y-2">
              <button onClick={() => setHistory(null)} className="mb-2 text-sm text-primary">← رجوع للرصد</button>
              {history.length ? history.map((h) => (
                <div key={h.d} className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2 text-sm"><span>{fmtDate(h.d)}</span><span className={`font-bold ${tone(h.pct)}`}>{ad(h.pct)}٪</span></div>
              )) : <p className="text-sm text-muted-foreground">لا يوجد رصد سابق.</p>}
              <p className="pt-2 text-xs text-muted-foreground">لفتح يوم سابق وتعديله اختر تاريخه من أعلى الصفحة.</p>
            </div>
          ) : (
            <>
              <div className="mb-3 grid grid-cols-4 gap-2 text-center text-xs">
                {[["🟢 منجز", s.done], ["🟡 جاري", s.progress], ["🔴 غير منجز", s.not], ["لم يُرصد", s.unmarked]].map(([l, v]) => <div key={l as string} className="rounded-lg border border-border bg-card py-2"><div className="text-base font-bold">{ad(v as number)}</div>{l}</div>)}
              </div>
              {!readOnly && <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2 text-xs">
                <button onClick={() => setSelected(selected.size === row!.tasks.length ? new Set() : new Set(row!.tasks.map((t) => t.id)))} className="inline-flex items-center gap-1 rounded-md border px-2 py-1"><CheckCheck className="h-3.5 w-3.5" />{selected.size ? `محدد ${ad(selected.size)}` : "تحديد الكل"}</button>
                <span className="text-muted-foreground">رصد سريع:</span>
                {(Object.keys(ST) as Status[]).map((k) => <button key={k} disabled={!selected.size} onClick={async () => { await setStatus([...selected], k); setSelected(new Set()); toast.success(`رُصدت ${ad(selected.size)} مهام`); }} className={`rounded-md border px-2 py-1 disabled:opacity-40 ${ST[k].on}`}>{ST[k].dot} {ST[k].label}</button>)}
              </div>}
              <ul className="space-y-2">
                {row!.tasks.map((t, i) => { const m = byTask.get(t.id); return (
                  <li key={t.id} className="rounded-xl border border-border bg-card p-3">
                    <div className="flex items-start gap-2">
                      {!readOnly && <input type="checkbox" checked={selected.has(t.id)} onChange={() => { const n = new Set(selected); n.has(t.id) ? n.delete(t.id) : n.add(t.id); setSelected(n); }} className="mt-1 h-4 w-4 accent-primary" aria-label="تحديد المهمة" />}
                      <p className="flex-1 text-sm leading-6"><span className="text-muted-foreground">{ad(i + 1)}. </span>{t.text}</p>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 ps-6">
                      {readOnly ? <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${m ? ST[m.status].on : "border-border text-muted-foreground"}`}>{m ? `${ST[m.status].dot} ${ST[m.status].label}` : "لم يُرصد"}</span> : (Object.keys(ST) as Status[]).map((k) => <button key={k} onClick={() => setStatus([t.id], k)} className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${m?.status === k ? ST[k].on + " font-bold" : "border-border text-muted-foreground hover:bg-muted"}`}>{ST[k].dot} {ST[k].label}</button>)}
                      {!readOnly && <button onClick={() => setNoteFor(noteFor === t.id ? null : t.id)} className={`ms-auto rounded-full p-1.5 ${m?.note ? "text-primary" : "text-muted-foreground"} hover:bg-muted`} aria-label="ملاحظة"><StickyNote className="h-4 w-4" /></button>}
                    </div>
                    {m?.note && noteFor !== t.id && <p className="mt-1.5 ps-6 text-xs text-muted-foreground">📝 {m.note}</p>}
                    {noteFor === t.id && <NoteBox initial={m?.note ?? ""} onSave={(v) => saveNote(t.id, v)} />}
                  </li>); })}
              </ul>
            </>
          )}
        </div>
        {!edit && row?.tasks.length ? (
          <div className="flex flex-wrap gap-2 border-t border-border p-3 text-sm">
            {!readOnly && <button onClick={() => setEdit({ person: row.person_name, file: row.file_name, tasks: row.tasks })} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2"><Pencil className="h-4 w-4" />تعديل المهام / الملف</button>}
            <button onClick={() => (history ? setHistory(null) : loadHistory())} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2"><History className="h-4 w-4" />السجل</button>
            <button onClick={onPrint} className="ms-auto inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-2 text-primary-foreground"><Printer className="h-4 w-4" />طباعة التقرير</button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function NamePicker({ names, value, onChange }: { names: { name: string; hint: string }[]; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [manual, setManual] = useState(false);
  const list = names.filter((n) => n.name.includes(q.trim()));
  if (manual || names.length === 0) {
    return (
      <div>
        <div className="flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onChange(q); setQ(""); } }} maxLength={120} placeholder="اكتب اسم المسؤول" className="w-full rounded-lg border border-input bg-card px-3 py-2" />
          <button type="button" onClick={() => { onChange(q); setQ(""); }} className="shrink-0 rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground">إضافة</button>
        </div>
        {names.length > 0 && <button type="button" onClick={() => { setManual(false); onChange(""); }} className="mt-2 text-xs font-medium text-primary underline">اختيار الاسم من القائمة</button>}
      </div>
    );
  }
  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 py-2 text-right">
        <span className={value ? "font-bold" : "text-muted-foreground"}>{value || "اضغط لاختيار اسم المسؤول من القائمة"}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-2 overflow-hidden rounded-lg border border-border bg-card shadow-sm">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن الاسم" className="w-full bg-transparent text-sm outline-none" />
          </div>
          <ul className="max-h-60 overflow-y-auto">
            {list.map((n) => (
              <li key={n.name}>
                <button type="button" onClick={() => { onChange(n.name); setOpen(false); setQ(""); }} className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-right text-sm transition hover:bg-accent ${n.name === value ? "bg-primary/10 font-bold text-primary" : ""}`}>
                  <span>{n.name}</span><span className="text-xs text-muted-foreground">{n.hint}</span>
                </button>
              </li>
            ))}
            {list.length === 0 && <li className="px-3 py-3 text-center text-xs text-muted-foreground">لا توجد نتائج</li>}
          </ul>
        </div>
      )}
      <button type="button" onClick={() => { setManual(true); onChange(""); }} className="mt-2 text-xs font-medium text-muted-foreground underline">الاسم غير موجود في القائمة</button>
    </div>
  );
}

function NoteBox({ initial, onSave }: { initial: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(initial);
  return (
    <div className="mt-2 flex gap-2 ps-6">
      <input autoFocus value={v} maxLength={300} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onSave(v)} placeholder="ملاحظة مختصرة" className="flex-1 rounded-lg border border-input bg-background px-2 py-1 text-sm" />
      <button onClick={() => onSave(v)} className="rounded-lg bg-primary px-3 text-xs text-primary-foreground">حفظ</button>
    </div>
  );
}
