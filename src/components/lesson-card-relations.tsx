import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Link2, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ar } from "@/lib/schedule-utils";
import { RELATION_KINDS, type BuilderRelation, type RelationKind } from "@/lib/timetable-builder";
import type { LessonCard } from "@/lib/lesson-card-assignment";

type Card = LessonCard;
type Subject = { id: string; name: string };
type Section = { id: string; grade_id: string; name: string };
type Room = { id: string; name: string; capacity: number | null };
type Props = {
  cards: Card[];
  subjects: Subject[];
  sections: Section[];
  grades: { id: string; name: string }[];
  rooms: Room[];
  relations: BuilderRelation[];
  save: (relation: BuilderRelation) => Promise<void>;
  remove: (id: string) => Promise<void>;
};
type Draft = Omit<BuilderRelation, "id"> & { id?: string };

const input = "h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-sm";
const panel = "rounded-[20px] border border-border bg-card p-4 shadow-brand";
export function LessonCardRelations({ cards, subjects, sections, grades, rooms, relations, save, remove }: Props) {
  const [editor, setEditor] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<BuilderRelation | null>(null);
  const cardName = useMemo(() => {
    const subject = new Map(subjects.map((s) => [s.id, s.name]));
    const grade = new Map(grades.map((g) => [g.id, g.name]));
    const section = new Map(sections.map((s) => [s.id, `${grade.get(s.grade_id) ?? ""} ${s.name}`.trim()]));
    return (id: string) => {
      const c = cards.find((x) => x.id === id);
      return c ? `${subject.get(c.subject_id) ?? "مادة"} — ${section.get(c.section_id) ?? "فصل"}` : "بطاقة محذوفة";
    };
  }, [cards, subjects, sections, grades]);
  const openNew = () => {
    setError("");
    setEditor({ name: "", kind: "same_day", cardIds: [], strength: "required", weight: 5, minGap: 1, roomId: null, capacity: 1 });
  };
  const submit = async () => {
    if (!editor) return;
    if (!editor.name.trim()) { setError("اكتب اسمًا واضحًا للعلاقة."); return; }
    if (editor.cardIds.length < 2) { setError("اختر بطاقتين على الأقل."); return; }
    if (editor.kind === "shared_room" && !editor.roomId) { setError("اختر القاعة المشتركة."); return; }
    setBusy(true);
    try {
      await save({ ...editor, id: editor.id ?? "", name: editor.name.trim(), weight: Math.max(1, Math.min(100, editor.weight)) });
      setEditor(null);
    } finally { setBusy(false); }
  };
  const move = (index: number, direction: number) => {
    if (!editor) return;
    const target = index + direction;
    if (target < 0 || target >= editor.cardIds.length) return;
    const cardIds = [...editor.cardIds];
    [cardIds[index], cardIds[target]] = [cardIds[target] ?? "", cardIds[index] ?? ""];
    setEditor({ ...editor, cardIds });
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-bold">علاقات بطاقات الحصص</h2><p className="mt-1 text-sm text-muted-foreground">قواعد إلزامية للتوزيع، أو مفضّلة يوازنها التوزيع بحسب الوزن.</p></div>
      <Button onClick={openNew} disabled={cards.length < 2}><Plus className="h-4 w-4" />إضافة علاقة</Button>
    </div>
    {!relations.length ? <div className={`${panel} py-12 text-center`}><Link2 className="mx-auto mb-3 h-8 w-8 text-muted-foreground" /><p className="font-medium">لا توجد علاقات بعد</p><p className="mt-1 text-sm text-muted-foreground">اربط بطاقتين أو أكثر، ثم راجع المخالفات في الجدول واختباره.</p></div> : <div className="grid gap-3 lg:grid-cols-2">{relations.map((r) => <article key={r.id} className={panel}>
      <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="truncate font-bold">{r.name}</h3><p className="mt-1 text-sm text-primary">{RELATION_KINDS[r.kind]}</p></div><div className="flex shrink-0 gap-1"><Button size="icon" variant="ghost" aria-label={`تعديل العلاقة ${r.name}`} onClick={() => { setError(""); setEditor({ ...r, cardIds: [...r.cardIds] }); }}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label={`حذف العلاقة ${r.name}`} onClick={() => setDeleting(r)}><Trash2 className="h-4 w-4 text-destructive" /></Button></div></div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs"><span className={r.strength === "required" ? "rounded-full bg-destructive/10 px-2 py-1 text-destructive" : "rounded-full bg-primary/10 px-2 py-1 text-primary"}>{r.strength === "required" ? "إلزامية" : "مفضّلة"}</span><span className="rounded-full bg-muted px-2 py-1">الوزن {ar(r.weight)}</span>{r.kind === "min_gap" && <span className="rounded-full bg-muted px-2 py-1">فاصل {ar(r.minGap ?? 1)}</span>}{r.kind === "shared_room" && <span className="rounded-full bg-muted px-2 py-1">{rooms.find((room) => room.id === r.roomId)?.name ?? "قاعة"} · سعة {ar(r.capacity ?? 1)}</span>}</div>
      <ol className="mt-3 space-y-1 text-sm">{r.cardIds.map((id, i) => <li key={id} className="rounded-lg bg-muted/60 px-3 py-2">{ar(i + 1)}. {cardName(id)}</li>)}</ol>
    </article>)}</div>}

    <Dialog open={editor !== null} onOpenChange={(open) => { if (!open) setEditor(null); }}><DialogContent dir="rtl" className="lesson-card-dialog max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{editor?.id ? "تعديل العلاقة" : "إضافة علاقة"}</DialogTitle></DialogHeader>{editor && <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-xs sm:col-span-2">اسم العلاقة<input autoFocus aria-label="اسم العلاقة" className={input} value={editor.name} onChange={(e) => setEditor({ ...editor, name: e.target.value })} placeholder="مثال: المعمل بعد النظري" /></label>
        <label className="space-y-1 text-xs">نوع القاعدة<select aria-label="نوع العلاقة" className={input} value={editor.kind} onChange={(e) => setEditor({ ...editor, kind: e.target.value as RelationKind })}>{Object.entries(RELATION_KINDS).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}</select></label>
        <label className="space-y-1 text-xs">الشدة<select aria-label="شدة العلاقة" className={input} value={editor.strength} onChange={(e) => setEditor({ ...editor, strength: e.target.value as "required" | "preferred" })}><option value="required">إلزامية</option><option value="preferred">مفضّلة</option></select></label>
        <label className="space-y-1 text-xs">الوزن (١–١٠٠)<input aria-label="وزن العلاقة" type="number" min={1} max={100} className={input} value={editor.weight} onChange={(e) => setEditor({ ...editor, weight: Number(e.target.value) })} /></label>
        {editor.kind === "min_gap" && <label className="space-y-1 text-xs">أقل فاصل بالحصص<input aria-label="أقل فاصل" type="number" min={1} max={20} className={input} value={editor.minGap ?? 1} onChange={(e) => setEditor({ ...editor, minGap: Number(e.target.value) })} /></label>}
        {editor.kind === "shared_room" && <><label className="space-y-1 text-xs">القاعة المشتركة<select aria-label="القاعة المشتركة" className={input} value={editor.roomId ?? ""} onChange={(e) => { const room = rooms.find((r) => r.id === e.target.value); setEditor({ ...editor, roomId: e.target.value || null, capacity: room?.capacity ?? editor.capacity ?? 1 }); }}><option value="">اختر القاعة</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label className="space-y-1 text-xs">السعة (فصول متزامنة)<input aria-label="سعة القاعة" type="number" min={1} max={100} className={input} value={editor.capacity ?? 1} onChange={(e) => setEditor({ ...editor, capacity: Number(e.target.value) })} /></label></>}
      </div>
      <div className="rounded-xl border border-border p-3"><label className="text-xs font-medium">إضافة بطاقة إلى العلاقة<select aria-label="إضافة بطاقة إلى العلاقة" className={`${input} mt-1`} value="" onChange={(e) => { if (e.target.value && !editor.cardIds.includes(e.target.value)) setEditor({ ...editor, cardIds: [...editor.cardIds, e.target.value] }); }}><option value="">اختر بطاقة…</option>{cards.filter((c) => !editor.cardIds.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{cardName(c.id)}</option>)}</select></label>
        <p className="mt-2 text-xs text-muted-foreground">{editor.kind === "before" || editor.kind === "after" || editor.kind === "consecutive" ? "رتّب البطاقات؛ يطبق الترتيب من الأولى إلى التالية." : "يمكن ربط بطاقتين أو أكثر في العلاقة نفسها."}</p>
        <ol className="mt-2 space-y-2">{editor.cardIds.map((id, i) => <li key={id} className="flex items-center gap-2 rounded-lg bg-muted/60 p-2 text-sm"><span className="min-w-0 flex-1 truncate">{ar(i + 1)}. {cardName(id)}</span><Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label="تقديم البطاقة" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-3 w-3" /></Button><Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label="تأخير البطاقة" disabled={i === editor.cardIds.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-3 w-3" /></Button><Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label="إزالة البطاقة من العلاقة" onClick={() => setEditor({ ...editor, cardIds: editor.cardIds.filter((x) => x !== id) })}><X className="h-3 w-3" /></Button></li>)}</ol>
      </div>
      {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      <Button className="w-full" disabled={busy} onClick={() => void submit()}>{busy ? "جارٍ الحفظ…" : "حفظ العلاقة"}</Button>
    </div>}</DialogContent></Dialog>
    <Dialog open={deleting !== null} onOpenChange={(open) => { if (!open) setDeleting(null); }}><DialogContent dir="rtl" className="lesson-card-dialog"><DialogHeader><DialogTitle>حذف العلاقة؟</DialogTitle></DialogHeader><p className="text-sm">ستُحذف «{deleting?.name}» دون حذف بطاقاتها أو حصصها.</p><Button variant="destructive" onClick={() => { const id = deleting?.id; setDeleting(null); if (id) void remove(id); }}>تأكيد الحذف</Button></DialogContent></Dialog>
  </div>;
}
