import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { gradeName } from '@/lib/textbook-lessons';
import { ACADEMIC_YEAR, yearLabel } from '@/lib/diagnostic-tests';
import { applicationDetail, type ApplicationDetail } from '@/lib/diagnostic-delivery';
import { ActionDialog, RemedyView, useFollowup, type ActionTarget } from '@/components/diagnostic-remedy';
import { actionsFor, kindForGap } from '@/lib/diagnostic-remedy';
import { classDiagnosis, compareSections, CUMULATIVE_LABEL, DEFAULT_THRESHOLD, GAP_KINDS, isMastered, levelLabel, questionsToReview, studentGaps, weakestOutcomes, type SummaryRow } from '@/lib/diagnostic-diagnosis';

const inp = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm';
const th = 'border-b border-border bg-muted/60 px-3 py-2 text-start font-bold';
const td = 'border-b border-border px-3 py-2 align-top leading-7';
const ar = (n: number) => n.toLocaleString('ar-SA');
const pct = (r: number | null) => (r === null ? '—' : `${ar(r)}٪`);
const arabicError = (message: string | undefined, fallback: string) => (message && /[\u0600-\u06FF]/.test(message) ? message : fallback);
type View = 'school' | 'class' | 'student' | 'remedy';

function Level({ rate, threshold }: { rate: number | null; threshold: number }) {
  const ok = rate !== null && isMastered(rate, threshold);
  return <span data-level={rate === null ? 'none' : ok ? 'mastered' : 'gap'} className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold ${rate === null ? 'bg-muted' : ok ? 'bg-primary/10 text-primary' : 'bg-destructive/10 text-destructive'}`}>{levelLabel(rate, threshold)}</span>;
}

/** التشخيص بعد الرصد: إتقان النواتج على مستوى الطالب والفصل والمادة والصف والمدرسة، من النتائج الموحدة نفسها. */
export function DiagnosticDiagnosis({ onOpenTests }: { onOpenTests?: () => void } = {}) {
  const [year, setYear] = useState(ACADEMIC_YEAR);
  const [rows, setRows] = useState<SummaryRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  const [admin, setAdmin] = useState(false);
  const [draft, setDraft] = useState(String(DEFAULT_THRESHOLD));
  const [view, setView] = useState<View>('school');
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState(0);
  const [testId, setTestId] = useState('');
  const [section, setSection] = useState('');
  const [studentId, setStudentId] = useState('');
  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [detailFailed, setDetailFailed] = useState(false);
  const [target, setTarget] = useState<ActionTarget | null>(null);
  const remedy = useFollowup(year);

  const load = useCallback(async () => {
    setFailed(false);
    const [s, r, u] = await Promise.all([supabase.from('diagnostic_settings').select('mastery_threshold').maybeSingle(), supabase.rpc('diagnostic_outcome_summary', { _year: year }), supabase.auth.getUser()]);
    if (s.error || r.error) { setFailed(true); return; }
    const t = s.data?.mastery_threshold ?? DEFAULT_THRESHOLD;
    setThreshold(t); setDraft(String(t));
    setRows((r.data ?? []).map((x) => ({ ...x, earned: Number(x.earned), possible: Number(x.possible), students: Number(x.students) })));
    if (u.data.user) { const a = await supabase.rpc('has_role', { _user_id: u.data.user.id, _role: 'admin' }); setAdmin(a.data === true); }
  }, [year]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    setDetail(null); setDetailFailed(false); setSection(''); setStudentId('');
    if (!testId) return;
    let live = true;
    void supabase.rpc('diagnostic_application_detail', { _test: testId }).then(({ data, error }) => {
      if (!live) return;
      const p = applicationDetail.safeParse(data);
      if (error || !p.success) setDetailFailed(true); else setDetail(p.data);
    });
    return () => { live = false; };
  }, [testId]);

  const all = rows ?? [];
  const subjects = useMemo(() => [...new Set(all.map((r) => r.subject))].sort((a, b) => a.localeCompare(b, 'ar')), [all]);
  const grades = useMemo(() => [...new Set(all.filter((r) => !subject || r.subject === subject).map((r) => r.grade))].sort((a, b) => a - b), [all, subject]);
  const scoped = useMemo(() => all.filter((r) => (!subject || r.subject === subject) && (!grade || r.grade === grade)), [all, subject, grade]);
  const sections = useMemo(() => compareSections(scoped), [scoped]);
  const weakest = useMemo(() => weakestOutcomes(scoped, threshold), [scoped, threshold]);
  const tests = useMemo(() => [...new Map(all.map((r) => [r.test_id, r])).values()], [all]);

  const measured = useMemo(() => (detail ? detail.students.filter((s) => s.attempt && Object.values(s.attempt.scores).some((v) => typeof v === 'number')) : []), [detail]);
  const classSections = useMemo(() => [...new Set(measured.map((s) => s.section))].sort((a, b) => a.localeCompare(b, 'ar', { numeric: true })), [measured]);
  const inClass = useMemo(() => measured.filter((s) => !section || s.section === section), [measured, section]);
  const questions = detail?.application.questions ?? [];
  const diagnosis = useMemo(() => classDiagnosis(questions, inClass.map((s) => ({ id: s.id, scores: s.attempt?.scores ?? {} })), threshold), [questions, inClass, threshold]);
  const review = useMemo(() => questionsToReview(questions, inClass.map((s) => ({ scores: s.attempt?.scores ?? {} }))), [questions, inClass]);
  const reviewKeys = useMemo(() => new Set(review.flatMap((q) => q.outcomes)), [review]);
  const student = inClass.find((s) => s.id === studentId);
  const gaps = useMemo(() => (student ? studentGaps(questions, student.attempt?.scores ?? {}, threshold) : []), [student, questions, threshold]);
  const nameOf = (id: string) => inClass.find((s) => s.id === id)?.name ?? '';

  const existing = (id: string, prior: boolean) => (remedy.data && detail && section ? actionsFor({ test_id: detail.application.id, section, outcome_id: id, prior }, remedy.data.actions).length : 0);
  const openAction = (d: (typeof diagnosis)[number]) => {
    if (!detail || !d.kind) return;
    const one = classDiagnosis(questions, inClass.map((s) => ({ id: s.id, scores: s.attempt?.scores ?? {} })), 101).find((x) => x.key === d.key);
    const gap = remedy.data?.gaps.find((g) => g.test_id === detail.application.id && g.section === section && g.outcome_id === d.id && g.prior === d.prior);
    const rates = new Map((gap?.students ?? []).map((s) => [s.id, s.rate]));
    setTarget({ test_id: detail.application.id, title: detail.application.title, subject: detail.application.subject, grade: detail.application.grade, section, outcome_id: d.id, prior: d.prior, number: d.number, text: d.text, rate: d.rate, kind: kindForGap(d.kind), teachers: gap?.teachers ?? [], threshold,
      students: inClass.filter((s) => one?.weak.includes(s.id)).map((s) => ({ id: s.id, name: s.name, rate: rates.get(s.id) ?? null, weak: d.weak.includes(s.id) })) });
  };
  const saveThreshold = async () => {
    const v = Number(draft);
    if (!Number.isInteger(v) || v < 1 || v > 100) { toast.error('اكتب حدًا صحيحًا بين ١ و١٠٠'); return; }
    const { error } = await supabase.rpc('set_diagnostic_threshold', { _value: v });
    if (error) { toast.error(arabicError(error.message, 'تعذر حفظ حد الإتقان')); return; }
    setThreshold(v); toast.success('حُفظ حد الإتقان');
  };

  if (failed) return <p role="alert" className="py-6 text-sm text-destructive">تعذر تحميل التشخيص. حدّث الصفحة.</p>;
  if (!rows) return <p role="status" className="py-6 text-sm">جارٍ تحميل التشخيص…</p>;
  const picker = <div className="grid gap-3 sm:grid-cols-2">
    <label className="block text-sm">الاختبار<select aria-label="اختبار التشخيص" value={testId} onChange={(e) => setTestId(e.target.value)} className={`${inp} mt-1`}><option value="">اختر الاختبار</option>{tests.map((t) => <option key={t.test_id} value={t.test_id}>{t.title} — {t.subject} — {gradeName(t.grade)}</option>)}</select></label>
    <label className="block text-sm">الفصل<select aria-label="فصل التشخيص" value={section} disabled={!detail} onChange={(e) => { setSection(e.target.value); setStudentId(''); }} className={`${inp} mt-1`}><option value="">كل فصول الاختبار</option>{classSections.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
  </div>;
  return <section aria-label="التشخيص" dir="rtl" className="space-y-4">
    <div><h2 className="font-display text-xl font-bold">التشخيص</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">نسبة إتقان الناتج = مجموع درجات الطلاب في أسئلته ÷ مجموع الدرجات المخصصة له. المستويان: متقن ({ar(threshold)}٪ فأكثر) وخلل (أقل من {ar(threshold)}٪). الدرجة غير المرصودة لا تُحسب.</p></div>
    <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:items-end">
      <label className="block text-sm">العام الدراسي<select aria-label="عام التشخيص" value={year} onChange={(e) => { setYear(Number(e.target.value)); setTestId(''); }} className={`${inp} mt-1`}>{[ACADEMIC_YEAR, ACADEMIC_YEAR - 1, ACADEMIC_YEAR - 2].map((y) => <option key={y} value={y}>{yearLabel(y)}</option>)}</select></label>
      {admin && <div className="flex flex-wrap items-end gap-2"><label className="block text-sm">حد الإتقان ٪ (إعداد المدير)<input aria-label="حد الإتقان" inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value)} className={`${inp} mt-1 w-28 tabular-nums`} /></label><Button variant="outline" disabled={draft === String(threshold)} onClick={() => void saveThreshold()}>حفظ الحد</Button></div>}
    </div>
    <div role="tablist" aria-label="مستوى التشخيص" className="flex flex-wrap gap-2">{([['school', 'المادة والصف والمدرسة'], ['class', 'الفصل'], ['student', 'الطالب'], ['remedy', 'العلاج والمتابعة']] as const).map(([v, label]) => <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} className={`rounded-full border px-4 py-1.5 text-sm font-bold ${view === v ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background'}`}>{label}</button>)}</div>
    {!all.length && <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لا توجد نتائج مرصودة في هذا العام بعد. يظهر التشخيص بعد رصد أي اختبار من «إنشاء اختبار» ← «تطبيق ورصد النتائج».</p>}

    {view === 'school' && all.length > 0 && <>
      <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
        <label className="block text-sm">المادة<select aria-label="مادة التشخيص" value={subject} onChange={(e) => { setSubject(e.target.value); setGrade(0); }} className={`${inp} mt-1`}><option value="">كل المواد (المدرسة)</option>{subjects.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
        <label className="block text-sm">الصف<select aria-label="صف التشخيص" value={grade || ''} onChange={(e) => setGrade(Number(e.target.value))} className={`${inp} mt-1`}><option value="">كل الصفوف</option>{grades.map((g) => <option key={g} value={g}>{gradeName(g)}</option>)}</select></label>
      </div>
      <div className="rounded-2xl border border-border bg-card p-4"><h3 className="font-bold">مقارنة الفصول</h3>
        <div className="mt-2 overflow-x-auto"><table aria-label="مقارنة الفصول" className="w-full border-collapse text-sm"><thead><tr>{['المادة', 'الصف', 'الفصل', 'الطلاب', 'نسبة الإتقان', 'المستوى'].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr></thead>
          <tbody>{sections.map((s) => <tr key={`${s.subject}${s.grade}${s.section}`} data-testid="section-row"><td className={td}>{s.subject}</td><td className={td}>{gradeName(s.grade)}</td><td className={td}>{s.section}</td><td className={`${td} tabular-nums`}>{ar(s.students)}</td><td className={`${td} font-bold tabular-nums`}>{pct(s.rate)}</td><td className={td}><Level rate={s.rate} threshold={threshold} /></td></tr>)}</tbody></table></div></div>
      <div className="rounded-2xl border border-border bg-card p-4"><h3 className="font-bold">أضعف النواتج ({ar(weakest.length)})</h3>
        {!weakest.length ? <p className="mt-2 text-sm text-muted-foreground">لا يوجد ناتج فيه خلل ضمن هذا النطاق.</p> : <div className="mt-2 overflow-x-auto"><table aria-label="أضعف النواتج" className="w-full border-collapse text-sm"><thead><tr>{['الناتج', 'المادة والصف', 'الفصول', 'نسبة الإتقان'].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr></thead>
          <tbody>{weakest.slice(0, 30).map((w, i) => <tr key={i} data-testid="weak-outcome"><td className={`${td} min-w-56`}><b>{w.number}</b> — {w.text}{w.prior && <span className="text-muted-foreground"> (كما دُرس في الصف السابق)</span>}</td><td className={td}>{w.subject} · {gradeName(w.grade)}</td><td className={`${td} tabular-nums`}>{ar(w.sections)}</td><td className={`${td} font-bold tabular-nums text-destructive`}>{pct(w.rate)}</td></tr>)}</tbody></table></div>}</div>
    </>}

    {(view === 'class' || view === 'student') && all.length > 0 && <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      {picker}
      {view === 'student' && detail && <label className="block text-sm">الطالب<select aria-label="طالب التشخيص" value={studentId} onChange={(e) => setStudentId(e.target.value)} className={`${inp} mt-1`}><option value="">اختر الطالب</option>{inClass.map((s) => <option key={s.id} value={s.id}>{s.name} — {s.section}</option>)}</select></label>}
      {detailFailed && <p role="alert" className="text-sm text-destructive">تعذر فتح نتائج الاختبار.</p>}
      {testId && !detail && !detailFailed && <p role="status" className="text-sm">جارٍ تحميل نتائج الاختبار…</p>}
    </div>}

    {view === 'class' && detail && <>
      <div className="rounded-2xl border border-border bg-card p-4"><h3 className="font-bold">نواتج الفصل من الأضعف إلى الأقوى — {ar(inClass.length)} طالبًا رُصدت درجاتهم</h3>
        <div className="mt-2 overflow-x-auto"><table aria-label="تشخيص الفصل" className="w-full border-collapse text-sm"><thead><tr>{['الناتج', 'نسبة الإتقان', 'المستوى', 'لم يتقنه', 'التصنيف والمقترح', 'العلاج'].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr></thead>
          <tbody>{diagnosis.map((d) => <tr key={d.key} data-testid="class-outcome"><td className={`${td} min-w-56`}><b>{d.number}</b> — {d.text}{d.prior && <span className="text-muted-foreground"> (كما دُرس في الصف السابق)</span>}{reviewKeys.has(d.key) && <span className="mt-1 block text-xs font-bold">فيه سؤال يحتاج مراجعة صياغة؛ تحقق قبل الحكم على الناتج.</span>}</td><td className={`${td} font-bold tabular-nums`}>{pct(d.rate)}</td><td className={td}><Level rate={d.rate} threshold={threshold} /></td>
            <td className={`${td} min-w-40 text-xs`}>{d.weak.length ? <><b className="tabular-nums">{ar(d.weak.length)} من {ar(d.measured)}</b>{d.weak.length <= 6 && <span className="block">{d.weak.map(nameOf).join('، ')}</span>}</> : '—'}</td>
            <td className={`${td} min-w-44 text-xs`}>{d.kind ? <><b>{GAP_KINDS[d.kind].label}</b><span className="block">المقترح: {d.suggestion}</span></> : 'لا خلل'}{d.cumulative && <span className="mt-1 block w-fit rounded-full border border-gold bg-gold/20 px-2 py-0.5 font-bold">{CUMULATIVE_LABEL}</span>}</td>
            <td className={`${td} min-w-36 text-xs`}>{!d.kind ? '—' : <>{existing(d.id, d.prior) > 0 && <span className="mb-1 block font-bold text-primary">{ar(existing(d.id, d.prior))} إجراء قائم</span>}{section ? <Button size="sm" variant="outline" onClick={() => openAction(d)}>إنشاء إجراء علاجي</Button> : <span className="text-muted-foreground">اختر الفصل لإنشاء إجراء علاجي</span>}</>}</td></tr>)}</tbody></table></div></div>
      <div className="rounded-2xl border border-border bg-card p-4"><h3 className="font-bold">أسئلة تحتاج مراجعة صياغة ({ar(review.length)})</h3>
        {!review.length ? <p className="mt-2 text-sm text-muted-foreground">لا يوجد سؤال أخطأ فيه أكثر من نصف الطلاب.</p> : <ul className="mt-2 space-y-2">{review.map((q) => <li key={q.id} data-testid="review-question" className="rounded-xl border border-gold bg-gold/20 p-3 text-sm leading-7"><b>السؤال {ar(q.index + 1)}:</b> {q.text}<span className="block text-xs">أخطأ فيه {ar(q.wrong)} من {ar(q.answered)} — يحتاج مراجعة صياغة، حتى لا يُحكم على الناتج بسبب سؤال ضعيف.</span></li>)}</ul>}</div>
    </>}

    {view === 'student' && detail && student && <div className="rounded-2xl border border-border bg-card p-4"><h3 className="font-bold">{student.name} — النواتج التي لم يتقنها ({ar(gaps.length)})</h3>
      {!gaps.length ? <p className="mt-2 text-sm text-muted-foreground">أتقن الطالب كل النواتج المرصودة له في هذا الاختبار.</p> : <ul aria-label="نواتج لم يتقنها الطالب" className="mt-2 space-y-2">{gaps.map((g) => <li key={g.key} data-testid="student-gap" className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-xl border border-border p-3 text-sm leading-7"><span className="min-w-0"><b>{g.number}</b> — {g.text}{g.prior && <span className="text-muted-foreground"> (كما دُرس في الصف السابق)</span>}</span><b className="tabular-nums text-destructive">{pct(g.rate)}</b></li>)}</ul>}</div>}
    {view === 'remedy' && (remedy.failed ? <p role="alert" className="text-sm text-destructive">تعذر تحميل العلاج والمتابعة. حدّث الصفحة.</p> : !remedy.data ? <p role="status" className="text-sm">جارٍ تحميل العلاج والمتابعة…</p> : <RemedyView data={remedy.data} reload={remedy.reload} onOpenTests={onOpenTests} />)}
    {target && <ActionDialog target={target} onClose={() => setTarget(null)} onSaved={() => void remedy.reload()} />}
  </section>;
}
