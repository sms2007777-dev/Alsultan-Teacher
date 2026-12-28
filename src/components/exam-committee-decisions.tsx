import { useEffect, useState } from "react";
import { FileText, Pencil, Plus, Printer, Save, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { arDigits } from "@/lib/schedule-utils";
import { todayIso } from "@/lib/accountability";
import { assignmentWork, committeeFileText, COMMITTEES, MEMBER_ROLES, committeeDirectory, decisionData, readDecision, validateDecision, type CommitteeDecision, type CommitteePerson, type ExamRecord } from "@/lib/exam-committees";

const input = "w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const blankMember = () => ({ name: "", work: "", capacity: "عضو" });

export function ExamCommitteeDecisions({ rows, reload, onPrint, legacy }: { rows: ExamRecord[]; reload: () => Promise<void>; onPrint: (rows: ExamRecord[]) => void; legacy: React.ReactNode }) {
  const settings = rows.find((r) => r.data["record_type"] === "settings");
  const decisions = rows.filter((r) => r.data["record_type"] === "decision");
  const [directory, setDirectory] = useState<CommitteePerson[]>([]);
  const [principal, setPrincipal] = useState("");
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [phrase, setPhrase] = useState(settings?.data["phrase"] ?? "");
  const [draft, setDraft] = useState<CommitteeDecision>({ committee: "", phrase: settings?.data["phrase"] ?? "", tasks: "", principal: "", members: [blankMember()] });
  const [custom, setCustom] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [preview, setPreview] = useState<CommitteeDecision | null>(null);

  useEffect(() => {
    const saved = settings?.data["phrase"] ?? "";
    setPhrase(saved);
    if (!editId) setDraft((d) => d.phrase ? d : { ...d, phrase: saved });
  }, [settings?.data["phrase"], editId]);
  useEffect(() => {
    async function loadDirectory() {
      try {
        const [t, s, p, a, school] = await Promise.all([
          supabase.from("teachers").select("full_name"),
          supabase.from("staff").select("full_name,position"),
          supabase.from("profiles").select("display_name,job_title"),
          supabase.from("assignments").select("person_name,category,task,start_date,expires_on"),
          supabase.from("school_profile").select("principal_name,deputy_education_name,deputy_students_name,deputy_school_name").eq("id", 1).maybeSingle(),
        ]);
        const error = [t, s, p, a, school].find((res) => res.error)?.error;
        if (error) throw error;
        const today = todayIso();
        const sc = school.data;
        setPrincipal(sc?.principal_name ?? "");
        const sources = [
          ...(t.data ?? []).map((x) => ({ name: x.full_name, work: "معلم" })),
          ...(s.data ?? []).map((x) => ({ name: x.full_name, work: x.position })),
          ...(p.data ?? []).map((x) => ({ name: x.display_name ?? "", work: x.job_title ?? "" })),
          ...(a.data ?? []).filter((x) => (!x.start_date || x.start_date <= today) && (!x.expires_on || x.expires_on >= today)).map((x) => ({ name: x.person_name, work: assignmentWork(x.category, x.task) })),
          { name: sc?.principal_name ?? "", work: "مدير المدرسة" },
          { name: sc?.deputy_education_name ?? "", work: "وكيل الشؤون التعليمية" },
          { name: sc?.deputy_students_name ?? "", work: "وكيل شؤون الطلاب" },
          { name: sc?.deputy_school_name ?? "", work: "وكيل الشؤون المدرسية" },
        ];
        setDirectory(committeeDirectory(sources)); setReady(true);
      } catch { setLoadError(true); toast.error("تعذّر تحميل أسماء المنسوبين وأعمالهم؛ أعد فتح الصفحة"); }
    }
    void loadDirectory();
  }, []);

  async function persist(data: Record<string, string>, id?: string | null) {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) throw new Error("انتهت جلسة الدخول؛ سجّل الدخول مجددًا");
    const result = id
      ? await supabase.from("exam_records").update({ data }).eq("id", id).select("id").single()
      : await supabase.from("exam_records").insert({ kind: "committee", data, created_by: auth.user.id }).select("id").single();
    if (result.error) throw result.error;
  }
  function reset() {
    setEditId(null); setCustom(false);
    setDraft({ committee: "", phrase: settings?.data["phrase"] ?? "", tasks: "", principal, members: [blankMember()] });
  }
  async function save() {
    const value = { ...draft, principal: editId ? draft.principal : principal };
    const error = validateDecision(value);
    if (error) { toast.error(error); return; }
    setBusy(true);
    try { await persist(decisionData(value), editId); await reload(); reset(); toast.success("حُفظ قرار تشكيل اللجنة"); }
    catch { toast.error("تعذّر حفظ القرار؛ لم تُمسح بياناتك، حاول مجددًا"); }
    finally { setBusy(false); }
  }
  async function savePhrase() {
    if (!phrase.trim()) { toast.error("اكتب العبارة المشتركة"); return; }
    setBusy(true);
    try {
      await persist({ record_type: "settings", phrase }, settings?.id); await reload();
      if (!editId) setDraft((d) => ({ ...d, phrase }));
      toast.success("حُفظت العبارة للقرارات الجديدة فقط");
    } catch { toast.error("تعذّر حفظ العبارة"); } finally { setBusy(false); }
  }
  function chooseCommittee(name: string) {
    const previous = decisions.find((r) => r.data["committee"] === name);
    setDraft((d) => ({ ...d, committee: name, tasks: previous?.data["tasks"] ?? "" }));
  }
  function fillFromFile() {
    const text = committeeFileText(draft.committee);
    if (!text) return;
    if ((draft.tasks.trim() && draft.tasks !== text.tasks) && !confirm("سيُستبدل نص العبارة والمهام المكتوب في هذا القرار بنص ملف الاختبارات. متابعة؟")) return;
    setDraft((d) => ({ ...d, phrase: text.phrase, tasks: text.tasks }));
    toast.success("تمت تعبئة العبارة والمهام من ملف الاختبارات؛ راجعها ثم احفظ القرار");
  }
  const shown = decisions.filter((r) => (!filter || r.data["committee"] === filter) && (!query || [r.data["committee"], r.data["members"], r.data["tasks"]].join(" ").includes(query)));
  const committeeNames = [...new Set([...COMMITTEES, ...decisions.map((r) => r.data["committee"]).filter(Boolean)])];
  return <div className="space-y-6">
    <section className="space-y-4 border-b border-border pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-xl font-bold">{editId ? "تعديل قرار تشكيل اللجنة" : "قرار تشكيل لجنة جديد"}</h2>{editId && <Button variant="outline" onClick={reset}><X className="h-4 w-4" />إلغاء التعديل</Button>}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">اسم اللجنة<select className={`${input} mt-1`} aria-label="اسم اللجنة" value={custom ? "__custom" : draft.committee} onChange={(e) => { setCustom(e.target.value === "__custom"); chooseCommittee(e.target.value === "__custom" ? "" : e.target.value); }}><option value="">اختر اللجنة</option>{committeeNames.map((name) => <option key={name}>{name}</option>)}<option value="__custom">لجنة تكتب يدويًا</option></select></label>
        {custom && <label className="text-sm font-medium">اسم اللجنة يدويًا<input className={`${input} mt-1`} value={draft.committee} onChange={(e) => chooseCommittee(e.target.value)} /></label>}
      </div>
      <label className="block text-sm font-medium">العبارة المشتركة<textarea aria-label="العبارة المشتركة" rows={3} className={`${input} mt-1`} value={phrase} onChange={(e) => setPhrase(e.target.value)} /></label>
      <Button variant="outline" disabled={busy} onClick={savePhrase}><Save className="h-4 w-4" />حفظ العبارة للقرارات الجديدة</Button>
      <label className="block text-sm font-medium">عبارة هذا القرار<textarea aria-label="عبارة هذا القرار" rows={3} className={`${input} mt-1`} value={draft.phrase} onChange={(e) => setDraft({ ...draft, phrase: e.target.value })} /></label>
    </section>
    <section className="space-y-3 border-b border-border pb-6">
      <div className="flex items-center justify-between gap-2"><h3 className="font-bold">أعضاء اللجنة</h3><Button size="sm" variant="outline" onClick={() => setDraft({ ...draft, members: [...draft.members, blankMember()] })}><Plus className="h-4 w-4" />إضافة عضو</Button></div>
      {loadError && <p className="text-sm text-destructive">تعذّر تحميل بيانات المنسوبين. أعد فتح الصفحة.</p>}
      {draft.members.map((member, i) => {
        const person = directory.find((p) => p.name === member.name);
        const works = [...new Set([...(person?.works ?? []), ...(member.work ? [member.work] : [])])];
        const change = (updates: Partial<typeof member>) => setDraft({ ...draft, members: draft.members.map((m, j) => j === i ? { ...m, ...updates } : m) });
        return <div key={i} className="grid items-end gap-3 border-b border-border pb-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_auto]">
          <label className="text-sm">{arDigits(String(i + 1))}. الاسم<select aria-label={`الاسم ${i + 1}`} className={`${input} mt-1`} value={member.name} disabled={!ready} onChange={(e) => { const p = directory.find((x) => x.name === e.target.value); change({ name: e.target.value, work: p?.works.length === 1 ? p.works[0] ?? "" : "" }); }}><option value="">{ready ? "اختر الاسم" : "جارٍ تحميل الأسماء…"}</option>{member.name && !person && <option>{member.name}</option>}{directory.map((p) => <option key={p.name} disabled={draft.members.some((m, j) => j !== i && m.name === p.name)}>{p.name}</option>)}</select></label>
          <label className="text-sm">العمل<select aria-label={`العمل ${i + 1}`} className={`${input} mt-1`} value={member.work} onChange={(e) => change({ work: e.target.value })}><option value="">اختر العمل</option>{works.map((work) => <option key={work}>{work}</option>)}</select></label>
          <label className="text-sm">الصفة<select aria-label={`الصفة ${i + 1}`} className={`${input} mt-1`} value={member.capacity} onChange={(e) => change({ capacity: e.target.value })}>{MEMBER_ROLES.map((role) => <option key={role}>{role}</option>)}</select></label>
          <Button size="icon" variant="ghost" aria-label={`حذف العضو ${i + 1}`} title="حذف العضو" onClick={() => setDraft({ ...draft, members: draft.members.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4 text-destructive" /></Button>
        </div>;
      })}
    </section>
    <section className="space-y-3 border-b border-border pb-6">
      <label className="block text-sm font-bold">مهام اللجنة<textarea aria-label="مهام اللجنة" rows={7} className={`${input} mt-2 font-normal`} placeholder="الصق مهام اللجنة" value={draft.tasks} onChange={(e) => setDraft({ ...draft, tasks: e.target.value })} /></label>
      {committeeFileText(draft.committee) && <Button variant="outline" onClick={fillFromFile}><FileText className="h-4 w-4" />تعبئة العبارة والمهام من ملف الاختبارات</Button>}
      <div className="flex flex-wrap gap-2"><Button onClick={save} disabled={busy || !ready}><Save className="h-4 w-4" />{busy ? "جارٍ الحفظ…" : editId ? "حفظ التعديلات" : "حفظ القرار ومهام اللجنة"}</Button><Button variant="outline" onClick={() => setPreview({ ...draft, principal: editId ? draft.principal : principal })}><FileText className="h-4 w-4" />معاينة</Button></div>
    </section>
    {preview && <section className="space-y-3"><Button variant="outline" onClick={() => setPreview(null)}><X className="h-4 w-4" />إغلاق المعاينة</Button><div className="overflow-x-auto"><div className="min-w-[620px] border border-border bg-card p-5"><CommitteeDocument decision={preview} /></div></div></section>}
    <section className="space-y-4">
      <h3 className="font-display text-lg font-bold">القرارات المحفوظة · {arDigits(String(decisions.length))}</h3>
      <div className="flex flex-wrap gap-3"><label className="relative min-w-0 flex-1"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input aria-label="بحث القرارات" placeholder="بحث باللجنة أو الاسم" className={`${input} pr-9`} value={query} onChange={(e) => setQuery(e.target.value)} /></label><select aria-label="تصفية اللجنة" className={`${input} sm:w-auto`} value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">كل اللجان</option>{committeeNames.map((name) => <option key={name}>{name}</option>)}</select><Button variant="outline" disabled={!shown.length} onClick={() => onPrint(shown)}><Printer className="h-4 w-4" />طباعة المحدد</Button></div>
      <div className="grid gap-3 md:grid-cols-2">{shown.map((r) => { const value = readDecision(r.data); return <article key={r.id} className="min-w-0 rounded-lg border border-border bg-card p-4"><h4 className="break-words font-bold">{value.committee}</h4><p className="my-2 break-words text-sm text-muted-foreground">{value.members.map((m) => m.name).join("، ")}</p><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => { setDraft(value); setEditId(r.id); setCustom(!COMMITTEES.some((c) => c === value.committee)); window.scrollTo({ top: 0, behavior: "smooth" }); }}><Pencil className="h-4 w-4" />تعديل</Button><Button size="sm" variant="outline" onClick={() => setPreview(value)}><FileText className="h-4 w-4" />عرض</Button><Button size="sm" variant="outline" onClick={() => onPrint([r])}><Printer className="h-4 w-4" />طباعة</Button><Button size="icon" variant="ghost" aria-label={`حذف قرار ${value.committee}`} onClick={async () => { if (!confirm("حذف قرار تشكيل اللجنة؟")) return; const { error } = await supabase.from("exam_records").delete().eq("id", r.id); if (error) toast.error("تعذّر حذف القرار"); else await reload(); }}><Trash2 className="h-4 w-4 text-destructive" /></Button></div></article>; })}</div>
      {!shown.length && <p className="py-6 text-center text-sm text-muted-foreground">لا توجد قرارات</p>}
    </section>
    <details className="border-t border-border pt-4"><summary className="cursor-pointer font-bold">سجل تكليفات اللجان السابقة</summary><div className="mt-4">{legacy}</div></details>
  </div>;
}

function CommitteeDocument({ decision }: { decision: CommitteeDecision }) {
  return <div className="ex-committee-content">
    <PrintHeader title={`قرار تشكيل ${decision.committee}`} />
    <p className="whitespace-pre-wrap break-words">{decision.phrase}</p>
    <table className="ex-committee-table my-4 w-full border-collapse text-sm"><thead><tr>{["م", "الاسم", "العمل", "الصفة", "التوقيع"].map((h) => <th key={h} className="border border-border p-2">{h}</th>)}</tr></thead><tbody>{decision.members.map((m, i) => <tr key={i}><td className="border border-border p-2">{arDigits(String(i + 1))}</td><td className="border border-border p-2">{m.name}</td><td className="border border-border p-2">{m.work}</td><td className="border border-border p-2">{m.capacity}</td><td className="ex-committee-sign border border-border p-2" /></tr>)}</tbody></table>
    <h3 className="mb-2 font-bold">مهام اللجنة</h3><p className="whitespace-pre-wrap break-words">{decision.tasks}</p>
    <div className="ex-committee-principal mt-6 text-left"><p className="font-bold">مدير المدرسة</p><p>{decision.principal}</p><p>التوقيع: ………………………</p></div>
  </div>;
}

export function CommitteePrintView({ rows }: { rows: ExamRecord[] }) {
  return <div className="ex-print ex-committee-print" dir="rtl">{rows.map((r) => <div key={r.id} className="ex-committee-sheet"><CommitteeDocument decision={readDecision(r.data)} /></div>)}</div>;
}

export async function fitCommitteeDecisions() {
  await document.fonts.ready;
  for (const sheet of document.querySelectorAll<HTMLElement>(".ex-committee-sheet")) {
    await Promise.all([...sheet.querySelectorAll("img")].map((img) => img.decode().catch(() => undefined)));
    const content = sheet.querySelector<HTMLElement>(".ex-committee-content");
    if (!content) continue;
    content.style.removeProperty("zoom");
    sheet.classList.remove("ex-committee-compact");
    const available = sheet.clientHeight - 4;
    if (content.getBoundingClientRect().height > available) sheet.classList.add("ex-committee-compact");
    const height = content.getBoundingClientRect().height;
    if (height > available) content.style.setProperty("zoom", String((available - 2) / height));
  }
}