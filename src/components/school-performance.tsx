import { ServiceTile } from "@/components/record-presentation";
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowRight, ArrowUpLeft, BookOpen, CheckCircle2, ClipboardCheck, Crown, FlaskConical, GraduationCap, HeartHandshake, HeartPulse, Loader2, Save, ShieldCheck, Sparkles, Users, UserCog } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { MyPerformance, PerformanceManager } from './teacher-performance';
import { schoolPerformanceQuery } from '@/lib/school-performance-data';
import { saveSchoolPerformance } from '@/lib/school-performance.functions';
import { eligibleSchoolModel, SCHOOL_MODELS, SCHOOL_PERFORMANCE_SOURCE, SCHOOL_PERFORMANCE_SOURCE_LABEL, schoolWeightedScore, type SchoolModelId, type SchoolPerson, type SchoolReview } from '@/lib/school-performance';
import { PERIODS, SCALE } from '@/lib/teacher-performance';
import { ar } from '@/lib/schedule-utils';
import { supportingStaff } from '@/lib/staff-performance';

const roles = [
  { id: 'teacher', title: 'إدارة أداء المعلم', detail: 'التقييم والزيارات وخطط التطوير', icon: GraduationCap },
  { id: 'deputy', title: 'إدارة أداء الوكيل', detail: 'وكيل الشؤون التعليمية والمدرسية والطلاب', icon: ShieldCheck },
  { id: 'counselor', title: 'إدارة أداء الموجه الطلابي', detail: 'التوجيه والدعم والسلوك والمواظبة', icon: HeartHandshake },
  { id: 'activity', title: 'إدارة أداء رائد النشاط', detail: 'النشاط الطلابي والبرامج والمشاركة', icon: Sparkles },
  { id: 'health', title: 'إدارة أداء الموجه الصحي', detail: 'البرامج الصحية والبيئة المدرسية', icon: HeartPulse },
  { id: 'lab', title: 'إدارة أداء محضر المختبر', detail: 'المختبر والتجارب والسلامة', icon: FlaskConical },
  { id: 'resources', title: 'إدارة أداء أمين مصادر التعلم', detail: 'مصادر التعلم والتجهيزات', icon: BookOpen },
  { id: 'principal', title: 'أداء مدير المدرسة', detail: 'النموذج المرجعي لتقييم المدير', icon: Crown },
  { id: 'kindergarten', title: 'أداء معلمة رياض الأطفال', detail: 'التطور النمائي والتعلم', icon: Users },
  { id: 'staff', title: 'أداء الهيئة الإدارية', detail: 'المساعد الإداري والسكرتير وبقية المسميات', icon: UserCog },
] as const;
type RoleId = typeof roles[number]['id'];
const input = 'w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm';
const modelFor = (role: RoleId): SchoolModelId | null => role === 'activity' ? 'teacher_activity' : role === 'health' ? 'teacher_health' : role === 'teacher' || role === 'staff' || role === 'resources' ? null : role;

export function SchoolPerformanceHub({ userId, isTeacher, teachers = [] }: { userId: string; isTeacher: boolean; teachers?: { id: string; full_name: string }[] }) {
  const { data } = useSuspenseQuery(schoolPerformanceQuery(userId));
  const [selected, setSelected] = useState<RoleId | null>(null);
  const people = data.people as SchoolPerson[];
  const reviews = data.reviews as unknown as SchoolReview[];
  const visible = roles.filter(role => {
    if (data.isAdmin) return true;
    if (role.id === 'teacher') return isTeacher;
    if (role.id === 'staff') return people.some(p => supportingStaff(p.job_title));
    if (role.id === 'activity') return people.some(p => /رائد.*نشاط|نشاط طلابي|النشاط الطلابي/.test(p.job_title));
    if (role.id === 'resources') return people.some(p => /مصادر التعلم/.test(p.job_title));
    const model = modelFor(role.id);
    return model !== null && people.some(p => eligibleSchoolModel(p, model));
  });
  const role = visible.find(r => r.id === selected);
  if (role) {
    const model = modelFor(role.id);
    return <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3"><Button variant="outline" onClick={() => setSelected(null)}><ArrowRight />جميع المسميات</Button><role.icon className="h-6 w-6 text-gold" /><h2 className="font-display text-xl font-bold">{role.title}</h2></div>
      {role.id === 'teacher' ? data.isAdmin ? <PerformanceManager teachers={teachers} /> : <MyPerformance />
        : role.id === 'staff' ? <Button asChild><Link to="/staff-performance">فتح الأهداف والجدارات<ArrowUpLeft /></Link></Button>
        : role.id === 'resources' ? <PendingModel />
        : model ? <>
          {role.id === 'activity' && <p className="border-s-4 border-gold bg-muted p-3 text-sm leading-7">النموذج المتاح في هذا الدليل: «معلم مسند له نشاط طلابي». لا يُطبّق تلقائيًا على رائد النشاط المتفرغ؛ نموذجه المستقل بانتظار التوثيق.</p>}
          {role.id === 'health' && <p className="border-s-4 border-gold bg-muted p-3 text-sm leading-7">هذا النموذج خاص بمعلم مسند له توجيه صحي، وليس نموذجًا عامًا لكل وظيفة صحية.</p>}
          <RoleEvaluation key={model} userId={userId} modelId={model} people={people.filter(p => eligibleSchoolModel(p, model))} reviews={reviews.filter(r => r.model === model)} isAdmin={data.isAdmin} />
        </> : null}
    </div>;
  }
  return <section aria-label="مسميات الأداء الوظيفي" className="space-y-5">
    <div className="flex items-center gap-3"><ClipboardCheck className="h-6 w-6 text-gold" /><h2 className="font-display text-xl font-bold">إدارة الأداء حسب الوظيفة</h2></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{visible.map(r => r.id === 'staff' ? <ServiceTile asChild legacy key={r.id}><Button key={r.id} asChild variant="ghost" className="section-nav-card h-auto min-h-28 justify-start whitespace-normal p-4 text-start"><Link to="/staff-performance">
      <span className="section-nav-glyph shrink-0"><r.icon className="h-6 w-6" /></span>
      <span className="min-w-0 flex-1"><span className="block text-base font-extrabold leading-7">{r.title}</span><span className="mt-1 block text-xs font-normal leading-6 text-muted-foreground">{r.detail}</span></span><ArrowUpLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link></Button></ServiceTile> : <ServiceTile asChild legacy key={r.id}><Button key={r.id} variant="ghost" className="section-nav-card h-auto min-h-28 justify-start whitespace-normal p-4 text-start" onClick={() => setSelected(r.id)}>
      <span className="section-nav-glyph shrink-0"><r.icon className="h-6 w-6" /></span>
      <span className="min-w-0 flex-1"><span className="block text-base font-extrabold leading-7">{r.title}</span><span className="mt-1 block text-xs font-normal leading-6 text-muted-foreground">{r.detail}</span></span><ArrowUpLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Button></ServiceTile>)}</div>
    {!visible.length && <p className="text-sm text-muted-foreground">لا يوجد مسمى وظيفي مرتبط بحسابك في بيانات المنصة.</p>}
  </section>;
}
function PendingModel() { return <p className="border-s-4 border-gold bg-muted p-4 text-sm leading-7">بانتظار نموذج تقييم موثق لهذا المسمى؛ لم تُضف بنود أو أوزان افتراضية.</p>; }

function RoleEvaluation({ userId, modelId, people, reviews, isAdmin }: { userId: string; modelId: SchoolModelId; people: SchoolPerson[]; reviews: SchoolReview[]; isAdmin: boolean }) {
  const [personKey, setPersonKey] = useState(isAdmin ? '' : people[0]?.person_key ?? '');
  const [year, setYear] = useState('1448');
  const [period, setPeriod] = useState<'midterm' | 'final'>('midterm');
  const model = SCHOOL_MODELS[modelId];
  const review = reviews.find(r => r.person_key === personKey && r.academic_year === year && r.period === period);
  const reference = modelId === 'principal';
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4"><div><h3 className="font-bold">نموذج {model.title}</h3><a className="mt-1 block text-xs leading-6 text-primary underline" href={`${SCHOOL_PERFORMANCE_SOURCE}#page=${model.page}`} target="_blank" rel="noreferrer">{SCHOOL_PERFORMANCE_SOURCE_LABEL} · صفحة {ar(model.page)}</a></div><span className="text-xs text-muted-foreground">مجموع الأوزان ١٠٠٪ · سلم التقييم ١–٥</span></div>
    {reference && <p className="border-s-4 border-gold bg-muted p-3 text-sm leading-7">نموذج مرجعي فقط؛ اعتماد تقييم مدير المدرسة من اختصاص الجهة المخولة، وليس اعتمادًا ذاتيًا داخل المنصة.</p>}
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="space-y-2 text-xs font-bold">المنسوب<select aria-label="المنسوب" value={personKey} onChange={e => setPersonKey(e.target.value)} className={input}><option value="">اختر الاسم</option>{people.map(p => <option key={p.person_key} value={p.person_key}>{p.full_name}</option>)}</select></label>
      <label className="space-y-2 text-xs font-bold">العام الدراسي<select aria-label="العام الدراسي للأداء" value={year} onChange={e => setYear(e.target.value)} className={input}>{['1448', '1447', '1446'].map(y => <option key={y} value={y}>{ar(Number(y))}هـ</option>)}</select></label>
      <label className="space-y-2 text-xs font-bold">الفترة<select aria-label="فترة الأداء" value={period} onChange={e => setPeriod(e.target.value as 'midterm' | 'final')} className={input}>{Object.entries(PERIODS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
    </div>
    {!people.length && <p className="text-sm text-muted-foreground">لا يوجد منسوب مرتبط بهذا النموذج في البيانات الحالية.</p>}
    {!isAdmin && personKey && !review && <p className="text-sm text-muted-foreground">لا يوجد تقييم معتمد لك في هذه الفترة.</p>}
    {(isAdmin || review) && <SchoolReviewEditor key={`${personKey}-${year}-${period}-${review?.updated_at ?? 'new'}`} userId={userId} modelId={modelId} personKey={personKey} year={year} period={period} review={review} canEdit={isAdmin && !reference && !!personKey} />}
  </div>;
}
function SchoolReviewEditor({ userId, modelId, personKey, year, period, review, canEdit }: { userId: string; modelId: SchoolModelId; personKey: string; year: string; period: 'midterm' | 'final'; review: SchoolReview | undefined; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const save = useServerFn(saveSchoolPerformance);
  const model = SCHOOL_MODELS[modelId];
  const elements = review?.elements ?? model.elements;
  const [scores, setScores] = useState<Record<string, number>>(review?.scores ?? {});
  const [notes, setNotes] = useState<Record<string, string>>(review?.notes ?? {});
  const [text, setText] = useState({ strengths: review?.strengths ?? '', improvements: review?.improvements ?? '', feedback: review?.feedback ?? '' });
  const [busy, setBusy] = useState(false);
  const score = schoolWeightedScore(elements, scores);
  const store = async (status: 'draft' | 'approved') => {
    if (!canEdit || modelId === 'principal') return;
    setBusy(true);
    try {
      await save({ data: { personKey, model: modelId, academicYear: year, period, scores, notes, ...text, status, expected: review?.updated_at ?? null } });
      await queryClient.invalidateQueries({ queryKey: schoolPerformanceQuery(userId).queryKey });
      toast.success(status === 'approved' ? 'اعتُمد التقييم وأصبح ظاهرًا لصاحب الحساب' : 'حُفظت مسودة التقييم');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'تعذر حفظ التقييم'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3 border-y border-border py-3 text-sm"><CheckCircle2 className="h-5 w-5 text-primary" /><b>{review?.status === 'approved' ? 'معتمد' : 'مسودة'}</b><span className="text-muted-foreground">{ar(elements.filter(e => scores[e.id] !== undefined).length)} / {ar(elements.length)} بندًا</span><span className="ms-auto font-bold text-primary">التقدير الموزون: {score === null ? 'غير مكتمل' : `${score.toLocaleString('ar-SA')} / ٥`}</span></div>
    <div className="space-y-0 divide-y divide-border">{elements.map((e, index) => <div key={e.id} className="grid gap-3 py-4 sm:grid-cols-[1fr_160px]">
      <div><div className="flex items-start gap-2"><span className="text-sm font-bold text-gold">{ar(index + 1)}.</span><h4 className="text-sm font-bold leading-7">{e.name}<span className="ms-2 text-xs text-muted-foreground">{ar(e.weight)}٪</span></h4></div><textarea aria-label={`شواهد وملاحظات البند ${index + 1}`} disabled={!canEdit || busy} value={notes[e.id] ?? ''} onChange={event => setNotes({ ...notes, [e.id]: event.target.value })} placeholder="الشواهد والملاحظات" rows={2} className={`${input} mt-2 disabled:opacity-80`} /></div>
      <select aria-label={`درجة البند ${index + 1}`} disabled={!canEdit || busy} value={scores[e.id] ?? ''} onChange={event => { const next = { ...scores }; if (event.target.value) next[e.id] = Number(event.target.value); else delete next[e.id]; setScores(next); }} className={`${input} h-11`}><option value="">لم يرصد</option>{SCALE.map(s => <option key={s.value} value={s.value}>{ar(s.value)} · {s.label}</option>)}</select>
    </div>)}</div>
    <div className="grid gap-3 sm:grid-cols-3">{([['strengths', 'مواطن القوة'], ['improvements', 'فرص التحسين'], ['feedback', 'التغذية الراجعة']] as const).map(([key, label]) => <label key={key} className="space-y-2 text-xs font-bold">{label}<textarea aria-label={label} disabled={!canEdit || busy} rows={3} className={input} value={text[key]} onChange={event => setText({ ...text, [key]: event.target.value })} /></label>)}</div>
    {canEdit && <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => void store('draft')} variant="outline">{busy ? <Loader2 className="animate-spin" /> : <Save />}حفظ المسودة</Button><Button disabled={busy || score === null} onClick={() => void store('approved')}><CheckCircle2 />اعتماد التقييم</Button>{review?.status === 'approved' && <Button variant="outline" disabled={busy} onClick={() => { if (confirm('إعادة التقييم إلى مسودة وإخفاؤه عن صاحب الحساب؟')) void store('draft'); }}>إعادة إلى مسودة</Button>}</div>}
  </div>;
}