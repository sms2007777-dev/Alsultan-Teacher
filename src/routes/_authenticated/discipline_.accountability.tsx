import { mergeDual } from "@/lib/people";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Download, Eye, FileUp, MapPin, Pencil, Plus, Printer, Save, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useAttendanceRefresh } from "@/hooks/use-attendance-refresh";
import { automaticAbsenceRecords, absenceRecordStatus, type LinkedAbsence } from "@/lib/attendance-links";
import { MinutesFields, minutesAttendees, renderMinutes } from "@/components/minutes-form";
import { StatementFields, renderStatement } from "@/components/statement-form";
import { addDays, ar, autoDetect, BUILTIN, compose, hijri, KINDS, LATE_TYPES, pdfToPages, todayIso, toPdf, type Field, type Kind, type Rec } from "@/lib/accountability";

export const Route = createFileRoute("/_authenticated/discipline_/accountability")({
  beforeLoad: ({ context }) => { if (!context.isAdmin) throw redirect({ to: "/discipline" }); },
  head: () => ({
    meta: [
      { title: "المساءلات | منصة السلطان المدرسية" },
      { name: "description", content: "مساءلات الغياب والتأخر والإفادات والمحاضر على نماذج PDF الرسمية." },
      { property: "og:title", content: "المساءلات | منصة السلطان المدرسية" },
      { property: "og:description", content: "تعبئة نماذج المساءلة الرسمية وحفظها وطباعتها." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AccountabilityPage,
});

type Person = { id: string; name: string; nid: string; position: string; specialty: string; staff: boolean };
type Tpl = { kind: Kind; file_name: string; path: string; fields: Field[] };
type Page = { src: string; w: number; h: number };
const inp = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const blank = (kind: Kind): Rec => ({ kind, person_id: null, person_name: "", is_staff: false, national_id: "", position: "", record_date: todayIso(), date_to: todayIso(), days: 1, late_type: "", late_duration: "", values: {} });

function AccountabilityPage() {
  const { user } = Route.useRouteContext();
  const [kind, setKind] = useState<Kind | "log">("absence");
  const [people, setPeople] = useState<Person[]>([]);
  const [tpls, setTpls] = useState<Record<string, Tpl>>({});
  const [recs, setRecs] = useState<(Rec & { id: string; created_at: string })[]>([]);
  const [absences, setAbsences] = useState<LinkedAbsence[]>([]);
  const [form, setForm] = useState<Rec>(blank("absence"));
  const [pagesCache, setPagesCache] = useState<Record<string, Page[]>>({});
  const [design, setDesign] = useState(false);
  const [preview, setPreview] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState(""), [fKind, setFKind] = useState(""), [fFrom, setFFrom] = useState(""), [fTo, setFTo] = useState("");

  const load = async () => {
    const [t, s, tp, r, ta, sa] = await Promise.all([
      supabase.from("teachers").select("id, full_name, national_id, specialization, user_id"),
      supabase.from("staff").select("id, full_name, national_id, position").eq("is_active", true),
      supabase.from("accountability_templates").select("*"),
      supabase.from("accountability_records").select("*").order("record_date", { ascending: false }).limit(1000),
      supabase.from("teacher_absences").select("*").order("absence_date", { ascending: false }).limit(5000),
      supabase.from("staff_absences").select("*").order("absence_date", { ascending: false }).limit(5000),
    ]);
    const ps: Person[] = mergeDual<Person>([
      ...(t.data ?? []).map((x) => ({ id: x.id, name: x.full_name, nid: x.national_id, position: "معلم", specialty: x.specialization ?? "", staff: false })),
      ...(s.data ?? []).map((x) => ({ id: x.id, name: x.full_name, nid: x.national_id, position: "إداري", specialty: x.position ?? "", staff: true })),
    ], "name", "specialty", "").sort((a, b) => a.name.localeCompare(b.name, "ar"));
    setPeople(ps);
    setAbsences([...(ta.data ?? []).map(a => ({ ...a, is_staff: false })), ...(sa.data ?? []).map(a => ({ ...a, is_staff: true }))]);
    const own = t.data?.find(x => x.user_id === user.id);
    if (own) setForm(prev => prev.kind === "statement" && !prev.id && !prev.person_id ? { ...prev, person_id: own.id, person_name: own.full_name, national_id: own.national_id, position: "معلم" } : prev);
    setTpls(Object.fromEntries((tp.data ?? []).map((x) => [x.kind, { ...x, kind: x.kind as Kind, fields: (x.fields as Field[]) ?? [] }])));
    setRecs((r.data ?? []).map((x) => ({ ...x, kind: x.kind as Kind, values: (x.values as Record<string, string>) ?? {} })));
  };
  useEffect(() => { void load(); }, []);
  useAttendanceRefresh(async () => {
    const [ta, sa] = await Promise.all([
      supabase.from("teacher_absences").select("*").order("absence_date", { ascending: false }).limit(5000),
      supabase.from("staff_absences").select("*").order("absence_date", { ascending: false }).limit(5000),
    ]);
    if (ta.error || sa.error) return;
    setAbsences([...(ta.data ?? []).map(a => ({ ...a, is_staff: false })), ...(sa.data ?? []).map(a => ({ ...a, is_staff: true }))]);
  });

  const officialMinutes = form.kind === "minutes" && (!form.id || form.values["minutes_subject"] !== undefined);
  const officialForm = form.kind === "statement" || officialMinutes;
  const tpl = kind !== "log" ? tpls[kind] : undefined;
  const pagesFor = async (t: Tpl) => {
    if (pagesCache[t.path]) return pagesCache[t.path]!;
    const { data, error } = await supabase.storage.from("accountability").download(t.path);
    if (error || !data) throw new Error("تعذّر تحميل النموذج");
    const pages = await pdfToPages(data); setPagesCache((c) => ({ ...c, [t.path]: pages })); return pages;
  };
  const switchKind = (k: Kind | "log") => { setKind(k); setDesign(false); if (k !== "log") { setForm(blank(k)); if (k === "statement") void load(); } };

  const upload = async (file: File) => {
    if (kind === "log") return;
    if (file.type !== "application/pdf") { toast.error("ارفع ملف PDF فقط"); return; }
    setBusy(true);
    try {
      const path = `${kind}/${crypto.randomUUID()}.pdf`;
      const { error } = await supabase.storage.from("accountability").upload(path, file, { contentType: "application/pdf" });
      if (error) throw error;
      const detected = await autoDetect(file, kind).catch(() => [] as Field[]);
      const fields = [...detected, ...(tpls[kind]?.fields ?? []).filter((f) => f.custom)];
      const { error: e2 } = await supabase.from("accountability_templates").upsert({ kind, file_name: file.name, path, fields, updated_at: new Date().toISOString() });
      if (e2) throw e2;
      await load(); if (detected.length) toast.success(`تم رفع النموذج وتحديد ${ar(detected.length)} حقول تلقائيًا — عبّئ البيانات وستظهر في الورقة`);
      else { toast.message("لم أجد عناوين مكتوبة في الملف (قد يكون صورة) — اضغط على مكان كل حقل في الورقة"); setDesign(true); }
    } catch (e) { toast.error(e instanceof Error ? e.message : "تعذّر الرفع"); } finally { setBusy(false); }
  };

  const pick = (id: string) => { const p = people.find((x) => x.id === id); if (p) setForm({ ...form, person_id: p.id, person_name: p.name, national_id: p.nid, position: p.position, is_staff: p.staff, values: { ...form.values, specialty: p.specialty } }); };
  const setDays = (n: number) => setForm({ ...form, days: n, date_to: addDays(form.record_date, n - 1) });

  const save = async () => {
    if (busy) return;
    if (!form.person_name.trim()) { toast.error("اختر الموظف"); return; }
    if (form.kind === "lateness" && !form.late_type) { toast.error("اختر نوع التأخر"); return; }
    if (form.kind === "statement" && !form.values["statement_body"]?.trim()) { toast.error("اكتب مضمون الإفادة"); return; }
    if (form.kind === "minutes" && (!form.id || form.values["minutes_subject"] !== undefined)) {
      if (!form.values["minutes_subject"]?.trim() || !form.values["minutes_place"]?.trim() || !form.values["minutes_facts"]?.trim()) { toast.error("اكتب موضوع المحضر ومكان الانعقاد والوقائع"); return; }
      if (minutesAttendees(form).some(a => !a.name.trim() || !a.role.trim())) { toast.error("أكمل اسم كل حاضر وصفته"); return; }
    }
    setBusy(true);
    const row = { kind: form.kind, person_id: form.person_id, person_name: form.person_name.trim(), is_staff: form.is_staff, national_id: form.national_id, position: form.position, record_date: form.record_date, date_to: form.kind === "absence" ? form.date_to : null, days: form.kind === "absence" ? form.days : null, late_type: form.late_type, late_duration: form.late_duration, values: form.values };
    const { data, error } = form.id ? await supabase.from("accountability_records").update(row).eq("id", form.id).select("id,minutes_no").single() : await supabase.from("accountability_records").insert(row).select("id,minutes_no").single();
    setBusy(false);
    if (error) { toast.error("تعذّر الحفظ: " + error.message); return; }
    toast.success(form.id ? "تم حفظ التعديلات" : "تم حفظ السجل"); if ((form.kind === "statement" || form.kind === "minutes") && data) setForm({ ...form, id: data.id, minutes_no: data.minutes_no }); else setForm(blank(form.kind)); void load();
  };
  const remove = async (id: string) => { if (!confirm("حذف السجل نهائيًا؟")) return; await supabase.from("accountability_records").delete().eq("id", id); void load(); };

  const build = async (r: Rec) => {
    if (r.kind === "minutes" && (!r.id || r.values["minutes_subject"] !== undefined)) {
      if (!r.id || !r.minutes_no) { toast.error("احفظ المحضر أولًا لتخصيص رقمه الرسمي"); return null; }
      setBusy(true);
      try { return await renderMinutes(r); } catch { toast.error("تعذّر تجهيز المحضر"); return null; } finally { setBusy(false); }
    }
    if (r.kind === "statement" && (!r.id || r.values["statement_body"] !== undefined)) {
      if (!r.person_name || !r.values["statement_body"]?.trim()) { toast.error("اختر المعلم واكتب مضمون الإفادة"); return null; }
      setBusy(true);
      try { return await renderStatement(r); } catch { toast.error("تعذّر تجهيز الإفادة"); return null; } finally { setBusy(false); }
    }
    const t = tpls[r.kind]; if (!t?.path) { toast.error("ارفع نموذج PDF لهذا النوع أولًا"); return null; }
    setBusy(true);
    try { const pages = await pagesFor(t); return { pages, images: await compose(pages, t.fields, r) }; }
    catch (e) { toast.error(e instanceof Error ? e.message : "تعذّر تجهيز النموذج"); return null; } finally { setBusy(false); }
  };
  const doPreview = async (r: Rec) => { const b = await build(r); if (b) setPreview(b.images); };
  const downloadStatement = async (r: Rec) => { const b = await build(r); if (b) (await toPdf(b.images, b.pages)).save(`${r.kind === "minutes" ? "محضر " + ar(r.minutes_no ?? "") : "إفادة"} - ${r.person_name}.pdf`); };
  const doPrint = async (r: Rec) => {
    const b = await build(r); if (!b) return;
    const pdf = await toPdf(b.images, b.pages); pdf.autoPrint();
    const url = String(pdf.output("bloburl"));
    const w = window.open(url, "_blank");
    if (!w) { const a = document.createElement("a"); a.href = url; a.download = `${KINDS.find((k) => k.key === r.kind)?.label} - ${r.person_name}.pdf`; a.click(); toast.message("تم تنزيل الملف — افتحه واطبعه"); }
  };

  const automatic = useMemo(() => automaticAbsenceRecords(absences, recs, people), [absences, recs, people]);
  const filtered = useMemo(() => [...recs, ...automatic].filter((r) => (!q || [r.person_name, r.values["minutes_subject"], String(r.minutes_no ?? "")].some(v => v?.includes(q.trim()))) && (!fKind || r.kind === fKind) && (!fFrom || r.record_date >= fFrom) && (!fTo || r.record_date <= fTo)).sort((a, b) => b.record_date.localeCompare(a.record_date)), [recs, automatic, q, fKind, fFrom, fTo]);
  const openRecord = (r: Rec) => {
    setKind(r.kind); setDesign(false);
    if (r.values["automatic_absence"]) {
      const { id: _id, ...draft } = r;
      const { automatic_absence: _automatic, ...values } = draft.values;
      setForm({ ...draft, values });
    } else setForm(r);
  };
  const customs = (tpl?.fields ?? []).filter((f) => f.custom);
  const [live, setLive] = useState<string[]>([]);
  useEffect(() => {
    if (!tpl?.path || design || officialForm) { setLive([]); return; }
    const t = setTimeout(() => { pagesFor(tpl).then((pages) => compose(pages, tpl.fields, form)).then(setLive).catch(() => setLive([])); }, 350);
    return () => clearTimeout(t);
  }, [form, tpl, design]);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الانضباط <span className="mx-1">/</span> <span className="font-medium text-foreground">المساءلات</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-5 px-4 pb-16 pt-6 sm:px-8">
        <h1 className="font-display text-3xl font-extrabold">المساءلات</h1>
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-card p-1.5 sm:grid-cols-5">
          {[...KINDS.map((k) => ({ key: k.key as Kind | "log", label: k.label })), { key: "log" as const, label: `السجلات (${ar(recs.length + automatic.length)})` }].map((k) => (
            <button key={k.key} onClick={() => switchKind(k.key)} className={`rounded-lg px-2 py-2.5 text-sm font-semibold transition ${kind === k.key ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}>{k.label}</button>
          ))}
        </div>

        {kind === "absence" && <section className="space-y-2"><h2 className="font-display text-lg">مساءلات الغياب التلقائية ({ar(automatic.length)})</h2>{automatic.filter(r => !q || r.person_name.includes(q)).map(r => <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3"><div className="min-w-0 flex-1"><b>{r.person_name}</b><div className="text-xs text-muted-foreground">{hijri(r.record_date)}</div><div className="text-xs text-primary">{absenceRecordStatus(r, absences)}</div></div><Button size="sm" variant="outline" onClick={() => openRecord(r)}><Pencil />فتح المساءلة</Button></div>)}</section>}

        {kind !== "log" && (<>
          {!officialForm && <section className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1"><div className="font-bold">نموذج PDF</div><div className="truncate text-xs text-muted-foreground">{tpl?.path ? `${tpl.file_name} · ${ar(tpl.fields.length)} حقل محدد` : "لم يُرفع نموذج بعد"}</div></div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:border-primary"><FileUp className="h-4 w-4" />{tpl?.path ? "استبدال النموذج" : "رفع نموذج PDF"}<input type="file" accept="application/pdf" className="hidden" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} /></label>
              {tpl?.path && <Button variant={design ? "default" : "outline"} size="sm" onClick={() => setDesign(!design)}><MapPin />{design ? "تم" : "تعديل أماكن الخانات"}</Button>}
            </div>
            {design && tpl && <Designer tpl={tpl} getPages={() => pagesFor(tpl)} onSaved={load} />}
          </section>}

          <section className="space-y-4 rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><div className="font-bold">{form.id ? "تعديل السجل" : "تعبئة جديدة"}</div>{kind === "minutes" && <Button size="sm" variant="outline" onClick={() => { setFKind("minutes"); switchKind("log"); }}>أرشيف المحاضر</Button>}</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">الموظف
                <select className={inp + " mt-1"} value={form.person_id ?? ""} onChange={(e) => pick(e.target.value)}>
                  <option value="">اختر الموظف…</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name} — {p.position}{p.specialty ? ` · ${p.specialty}` : ""}</option>)}
                </select>
              </label>
              {!officialForm && <label className="text-sm font-medium">السجل المدني<input className={inp + " mt-1"} value={form.national_id} onChange={(e) => setForm({ ...form, national_id: e.target.value })} inputMode="numeric" maxLength={15} /></label>}
              {!officialForm && <>
              <label className="text-sm font-medium">العمل الحالي<select className={inp + " mt-1"} value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })}>
                <option value="">اختر…</option>
                <option value="معلم">معلم</option>
                <option value="إداري">إداري</option>
                {form.position && !["معلم", "إداري"].includes(form.position) && <option value={form.position}>{form.position}</option>}
              </select></label>
              <label className="text-sm font-medium">التخصص<input className={inp + " mt-1"} value={form.values["specialty"] ?? ""} onChange={(e) => setForm({ ...form, values: { ...form.values, specialty: e.target.value } })} maxLength={80} /></label>
              </>}
            </div>
            {form.kind === "statement" && <StatementFields record={form} onChange={setForm} />}
            {officialMinutes && <MinutesFields record={form} onChange={setForm} />}

            {form.kind === "absence" && (<>
              {absenceRecordStatus(form, absences) && <div role="status" className="rounded-lg border border-border bg-muted p-3 text-sm font-semibold text-primary">حالة الغياب: {absenceRecordStatus(form, absences)}</div>}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium">من تاريخ<input type="date" className={inp + " mt-1"} value={form.record_date} onChange={(e) => setForm({ ...form, record_date: e.target.value, date_to: addDays(e.target.value, (form.days ?? 1) - 1) })} /><span className="text-xs text-primary">{hijri(form.record_date)}</span></label>
                <label className="text-sm font-medium">إلى تاريخ<input type="date" className={inp + " mt-1"} value={form.date_to ?? ""} min={form.record_date} onChange={(e) => { const d = e.target.value; const n = Math.round((new Date(d).getTime() - new Date(form.record_date).getTime()) / 864e5) + 1; setForm({ ...form, date_to: d, days: Math.max(1, n) }); }} /><span className="text-xs text-primary">{hijri(form.date_to)}</span></label>
              </div>
              <div>
                <div className="mb-1.5 text-sm font-medium">مدة الغياب</div>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <button key={n} type="button" onClick={() => setDays(n)} className={`h-9 min-w-9 rounded-lg border px-2 text-sm font-bold ${form.days === n ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}>{ar(n)}</button>)}
                  <input type="number" min={11} max={365} placeholder="أكثر من ١٠" className={inp + " w-32"} value={(form.days ?? 0) > 10 ? form.days ?? "" : ""} onChange={(e) => { const n = Number(e.target.value); if (n > 0) setDays(n); }} />
                </div>
              </div>
            </>)}

            {form.kind === "lateness" && (<>
              <label className="block text-sm font-medium">تاريخ التأخر<input type="date" className={inp + " mt-1 sm:w-64"} value={form.record_date} onChange={(e) => setForm({ ...form, record_date: e.target.value })} /><span className="text-xs text-primary">{hijri(form.record_date)}</span></label>
              <div><div className="mb-1.5 text-sm font-medium">نوع التأخر</div>
                <div className="flex flex-wrap gap-1.5">{LATE_TYPES.map((t) => <button key={t} type="button" onClick={() => setForm({ ...form, late_type: t })} className={`rounded-lg border px-3 py-1.5 text-sm ${form.late_type === t ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}>{t}</button>)}</div>
              </div>
              <div><div className="mb-1.5 text-sm font-medium">مدة / ساعات التأخر
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {["٥ دقائق", "١٠ دقائق", "١٥ دقيقة", "٢٠ دقيقة", "٣٠ دقيقة", "٤٥ دقيقة", "ساعة", "ساعة ونصف", "ساعتان", "ساعتان ونصف", "٣ ساعات"].map((d) => <button key={d} type="button" onClick={() => setForm({ ...form, late_duration: d })} className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${form.late_duration === d ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}>{d}</button>)}
                </div>
                <input className={inp + " mt-1.5 sm:w-64"} value={form.late_duration} onChange={(e) => setForm({ ...form, late_duration: e.target.value })} placeholder="أو اكتب المدة يدويًا، مثل: ٢٥ دقيقة" maxLength={60} />
              </div></div>
            </>)}

            {form.kind === "minutes" && !officialMinutes && (
              <label className="block text-sm font-medium">التاريخ<input type="date" className={inp + " mt-1 sm:w-64"} value={form.record_date} onChange={(e) => setForm({ ...form, record_date: e.target.value })} /><span className="text-xs text-primary">{hijri(form.record_date)}</span></label>
            )}

            {!officialForm && customs.map((f) => (
              <label key={f.key} className="block text-sm font-medium">{f.label}
                <textarea rows={2} className={inp + " mt-1"} value={form.values[f.key] ?? ""} maxLength={2000} onChange={(e) => setForm({ ...form, values: { ...form.values, [f.key]: e.target.value } })} />
              </label>
            ))}
            {!tpl?.path && !officialForm && <p className="text-xs text-muted-foreground">ارفع نموذج PDF، وسيتعرف النظام على خانات الاسم والسجل المدني والتاريخ تلقائيًا.</p>}
            {live.length > 0 && (
              <div className="rounded-xl border border-border bg-muted/40 p-2">
                <div className="mb-1.5 flex items-center justify-between text-xs"><span className="font-bold text-primary">الورقة كما ستُطبع</span><button className="text-muted-foreground underline" onClick={() => setDesign(true)}>تعديل مكان خانة</button></div>
                {live.map((src, i) => <img key={i} src={src} alt={`الورقة ${i + 1}`} className="mx-auto mb-2 w-full max-w-xl rounded bg-card shadow" />)}
              </div>
            )}
            <div className="flex flex-wrap gap-2 border-t border-border pt-3">
              <Button disabled={busy} onClick={save}><Save />{form.id ? "حفظ التعديلات" : "حفظ"}</Button>
              <Button variant="outline" disabled={busy} onClick={() => doPreview(form)}><Eye />معاينة مكبّرة</Button>
              <Button variant="outline" disabled={busy} onClick={() => doPrint(form)}><Printer />طباعة</Button>
              {officialForm && <Button variant="outline" disabled={busy} onClick={() => downloadStatement(form)}><Download />تصدير PDF</Button>}
              {form.id && <Button variant="ghost" onClick={() => setForm(blank(form.kind))}><X />إلغاء التعديل</Button>}
            </div>
          </section>
        </>)}

        {kind === "log" && (
          <section className="space-y-3">
            <div className="grid gap-2 rounded-2xl border border-border bg-card p-3 sm:grid-cols-4">
              <div className="relative"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input className={inp + " pr-9"} placeholder="الاسم أو الموضوع أو رقم المحضر" value={q} onChange={(e) => setQ(e.target.value)} /></div>
              <select className={inp} value={fKind} onChange={(e) => setFKind(e.target.value)}><option value="">كل الأنواع</option>{KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
              <input type="date" className={inp} value={fFrom} onChange={(e) => setFFrom(e.target.value)} aria-label="من" />
              <input type="date" className={inp} value={fTo} onChange={(e) => setFTo(e.target.value)} aria-label="إلى" />
            </div>
            {!filtered.length && <p className="py-10 text-center text-sm text-muted-foreground">لا توجد سجلات</p>}
            {filtered.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3">
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{r.person_name}{r.minutes_no ? ` · محضر رقم ${ar(r.minutes_no)}` : ""}</div>
                  {r.values["minutes_subject"] && <div className="text-sm">{r.values["minutes_subject"]}</div>}
                  <div className="text-xs text-muted-foreground">{KINDS.find((k) => k.key === r.kind)?.label} · {hijri(r.record_date)}{r.kind === "absence" && r.days ? ` · ${ar(r.days)} يوم` : ""}{r.late_type ? ` · ${r.late_type}` : ""}</div>
                  {r.kind === "absence" && <div className="text-xs text-primary">{absenceRecordStatus(r, absences)}</div>}
                </div>
                <Button size="icon" variant="ghost" aria-label="معاينة" onClick={() => doPreview(r)}><Eye /></Button>
                <Button size="icon" variant="ghost" aria-label="طباعة" onClick={() => doPrint(r)}><Printer /></Button>
                {(r.kind === "statement" || r.kind === "minutes") && <Button size="icon" variant="ghost" aria-label="تصدير PDF" onClick={() => downloadStatement(r)}><Download /></Button>}
                <Button size="icon" variant="ghost" aria-label="تعديل" onClick={() => openRecord(r)}><Pencil /></Button>
                {!r.values["automatic_absence"] && r.id && <Button size="icon" variant="ghost" aria-label="حذف" onClick={() => remove(r.id ?? "")}><Trash2 className="text-destructive" /></Button>}
              </div>
            ))}
          </section>
        )}
      </main>
      {busy && <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full bg-primary px-4 py-2 text-sm text-primary-foreground shadow">جاري التجهيز…</div>}
      {preview && createPortal(
        <div className="fixed inset-0 z-50 overflow-auto bg-foreground/60 p-3" onClick={() => setPreview(null)}>
          <div className="mx-auto max-w-3xl space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between"><span className="rounded-lg bg-card px-3 py-1.5 text-sm font-bold">معاينة قبل الطباعة</span><Button size="sm" variant="secondary" onClick={() => setPreview(null)}><X />إغلاق</Button></div>
            {preview.map((s, i) => <img key={i} src={s} alt={`صفحة ${i + 1}`} className="w-full rounded-md bg-card shadow-lg" />)}
          </div>
        </div>, document.body)}
    </div>
  );
}

function Designer({ tpl, getPages, onSaved }: { tpl: Tpl; getPages: () => Promise<Page[]>; onSaved: () => Promise<void> }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [fields, setFields] = useState<Field[]>(tpl.fields);
  const [sel, setSel] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { getPages().then(setPages).catch(() => toast.error("تعذّر عرض النموذج")); }, [tpl.path]);
  const options = [...BUILTIN[tpl.kind].map(([key, label]) => ({ key, label, custom: false })), ...fields.filter((f) => f.custom).map((f) => ({ key: f.key, label: f.label, custom: true }))];
  const place = (page: number, e: React.MouseEvent<HTMLDivElement>) => {
    if (!sel) { toast.message("اختر الحقل أولًا ثم اضغط موضعه على النموذج"); return; }
    const b = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
    const opt = options.find((o) => o.key === sel)!;
    const prev = fields.find((f) => f.key === sel);
    setFields([...fields.filter((f) => f.key !== sel), { key: sel, label: opt.label, page, x, y, size: prev?.size ?? 12, ...(opt.custom ? { custom: true } : {}) }]);
  };
  const addCustom = () => { const l = newLabel.trim(); if (!l) return; const key = "c_" + crypto.randomUUID().slice(0, 8); setFields([...fields, { key, label: l, page: -1, x: 0, y: 0, size: 12, custom: true }]); setSel(key); setNewLabel(""); };
  const cur = fields.find((f) => f.key === sel);
  const save = async () => {
    const { error } = await supabase.from("accountability_templates").update({ fields, updated_at: new Date().toISOString() }).eq("kind", tpl.kind);
    if (error) { toast.error("تعذّر الحفظ"); return; } toast.success("تم حفظ مواضع الحقول"); await onSaved();
  };
  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4" ref={ref}>
      <p className="text-xs text-muted-foreground">اختر الحقل، ثم اضغط على النموذج في المكان الذي تبدأ منه الكتابة (طرف السطر الأيمن). يمكنك إضافة حقول نصية خاصة بالنموذج.</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => { const placed = fields.some((f) => f.key === o.key && f.page >= 0); return (
          <button key={o.key} onClick={() => setSel(o.key)} className={`rounded-full border px-3 py-1 text-xs font-medium ${sel === o.key ? "border-primary bg-primary text-primary-foreground" : placed ? "border-primary/40 bg-primary/10 text-primary" : "border-border"}`}>{placed ? "✓ " : ""}{o.label}</button>
        ); })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={inp + " max-w-xs"} placeholder="حقل جديد (مثال: نص الإفادة)" value={newLabel} maxLength={60} onChange={(e) => setNewLabel(e.target.value)} />
        <Button size="sm" variant="outline" onClick={addCustom}><Plus />إضافة حقل</Button>
        {cur && <>
          <label className="flex items-center gap-1 text-xs">حجم الخط<input type="range" min={7} max={24} value={cur.size} onChange={(e) => setFields(fields.map((f) => f.key === cur.key ? { ...f, size: Number(e.target.value) } : f))} />{ar(cur.size)}</label>
          <Button size="sm" variant="ghost" onClick={() => { setFields(fields.filter((f) => f.key !== cur.key)); setSel(null); }}><Trash2 className="text-destructive" />إزالة</Button>
        </>}
        <Button size="sm" onClick={save} className="ms-auto"><Save />حفظ المواضع</Button>
      </div>
      {!pages.length && <p className="py-6 text-center text-sm text-muted-foreground">جاري عرض النموذج…</p>}
      {pages.map((p, i) => (
        <div key={i} className="relative mx-auto max-w-2xl cursor-crosshair overflow-hidden rounded-md border border-border" style={{ containerType: "inline-size" }} onClick={(e) => place(i, e)}>
          <img src={p.src} alt={`صفحة ${i + 1}`} className="block w-full select-none" draggable={false} />
          {fields.filter((f) => f.page === i).map((f) => (
            <span key={f.key} className={`pointer-events-none absolute -translate-y-full whitespace-nowrap rounded px-1 font-bold ${f.key === sel ? "bg-primary text-primary-foreground" : "bg-primary/15 text-primary"}`} style={{ right: `${(1 - f.x) * 100}%`, top: `${f.y * 100}%`, fontSize: `max(9px, ${(f.size / 595) * 100}cqw)` }}>{f.label}</span>
          ))}
        </div>
      ))}
    </div>
  );
}
