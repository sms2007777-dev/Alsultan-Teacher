import { useEffect, useMemo, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { byUnit, loadTextbooks } from '@/components/textbook-lessons';
import { DEPTHS, depthLabel, GRADES, gradeName, journeyProblems, LESSON_LIMITS, outcomeJourney, type GradeDepth, type SavedLesson } from '@/lib/textbook-lessons';

export type JourneyOutcome = { id: string; list_id: string; number: string; text: string; updated_at: string };
const tone: Record<string, string> = { intro: 'bg-muted', expand: 'bg-gold/20', deepen: 'bg-primary/10 text-primary' };
export const depthTone = (depth: string | null) => tone[depth ?? ''] ?? 'bg-destructive/10 text-destructive';

/** رحلة الناتج في المرحلة: صفوفه ودروسه ومستوى العمق في كل صف؛ الربط للمدير والوكيل فقط والناتج يبقى واحدًا. */
export function OutcomeJourney({ outcome, canManage, onClose, onSaved }: { outcome: JourneyOutcome; canManage: boolean; onClose: () => void; onSaved: () => void }) {
  const [lessons, setLessons] = useState<SavedLesson[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [depths, setDepths] = useState<GradeDepth[]>([]);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    void Promise.all([loadTextbooks(outcome.list_id), supabase.from('learning_outcome_lessons').select('lesson_id').eq('outcome_id', outcome.id), supabase.from('learning_outcome_grades').select('grade,depth,note').eq('outcome_id', outcome.id)]).then(([b, l, g]) => {
      if (!live) return;
      if (!b || l.error || g.error) { setFailed(true); return; }
      setLessons(b.lessons); setPicked(new Set((l.data ?? []).map((x) => x.lesson_id))); setDepths(g.data ?? []);
    });
    return () => { live = false; };
  }, [outcome.id, outcome.list_id]);

  const steps = useMemo(() => outcomeJourney(picked, depths, lessons ?? []), [picked, depths, lessons]);
  const problems = journeyProblems(steps);
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setDepth = (grade: number, patch: Partial<GradeDepth>) => setDepths((ds) => ds.some((d) => d.grade === grade) ? ds.map((d) => d.grade === grade ? { ...d, ...patch } : d) : [...ds, { grade, depth: '', note: '', ...patch }]);
  const save = async () => {
    if (problems.length) return;
    setSaving(true);
    const { error } = await supabase.rpc('save_outcome_journey', { _outcome: outcome.id, _expected: outcome.updated_at, _lessons: steps.flatMap((s) => s.lessons.map((l) => l.id)), _grades: steps.map((s) => ({ grade: s.grade, depth: s.depth, note: s.note.trim() })) });
    setSaving(false);
    if (error) { toast.error(/[\u0600-\u06FF]/.test(error.message) ? error.message : 'تعذر حفظ الربط؛ لم يتغير شيء.'); return; }
    toast.success(steps.length ? `حُفظت رحلة الناتج في ${steps.length.toLocaleString('ar-SA')} صفوف` : 'أُزيل ربط الناتج بالدروس');
    onSaved();
  };

  return <div role="dialog" aria-modal="true" aria-label="رحلة الناتج" className="fixed inset-0 z-50 overflow-auto bg-foreground/40 p-3 sm:p-8">
    <div className="mx-auto max-w-4xl rounded-2xl border border-border bg-card p-4 sm:p-5" dir="rtl">
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3"><div className="min-w-0"><h2 className="font-display text-lg font-bold">رحلة الناتج {outcome.number} في المرحلة</h2><p className="mt-1 text-sm leading-7">{outcome.text}</p></div><Button variant="ghost" size="icon" aria-label="إغلاق رحلة الناتج" onClick={onClose}><X /></Button></div>
      {failed ? <p role="alert" className="py-4 text-sm text-destructive">تعذر تحميل رحلة الناتج. أغلق النافذة وحاول مجددًا.</p> : !lessons ? <p role="status" className="py-4 text-sm">جارٍ تحميل رحلة الناتج…</p> : <>
        {steps.length === 0 ? <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">{canManage ? 'لم يُربط هذا الناتج بأي درس بعد. اختر دروسه من الصفوف أدناه.' : 'لم يُربط هذا الناتج بدروس الكتب بعد.'}</p> : <ol aria-label="صفوف رحلة الناتج" className="grid gap-3 sm:grid-cols-3">{steps.map((s) => <li key={s.grade} data-testid={`journey-grade-${s.grade}`} className="rounded-xl border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><b>{gradeName(s.grade)}</b><span data-testid={`journey-depth-${s.grade}`} className={`rounded-full px-3 py-1 text-xs font-bold ${depthTone(s.depth)}`}>{depthLabel(s.depth)}</span></div>
          <ul className="mt-2 space-y-1 text-sm leading-6">{s.lessons.map((l) => <li key={l.id}>{l.title}{!l.active && <span className="text-destructive"> (موقوف)</span>}{l.unit && <span className="block text-xs text-muted-foreground">{l.unit}</span>}</li>)}</ul>
          {s.note && <p className="mt-2 border-t border-border pt-2 text-xs leading-6 text-muted-foreground"><b>ما يضيفه هذا الصف: </b>{s.note}</p>}
        </li>)}</ol>}

        {canManage && <div className="mt-5 border-t border-border pt-4">
          <h3 className="font-bold">ربط الناتج بالدروس</h3>
          <p className="mt-1 text-xs leading-6 text-muted-foreground">الناتج المتكرر في أكثر من صف يبقى ناتجًا واحدًا؛ اختر دروسه في كل صف وحدد مستوى العمق وما يضيفه الصف على سابقه.</p>
          {!lessons.some((l) => l.active) && <p className="mt-3 text-sm text-muted-foreground">لا توجد دروس لهذه المادة بعد. أضفها من «دروس الكتب» أولًا.</p>}
          <div className="mt-3 space-y-3">{GRADES.map((g) => {
            const list = lessons.filter((l) => l.grade === g && (l.active || picked.has(l.id)));
            if (!list.length) return null;
            const step = steps.find((s) => s.grade === g);
            return <fieldset key={g} className="rounded-xl border border-border p-3">
              <legend className="px-2 text-sm font-bold">{gradeName(g)}</legend>
              <div className="grid gap-3 sm:grid-cols-2">{byUnit(list).map((u, i) => <div key={`${u.unit}${i}`}><p className="text-xs font-bold text-muted-foreground">{u.unit || 'دروس بلا وحدة'}</p><ul className="mt-1 space-y-1">{u.lessons.map((l) => <li key={l.id}><label className="flex cursor-pointer items-start gap-2 text-sm leading-6"><input type="checkbox" className="mt-1.5 size-4 shrink-0" checked={picked.has(l.id)} onChange={() => toggle(l.id)} /><span>{l.title}{!l.active && ' (موقوف)'}</span></label></li>)}</ul></div>)}</div>
              {step && <div className="mt-3 grid gap-3 border-t border-border pt-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start">
                <div role="radiogroup" aria-label={`مستوى العمق في ${gradeName(g)}`} className="flex flex-wrap gap-2">{DEPTHS.map((d) => <label key={d.value} className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm font-bold ${step.depth === d.value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background'}`}><input type="radio" className="sr-only" name={`depth-${g}`} checked={step.depth === d.value} onChange={() => setDepth(g, { depth: d.value })} />{d.label}</label>)}</div>
                <label className="block text-xs text-muted-foreground">ما يضيفه درس هذا الصف على درس الصف السابق<textarea aria-label={`ما يضيفه ${gradeName(g)}`} rows={2} maxLength={LESSON_LIMITS.note} value={step.note} onChange={(e) => setDepth(g, { note: e.target.value })} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" /></label>
              </div>}
            </fieldset>;
          })}</div>
          {problems.length > 0 && <ul role="alert" className="mt-3 list-disc space-y-1 ps-5 text-sm text-destructive">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
          <div className="mt-4 flex flex-wrap justify-end gap-2"><Button variant="ghost" disabled={saving} onClick={onClose}>إلغاء</Button><Button disabled={saving || problems.length > 0} onClick={() => void save()}>{saving && <Loader2 className="animate-spin" />}حفظ الربط</Button></div>
        </div>}
      </>}
    </div>
  </div>;
}
