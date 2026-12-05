import { useMemo, useState } from "react";
import { AlertTriangle, CheckCheck, ClipboardList, Link2, Plus, Search, Settings2, Shuffle, Trash2, UserRound, Wand2 } from "lucide-react";
import { LessonCardRelations } from "@/components/lesson-card-relations";
import type { BuilderRelation } from "@/lib/timetable-builder";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ar } from "@/lib/schedule-utils";
import { balancedAssignments, homeroomAssignments, missingQuotaCards, netLoad, qualified, teacherLoads, type AssignmentData, type LessonCard } from "@/lib/lesson-card-assignment";

type PanelData = Omit<AssignmentData, "subjects" | "teachers" | "sections" | "grades"> & {
  subjects: (AssignmentData["subjects"][number] & { short_name: string })[];
  teachers: (AssignmentData["teachers"][number] & { short_name: string })[];
  sections: (AssignmentData["sections"][number] & { name: string })[];
  grades: (AssignmentData["grades"][number] & { name: string })[];
  rooms: { id: string; name: string; capacity: number | null }[];
  classGroups: { id: string; section_id: string; name: string }[];
  relations: BuilderRelation[];
};
type Props = { d: PanelData; save: (rows: Partial<LessonCard>[]) => Promise<void>; remove: (id: string) => Promise<void>; saveRelation: (relation: BuilderRelation) => Promise<void>; removeRelation: (id: string) => Promise<void> };
const input = "h-10 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-sm";
const panel = "rounded-[20px] border border-border bg-card p-4 shadow-brand";
export function LessonCardsPanel({ d, save, remove, saveRelation, removeRelation }: Props) {
  const [tab, setTab] = useState<"assignment" | "relations">("assignment");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmHomeroom, setConfirmHomeroom] = useState(false);
  const [editor, setEditor] = useState<Partial<LessonCard> | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const loads = useMemo(() => teacherLoads(d.cards), [d.cards]);
  const overload = d.teachers.filter((t) => (loads.get(t.id) ?? 0) > netLoad(t, d.roles));
  const assigned = d.cards.filter((c) => c.tt_teacher_id).length;
  const assignedHours = d.cards.filter((c) => c.tt_teacher_id).reduce((n, c) => n + c.weekly, 0);
  const missingHours = d.cards.filter((c) => !c.tt_teacher_id).reduce((n, c) => n + c.weekly, 0);
  const sectionName = (id: string) => { const s = d.sections.find((x) => x.id === id); return `${d.grades.find((g) => g.id === s?.grade_id)?.name ?? ""} ${s?.name ?? ""}`.trim(); };
  const execute = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  const selectTeacher = (c: LessonCard) => {
    const current = d.teachers.find((t) => t.id === c.tt_teacher_id);
    const invalid = current && !qualified(current, c, d);
    const over = current && (loads.get(current.id) ?? 0) > netLoad(current, d.roles);
    const state = over ? "border-destructive bg-destructive/10 text-destructive" : invalid ? "border-warning bg-warning/10 text-warning" : !current ? "border-dashed border-warning bg-warning/5 text-warning" : "border-border bg-muted/50";
    return <div key={c.id} className={`min-w-40 rounded-xl border p-2 ${state}`}>
      <select aria-label={`إسناد ${d.subjects.find((s) => s.id === c.subject_id)?.name} — ${sectionName(c.section_id)}${c.class_group_id ? ` — ${d.classGroups.find((g) => g.id === c.class_group_id)?.name}` : ""}`} disabled={busy} className="w-full min-w-0 bg-transparent text-center text-sm font-bold outline-none" value={invalid ? "" : c.tt_teacher_id ?? ""} onChange={(e) => void execute(() => save([{ id: c.id, tt_teacher_id: e.target.value || null }]))}>
        <option value="">{invalid ? `${current.full_name} — غير مؤهل` : "اختر معلمًا"}</option>
        {d.teachers.filter((t) => qualified(t, c, d)).map((t) => <option key={t.id} value={t.id}>{t.is_vacant ? "مقعد شاغر" : t.full_name} — متبقٍ {ar(netLoad(t, d.roles) - (loads.get(t.id) ?? 0))}</option>)}
      </select>
      <div className="mt-1 flex items-center justify-between gap-1 text-[11px]"><span>{ar(c.weekly)} حصص{c.class_group_id ? ` · ${d.classGroups.find((g) => g.id === c.class_group_id)?.name ?? "مجموعة"}` : ""}</span><Button variant="ghost" size="icon" className="h-6 w-6 shrink-0" title="تفاصيل البطاقة" aria-label={`تفاصيل البطاقة ${c.id}`} onClick={() => setEditor({ ...c })}><Settings2 className="h-3 w-3" /></Button></div>
      {(invalid || over) && <p className="flex items-center justify-center gap-1 text-[10px]"><AlertTriangle className="h-3 w-3" />{over ? "تجاوز النصاب" : "معلم غير مؤهل للمادة أو المرحلة"}</p>}
    </div>;
  };
  const sections = d.sections.filter((s) => !query || sectionName(s.id).includes(query) || d.cards.some((c) => c.section_id === s.id && (d.subjects.find((x) => x.id === c.subject_id)?.name.includes(query) || d.teachers.find((x) => x.id === c.tt_teacher_id)?.full_name.includes(query))));
  const subjects = d.subjects.filter((s) => d.cards.some((c) => c.subject_id === s.id));
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><h1 className="text-2xl font-bold">بطاقات الحصص والإسناد</h1><div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={busy || !missingQuotaCards(d).length} onClick={() => void execute(() => save(missingQuotaCards(d)))}><Wand2 className="h-4 w-4" />إنشاء البطاقات تلقائيًا</Button>
      <Button variant="outline" disabled={busy || !homeroomAssignments(d).length} onClick={() => setConfirmHomeroom(true)}><UserRound className="h-4 w-4" />إسناد كل مواد الفصل لمعلمه</Button>
      <Button disabled={busy || !balancedAssignments(d).length} onClick={() => void execute(() => save(balancedAssignments(d)))}><Shuffle className="h-4 w-4" />إسناد تلقائي متوازن</Button>
      <Button variant="outline" size="icon" title="إضافة بطاقة" aria-label="إضافة بطاقة" onClick={() => setEditor({ section_id: d.sections[0]?.id ?? "", subject_id: d.subjects[0]?.id ?? "", weekly: 1, consecutive: 1, tt_teacher_id: null, room_id: null, class_group_id: null })}><Plus className="h-4 w-4" /></Button>
    </div></div>
    <div role="tablist" aria-label="أقسام بطاقات الحصص" className="flex w-fit rounded-xl border border-border bg-muted/50 p-1">
      <button type="button" role="tab" aria-selected={tab === "assignment"} onClick={() => setTab("assignment")} className={`rounded-lg px-5 py-2 text-sm font-medium ${tab === "assignment" ? "bg-card text-primary shadow-sm" : "text-muted-foreground"}`}><ClipboardList className="ms-1 inline h-4 w-4" />الإسناد</button>
      <button type="button" role="tab" aria-selected={tab === "relations"} onClick={() => setTab("relations")} className={`rounded-lg px-5 py-2 text-sm font-medium ${tab === "relations" ? "bg-card text-primary shadow-sm" : "text-muted-foreground"}`}><Link2 className="ms-1 inline h-4 w-4" />العلاقات</button>
    </div>
    {tab === "relations" ? <LessonCardRelations cards={d.cards} subjects={d.subjects} sections={d.sections} grades={d.grades} rooms={d.rooms} relations={d.relations} save={saveRelation} remove={removeRelation} /> : <>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[
      { label: "إجمالي البطاقات", value: d.cards.length, Icon: ClipboardList, color: "text-primary", hint: "" },
      { label: "مسندة لمعلم", value: assigned, Icon: CheckCheck, color: "text-success", hint: d.cards.length ? `${ar(Math.round(assigned / d.cards.length * 100))}٪` : "" },
      { label: "بلا معلم", value: d.cards.length - assigned, Icon: AlertTriangle, color: "text-warning", hint: "تحتاج إسنادًا" },
      { label: "تجاوز النصاب", value: overload.length, Icon: UserRound, color: "text-destructive", hint: "معلمون" },
    ].map(({ label, value, Icon, color, hint }) => <div key={label} className={panel}><div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span>{label}</span><Icon className="h-5 w-5 text-primary" /></div><div className="mt-3 flex flex-wrap items-baseline gap-2"><strong className="text-2xl">{ar(value)}</strong><span className={`text-xs ${color}`}>{hint}</span></div></div>)}</div>
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_220px]">
      <section className={`${panel} min-w-0`} aria-label="مصفوفة الإسناد"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="font-bold">مصفوفة الإسناد</h2><label className="relative w-full sm:w-60"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><input aria-label="البحث في الإسناد" placeholder="ابحث عن فصل أو معلم أو مادة…" className={`${input} pr-9`} value={query} onChange={(e) => setQuery(e.target.value)} /></label></div>
        {!d.cards.length ? <p className="py-10 text-center text-muted-foreground">لا توجد بطاقات حصص.</p> : <div className="overflow-x-auto"><table className="w-full border-separate border-spacing-1.5 text-center"><thead><tr><th className="min-w-28 rounded-xl bg-primary/5 p-2 text-xs">الفصل</th>{subjects.map((s) => <th key={s.id} className="min-w-40 rounded-xl bg-primary/5 p-2 text-xs text-primary">{s.short_name || s.name}</th>)}</tr></thead><tbody>{sections.map((s) => <tr key={s.id}><th className="rounded-xl bg-muted p-2 text-sm"><span className="block">{sectionName(s.id)}</span><span className="text-[10px] font-normal text-muted-foreground">{ar(d.cards.filter((c) => c.section_id === s.id).reduce((n, c) => n + c.weekly, 0))} حصة</span></th>{subjects.map((sub) => <td key={sub.id} className="align-top"><div className="space-y-1">{d.cards.filter((c) => c.section_id === s.id && c.subject_id === sub.id).map(selectTeacher)}{!d.cards.some((c) => c.section_id === s.id && c.subject_id === sub.id) && <span className="block p-3 text-muted-foreground">—</span>}</div></td>)}</tr>)}</tbody></table></div>}
        <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted-foreground"><span>مسندة</span><span className="text-warning">▧ بلا معلم</span><span className="text-warning">△ معلم غير مؤهل</span><span className="text-destructive">□ تجاوز النصاب</span></div>
      </section>
      <aside className={panel}><h2 className="mb-4 flex items-center justify-between gap-2 text-sm font-bold">نصاب المعلمين{overload.length > 0 && <span className="text-xs text-destructive">{ar(overload.length)} تجاوز</span>}</h2><div className="space-y-4">{d.teachers.map((t) => { const load = loads.get(t.id) ?? 0, cap = netLoad(t, d.roles); const color = load > cap ? "text-destructive" : load === cap && cap > 0 ? "text-success" : load > 0 ? "text-tech" : "text-muted-foreground"; return <div key={t.id}><div className="mb-1 flex items-center justify-between gap-2 text-xs"><span className="truncate font-bold" title={t.full_name}>{t.is_vacant ? "مقعد شاغر" : t.short_name || t.full_name}</span><span className={`shrink-0 ${color}`}>{ar(load)} / {ar(cap)}</span></div><progress aria-label={`نصاب ${t.full_name}`} max={Math.max(1, cap, load)} value={load} className={`lesson-load h-2 w-full ${color}`} /></div>; })}{!d.teachers.length && <p className="text-xs text-muted-foreground">لا يوجد معلمون.</p>}</div></aside>
    </div>
    <footer className="flex flex-wrap gap-x-6 gap-y-2 rounded-[20px] border border-border bg-card px-4 py-3 text-xs"><span>مسندة: <b>{ar(assigned)}</b> بطاقة · {ar(assignedHours)} حصة</span><span className="text-warning">غير مسندة: <b>{ar(d.cards.length - assigned)}</b> بطاقة · {ar(missingHours)} حصة</span><span className="text-destructive">تجاوز النصاب: <b>{ar(overload.length)}</b></span>{busy && <span className="text-muted-foreground">جارٍ الحفظ…</span>}</footer>
    <Dialog open={confirmHomeroom} onOpenChange={setConfirmHomeroom}><DialogContent dir="rtl" className="lesson-card-dialog"><DialogHeader><DialogTitle>إسناد المواد لمعلم الفصل</DialogTitle></DialogHeader><p className="text-sm">سيُستبدل إسناد {ar(homeroomAssignments(d).length)} بطاقة بمعلم الفصل المحدد، وقد تظهر تحذيرات التأهيل أو تجاوز النصاب. الفصول بلا معلم فصل لن تتغير.</p><Button disabled={busy} onClick={() => { setConfirmHomeroom(false); void execute(() => save(homeroomAssignments(d))); }}>تأكيد الإسناد</Button></DialogContent></Dialog>
    <Dialog open={editor !== null} onOpenChange={(v) => { if (!v) setEditor(null); }}><DialogContent dir="rtl" className="lesson-card-dialog"><DialogHeader><DialogTitle>{editor?.id ? "تفاصيل بطاقة الحصص" : "إضافة بطاقة حصص"}</DialogTitle></DialogHeader>{editor && <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); const row = editor; setEditor(null); void execute(() => save([row])); }}>
      <label className="space-y-1 text-xs">الفصل<select required className={input} value={editor.section_id} onChange={(e) => setEditor({ ...editor, section_id: e.target.value, class_group_id: null, tt_teacher_id: null })}>{d.sections.map((s) => <option key={s.id} value={s.id}>{sectionName(s.id)}</option>)}</select></label>
      <label className="space-y-1 text-xs">المادة<select required className={input} value={editor.subject_id} onChange={(e) => setEditor({ ...editor, subject_id: e.target.value, tt_teacher_id: null })}>{d.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label className="space-y-1 text-xs">المجموعة<select className={input} value={editor.class_group_id ?? ""} onChange={(e) => setEditor({ ...editor, class_group_id: e.target.value || null })}><option value="">الفصل بالكامل</option>{d.classGroups.filter((g) => g.section_id === editor.section_id).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      <label className="space-y-1 text-xs">المعلم<select className={input} value={editor.tt_teacher_id ?? ""} onChange={(e) => setEditor({ ...editor, tt_teacher_id: e.target.value || null })}><option value="">بلا معلم</option>{d.teachers.filter((t) => editor.section_id && editor.subject_id && (t.id === editor.tt_teacher_id || qualified(t, { section_id: editor.section_id, subject_id: editor.subject_id }, d))).map((t) => <option key={t.id} value={t.id}>{t.full_name} · متبقٍ {ar(netLoad(t, d.roles) - (loads.get(t.id) ?? 0))}</option>)}</select></label>
      <label className="space-y-1 text-xs">الحصص أسبوعيًا<input required aria-label="الحصص أسبوعيًا" type="number" min={1} max={100} className={input} value={editor.weekly ?? 1} onChange={(e) => { const weekly = Number(e.target.value); setEditor({ ...editor, weekly, consecutive: Math.min(editor.consecutive ?? 1, Math.max(1, weekly)) }); }} /></label>
      <label className="space-y-1 text-xs">الحصص المتتالية<input required aria-label="الحصص المتتالية" type="number" min={1} max={editor.weekly ?? 1} className={input} value={editor.consecutive ?? 1} onChange={(e) => setEditor({ ...editor, consecutive: Number(e.target.value) })} /></label>
      <label className="col-span-2 space-y-1 text-xs">الغرفة الاختيارية<select className={input} value={editor.room_id ?? ""} onChange={(e) => setEditor({ ...editor, room_id: e.target.value || null })}><option value="">بدون غرفة محددة</option>{d.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <div className="col-span-2 flex justify-between"><Button type="submit" disabled={busy}>حفظ البطاقة</Button>{editor.id && <Button type="button" variant="outline" className="text-destructive" onClick={() => setDeleting(editor.id ?? null)}><Trash2 className="h-4 w-4" />حذف البطاقة</Button>}</div>
    </form>}</DialogContent></Dialog>
    <Dialog open={deleting !== null} onOpenChange={(v) => { if (!v) setDeleting(null); }}><DialogContent dir="rtl" className="lesson-card-dialog"><DialogHeader><DialogTitle>حذف البطاقة؟</DialogTitle></DialogHeader><p className="text-sm">تُحذف البطاقة وحصصها من مسودة الجدول فقط، دون تغيير الجدول المعتمد.</p><Button variant="destructive" onClick={() => { const id = deleting; if (!id) return; setDeleting(null); setEditor(null); void execute(() => remove(id)); }}>تأكيد الحذف</Button></DialogContent></Dialog>
    </>}
  </div>;
}