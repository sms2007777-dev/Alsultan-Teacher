import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowRight, ClipboardList, Loader2, Plus, Printer, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { printPage } from '@/lib/print';
import { gradeDisplay } from '@/lib/grade-order';
import type { AnalysisLike } from '@/lib/results-progress';
import { buildNeedGroups, buildRemedialNeedGroups, buildSupportNeedGroups, filterNeedGroups, needPrintRows, DECISIONS, NEED_LABELS, type NeedGroup, type NeedKind, type NeedsData } from '@/lib/session-needs';

type Saved = { id: string; title: string; academic_year: string; term: string; data: NeedsData; updated_at: string };
type GuidanceMember = { id: string; person_name: string; member_role: string };
const guidanceRoles: Record<string, string> = { chair: 'رئيس اللجنة', rapporteur: 'المقرر', member: 'عضو' };
const input = 'w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground';
const emptyData = (): NeedsData => ({ sourceIds: [], gap: 5, groups: [] });
export function SessionNeeds({ list, onBack }: { list: AnalysisLike[]; onBack: () => void }) {
  const [saved, setSaved] = useState<Saved[]>([]);
  const [id, setId] = useState<string | null>(null);
  const [version, setVersion] = useState('');
  const [title, setTitle] = useState('حصر الاحتياج للحصص العلاجية والإثرائية');
  const [year, setYear] = useState('1448هـ');
  const [term, setTerm] = useState('');
  const [data, setData] = useState<NeedsData>(emptyData);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<NeedKind | 'all'>('remedial');
  const [printMode, setPrintMode] = useState<'committee' | 'referral' | 'assignment'>('committee');
  const [teachers, setTeachers] = useState<{ id: string; full_name: string }[]>([]);
  const [teacherError, setTeacherError] = useState(false);
  const [guidanceMembers, setGuidanceMembers] = useState<GuidanceMember[]>([]);
  const [printing, setPrinting] = useState(false);
  const [search, setSearch] = useState('');
  const [preview, setPreview] = useState(false);
  const [manual, setManual] = useState<Record<string, string>>({});
  const load = async (initial = false) => {
    const { data: rows, error } = await supabase.from('result_session_needs').select('*').order('created_at', { ascending: false });
    if (error) toast.error('تعذّر تحميل الحصر المحفوظ');
    else {
      const records = (rows ?? []).map(r => ({ ...r, data: r.data as unknown as NeedsData }));
      setSaved(records);
      const latest = records.find(r => r.academic_year === year && r.term === term);
      if (initial && latest) { setId(latest.id); setVersion(latest.updated_at); setTitle(latest.title); setData(latest.data); }
    }
    setLoaded(true);
  };
  useEffect(() => { void load(true); void supabase.from('teachers').select('id,full_name').order('full_name').then(({ data: roster, error }) => { setTeacherError(!!error); setTeachers(roster ?? []); }); }, []);
  const change = (next: NeedsData) => { setData(next); setDirty(true); };
  const patch = (groupId: string, values: Partial<NeedGroup>) => change({ ...effectiveData, groups: effectiveData.groups.map(g => g.id === groupId ? { ...g, ...values } : g) });
  const safeLeave = () => !dirty || confirm('يوجد تعديل غير محفوظ؛ هل تريد تركه؟');
  const sources = list.filter(a => (!a.wizard?.info?.year || a.wizard.info.year === year) && (!term || a.wizard?.info?.term === term));
  const effectiveData = useMemo(() => ({ ...data, groups: [...data.groups.filter(g => g.kind === 'enrichment'), ...buildRemedialNeedGroups(sources, data.groups), ...buildSupportNeedGroups(sources, data.groups)] }), [data, list, year, term]);
  const groups = useMemo(() => filterNeedGroups(effectiveData.groups, filter, search), [effectiveData.groups, filter, search]);
  const terms = [...new Set(list.map(a => String(a.wizard?.info?.term ?? '')).filter(Boolean))];
  const years = [...new Set(['1448هـ', '1447هـ', '1446هـ', ...list.map(a => String(a.wizard?.info?.year ?? '')).filter(Boolean)])];
  const selectedGroups = groups.filter(g => g.students.some(s => s.included));
  const typeTitle = filter === 'all' ? 'الحصص العلاجية والإثرائية والدعم' : filter === 'support' ? 'حصص الدعم' : filter === 'remedial' ? 'الحصص العلاجية' : 'الحصص الإثرائية';
  const printTitle = filter === 'all' ? title : filter === 'remedial' ? 'حصر الاحتياج للحصص العلاجية فقط' : filter === 'enrichment' ? 'حصر الاحتياج للحصص الإثرائية فقط' : 'حصر الاحتياج لحصص الدعم فقط';
  const printReport = async (mode: 'committee' | 'referral' | 'assignment') => {
    if (dirty && !confirm('ستطبع التعديلات الحالية غير المحفوظة؛ هل تريد المتابعة؟')) return;
    if (mode === 'assignment') { flushSync(() => setPrintMode(mode)); printPage(); return; }
    setPrinting(true);
    const { data: roster, error } = await supabase.from('committee_cycle_members').select('id, person_name, member_role, committee_cycles!inner(committee_code, active, academic_year)').eq('committee_cycles.committee_code', 'guidance').eq('committee_cycles.active', true).order('created_at');
    const latest = Math.max(0, ...(roster ?? []).map(m => m.committee_cycles.academic_year));
    const members = (roster ?? []).filter(m => m.committee_cycles.academic_year === latest).map(m => ({ id: m.id, person_name: m.person_name, member_role: m.member_role }));
    setPrinting(false);
    if (error) { toast.error('تعذّر تحميل أعضاء لجنة التوجيه والإرشاد؛ أعد المحاولة قبل الطباعة'); return; }
    const ranks: Record<string, number> = { chair: 0, rapporteur: 1, member: 2 };
    const rank = (role: string) => ranks[role] ?? 3;
    flushSync(() => { setPrintMode(mode); setGuidanceMembers([...(members ?? [])].sort((a, b) => rank(a.member_role) - rank(b.member_role))); });
    printPage();
  };
  const save = async () => {
    if (!title.trim() || !effectiveData.groups.length) { toast.error('أدخل عنوانًا وأنشئ الحصر أولًا'); return; }
    if (effectiveData.groups.some(g => !Number.isInteger(g.sessions) || g.sessions < 0 || !Number.isInteger(g.weeks) || g.weeks < 0)) { toast.error('عدد الحصص والأسابيع يجب أن يكون عددًا صحيحًا غير سالب'); return; }
    setBusy(true);
    const row = { title: title.trim(), academic_year: year, term, data: JSON.parse(JSON.stringify(effectiveData)) };
    const result = id
      ? await supabase.from('result_session_needs').update(row).eq('id', id).eq('updated_at', version).select().maybeSingle()
      : await supabase.from('result_session_needs').insert(row).select().single();
    setBusy(false);
    if (result.error || !result.data) { toast.error(result.error ? `تعذّر الحفظ؛ بقيت تعديلاتك في الشاشة: ${result.error.message}` : 'تغيّر الحصر من جهاز آخر؛ أعد فتح النسخة المحفوظة قبل التعديل'); return; }
    setId(result.data.id); setVersion(result.data.updated_at); setDirty(false); void load(); toast.success('حُفظ الحصر والحصص ومدة التنفيذ');
  };
  const open = (r: Saved) => { if (!safeLeave()) return; setId(r.id); setVersion(r.updated_at); setTitle(r.title); setYear(r.academic_year); setTerm(r.term); setData(r.data); setDirty(false); setPreview(false); };
  const reset = () => { if (!safeLeave()) return; setId(null); setVersion(''); setTitle('حصر الاحتياج للحصص العلاجية والإثرائية'); setData(emptyData()); setDirty(false); setPreview(false); };
  return <div className="space-y-5">
    <style>{`.needs-print{display:none}@media print{@page{size:A4 portrait;margin:10mm}body:has(.needs-root) header,body:has(.needs-root) .needs-screen,body:has(.needs-root) .ra-quick{display:none!important}.needs-print{display:block!important}.needs-root{padding:0!important}.needs-print table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px;line-height:1.35}.needs-print td,.needs-print th{border:1px solid var(--border);padding:3px 4px;overflow-wrap:anywhere;vertical-align:top}.needs-print tr{break-inside:avoid}.needs-print thead{display:table-header-group}.needs-print .ph-hint{display:none}.needs-print .needs-decision{height:13mm}.needs-print .needs-signatures{margin-top:5mm;break-inside:avoid;page-break-inside:avoid}.needs-print .needs-signatures h2{break-after:avoid}.needs-print .needs-signatures table{break-inside:avoid;page-break-inside:avoid}.needs-print .needs-signatures td{height:9mm;vertical-align:middle}}`}</style>
    <div className="needs-root">
      <div className="needs-screen space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-extrabold text-primary">احتياج الحصص العلاجية والإثرائية</h1><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => { if (safeLeave()) onBack(); }}><ArrowRight />رجوع</Button><Button variant="outline" onClick={reset}><Plus />حصر جديد</Button><Button disabled={!loaded || busy || !effectiveData.groups.length} onClick={() => void save()}>{busy ? <Loader2 className="animate-spin" /> : <Save />}حفظ الحصر</Button></div></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-bold">عنوان الحصر<input className={input} value={title} onChange={e => { setTitle(e.target.value); setDirty(true); }} /></label>
          <label className="text-sm font-bold">العام الدراسي<select className={input} value={year} onChange={e => { if (!safeLeave()) return; setId(null); setVersion(''); setData(emptyData()); setDirty(false); setPreview(false); setYear(e.target.value); }} >{years.map(y => <option key={y}>{y}</option>)}</select></label>
          <label className="text-sm font-bold">الفصل الدراسي<select className={input} value={term} onChange={e => { if (data.groups.length && !confirm('تغيير الفصل يبدأ حصرًا جديدًا؛ هل تريد المتابعة؟')) return; if (!safeLeave()) return; setTerm(e.target.value); setId(null); setData(emptyData()); setDirty(false); }}><option value="">جميع الفصول الدراسية</option>{terms.map(t => <option key={t}>{t}</option>)}</select></label>
        </div>
        <div role="group" aria-label="طريقة الحصر" className="flex flex-wrap gap-2 border-b border-border pb-3">
          {([{ kind: 'remedial', label: 'الحصص العلاجية' }, { kind: 'support', label: 'حصص الدعم' }, { kind: 'enrichment', label: 'الحصص الإثرائية' }] as const).map(({ kind, label }) => <Button key={kind} variant={filter === kind ? 'default' : 'outline'} aria-pressed={filter === kind} onClick={() => { setFilter(kind); setSearch(''); }}><ClipboardList />{label}</Button>)}
        </div>
        {filter === 'enrichment' && <details className="border-y border-border py-3" open={!data.groups.length}><summary className="cursor-pointer font-bold text-primary">النتائج المعتمدة للحصر ({data.sourceIds.length})</summary><div className="mt-3 flex flex-wrap items-end gap-3">{filter === 'enrichment' && <label className="text-sm">أقصى نقص درجات للترشيح الإثرائي<input aria-label="أقصى نقص درجات للترشيح الإثرائي" className={input} type="number" min="0" value={data.gap} onChange={e => change({ ...data, gap: Math.max(0, Number(e.target.value)) })} /></label>}<Button variant="outline" onClick={() => change({ ...data, sourceIds: sources.flatMap(a => a.id ? [a.id] : []) })}>تحديد جميع النتائج</Button><Button variant="outline" onClick={() => change({ ...data, sourceIds: [] })}>إلغاء التحديد</Button></div>
          <div className="mt-3 grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">{sources.map(a => <label key={a.id} className="flex items-start gap-2 border-b border-border py-2 text-sm"><input type="checkbox" checked={data.sourceIds.includes(a.id ?? '')} onChange={e => { if (!a.id) return; change({ ...data, sourceIds: e.target.checked ? [...data.sourceIds, a.id] : data.sourceIds.filter(x => x !== a.id) }); }} /><span>{a.title}<span className="block text-xs text-muted-foreground">{gradeDisplay(a.grade)} · {a.section} · {a.wizard?.info?.teacher || '—'}</span></span></label>)}</div>
          {!sources.length && <p className="py-3 text-muted-foreground">لا توجد نتائج محفوظة لهذه الفترة.</p>}
          <Button className="mt-3" disabled={!data.sourceIds.length} onClick={() => { if (data.groups.length && !confirm('إعادة الحصر تستبدل توصيات وقرارات هذه المسودة؛ النسخة المحفوظة لا تتغير حتى الحفظ. هل تريد المتابعة؟')) return; const built = buildNeedGroups(list.filter(a => data.sourceIds.includes(a.id ?? '')), data.gap); change({ ...data, groups: built }); if (!built.length) toast.info('لا توجد حالات وفق النتائج والمعيار المحددين'); }}><ClipboardList />إنشاء الحصر من النتائج المحددة</Button>
        </details>}
        <div className="border-b border-border pb-4"><span className="text-sm text-muted-foreground">{NEED_LABELS[filter as NeedKind]}</span><b className="block text-2xl text-primary">{effectiveData.groups.filter(g => g.kind === filter).reduce((n, g) => n + g.students.filter(s => s.included).length, 0)}</b></div>
        <div className="flex flex-wrap items-center gap-3"><input aria-label="بحث في الاحتياج" className={`${input} sm:max-w-xs`} placeholder="المادة، الفصل، المعلم أو الطالب" value={search} onChange={e => setSearch(e.target.value)} /><Button variant="outline" disabled={!selectedGroups.length} onClick={() => setPreview(!preview)}>{preview ? 'إغلاق عرض اللجنة' : 'عرض اللجنة'}</Button><Button variant="outline" disabled={printing || !selectedGroups.length} onClick={() => void printReport('committee')}>{printing ? <Loader2 className="animate-spin" /> : <Printer />}طباعة تقرير اللجنة</Button><Button variant="outline" disabled={printing || !selectedGroups.length} onClick={() => void printReport('referral')}><Printer />طباعة إحالة للموجه الطلابي</Button>{filter === 'remedial' && <Button variant="outline" disabled={printing || !selectedGroups.length} onClick={() => void printReport('assignment')}><Printer />طباعة تكليف الحصص العلاجية والتوقيع</Button>}</div>
        {preview ? <div className="overflow-x-auto"><CommitteeTable groups={selectedGroups} /></div> : <div className="space-y-4">{groups.map(g => <section key={g.id} className="rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap justify-between gap-2"><h2 className="font-bold text-primary">{g.subject} · {gradeDisplay(g.grade)} · {g.section} — {NEED_LABELS[g.kind]}</h2><span className="text-sm text-muted-foreground">{g.students.filter(s => s.included).length} طلاب · {DECISIONS[g.decision]}</span></div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{g.students.map((s, i) => <label key={`${s.name}-${i}`} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.included} onChange={e => patch(g.id, { students: g.students.map((st, j) => j === i ? { ...st, included: e.target.checked } : st) })} /><span className="min-w-0 break-words">{s.name} <span className="text-muted-foreground">({s.score ?? 'يدوي'} / {s.max})</span></span></label>)}</div>
          {filter === 'enrichment' && <div className="mt-3 flex gap-2"><input aria-label={`إضافة طالب ${g.subject} ${g.section} ${NEED_LABELS[g.kind]}`} className={input} placeholder="اسم طالب للترشيح اليدوي" value={manual[g.id] ?? ''} onChange={e => setManual({ ...manual, [g.id]: e.target.value })} /><Button variant="outline" size="icon" aria-label={`تأكيد إضافة طالب ${g.subject} ${g.section} ${NEED_LABELS[g.kind]}`} onClick={() => { const name = (manual[g.id] ?? '').trim(); if (!name || g.students.some(s => s.name === name)) { toast.error('أدخل اسمًا غير مكرر في المجموعة'); return; } patch(g.id, { students: [...g.students, { name, score: null, max: g.students[0]?.max ?? 100, sourceId: '', included: true }] }); setManual({ ...manual, [g.id]: '' }); }}><Plus /></Button></div>}
          <div className="mt-4 grid gap-3 sm:grid-cols-3"><label className="text-sm">المعلم المقترح<select className={input} value={g.teacher} onChange={e => patch(g.id, { teacher: e.target.value })}><option value="">اختر المعلم</option>{g.teacher && !teachers.some(t => t.full_name === g.teacher) && <option value={g.teacher}>{g.teacher}</option>}{teachers.map(t => <option key={t.id} value={t.full_name}>{t.full_name}</option>)}</select>{teacherError && <span role="alert" className="text-xs text-destructive">تعذر تحميل قائمة المعلمين؛ أعد فتح الحصر.</span>}</label><label className="text-sm">الحصص أسبوعيًا<input className={input} type="number" min="0" step="1" value={g.sessions} onChange={e => patch(g.id, { sessions: Math.max(0, Math.floor(Number(e.target.value))) })} /></label><label className="text-sm">مدة التنفيذ بالأسابيع<input className={input} type="number" min="0" step="1" value={g.weeks} onChange={e => patch(g.id, { weeks: Math.max(0, Math.floor(Number(e.target.value))) })} /></label><label className="text-sm sm:col-span-2">المهارات المستهدفة<textarea className={input} rows={2} value={g.skills} onChange={e => patch(g.id, { skills: e.target.value })} /></label><label className="text-sm">مبرر الحصص<textarea className={input} rows={2} value={g.reason} onChange={e => patch(g.id, { reason: e.target.value })} /></label><label className="text-sm">قرار لجنة التوجيه<textarea className={input} value="" readOnly aria-label="قرار اللجنة للكتابة اليدوية" rows={2} /></label><label className="text-sm sm:col-span-2">ملاحظات اللجنة<textarea className={input} value={g.committeeNotes} onChange={e => patch(g.id, { committeeNotes: e.target.value })} /></label></div>
        </section>)}{!groups.length && <p className="py-5 text-center text-muted-foreground">لا توجد مجموعات مطابقة.</p>}</div>}
        <section className="border-t border-border pt-4"><h2 className="mb-3 font-bold text-primary">الحصر المحفوظ</h2>{!loaded ? <Loader2 className="animate-spin" /> : saved.length ? saved.map(r => <div key={r.id} className="flex items-center justify-between gap-3 border-b border-border py-3"><Button variant="link" className="h-auto min-w-0 whitespace-normal text-right" onClick={() => open(r)}>{r.title} — {r.academic_year} {r.term}</Button><Button variant="ghost" size="icon" aria-label={`حذف ${r.title}`} onClick={async () => { if (!confirm('حذف هذا الحصر وقراراته؟ نتائج الطلاب لا تتأثر.')) return; const { error } = await supabase.from('result_session_needs').delete().eq('id', r.id).eq('updated_at', r.updated_at).select().single(); if (error) { toast.error('تعذّر الحذف أو تغيّر الحصر؛ أعد تحميله'); return; } if (id === r.id) { setId(null); setData(emptyData()); setDirty(false); } void load(); }}><Trash2 /></Button></div>) : <p className="text-sm text-muted-foreground">لا يوجد حصر محفوظ بعد.</p>}</section>
      </div>
      <div className="needs-print"><PrintHeader title={printMode === 'assignment' ? 'تكليف تنفيذ الحصص العلاجية' : printTitle} sub={`${year} — ${term || 'جميع الفصول الدراسية'}`} />{printMode === 'referral' && <div className="mb-3 space-y-2 text-sm"><p>المكرم الموجه الطلابي، السلام عليكم ورحمة الله وبركاته.</p><p>نحيل إليكم حصر الطلاب المرشحين لـ{typeTitle} الوارد أدناه، لدراسة احتياجهم والتنسيق مع معلمي المواد وعرض التوصيات على لجنة التوجيه والإرشاد ومتابعة ما يتم إقراره.</p></div>}<>{printMode === 'assignment' ? <AssignmentPrintTable groups={selectedGroups.filter(g => g.kind === 'remedial')} /> : <StudentNeedsPrintTable groups={selectedGroups} />}</>{printMode !== 'assignment' && <div className="needs-signatures"><h2 className="mb-2 text-sm font-bold">أعضاء لجنة التوجيه والإرشاد</h2><table><thead><tr><th>الاسم</th><th>الصفة</th><th>التوقيع</th></tr></thead><tbody>{guidanceMembers.length ? guidanceMembers.map(m => <tr key={m.id}><td>{m.person_name}</td><td>{guidanceRoles[m.member_role] ?? m.member_role}</td><td /></tr>) : <tr><td colSpan={3}>لا يوجد أعضاء مسجلون في لجنة التوجيه والإرشاد.</td></tr>}</tbody></table></div>}</div>
    </div>
  </div>;
}

function StudentNeedsPrintTable({ groups }: { groups: NeedGroup[] }) {
  return <table className="needs-students"><colgroup><col width="19%" /><col width="11%" /><col width="12%" /><col width="18%" /><col width="21%" /><col width="19%" /></colgroup><thead><tr><th>اسم الطالب</th><th>المادة</th><th>الصف</th><th>توصية الحصص</th><th>المهارات والمبررات</th><th>قرار اللجنة</th></tr></thead><tbody>{needPrintRows(groups).map(({ group: g, student: s, decision }, i) => <tr key={`${g.id}-${i}`}><td>{s.name}</td><td>{g.subject}</td><td>{gradeDisplay(g.grade)}<br />{g.section}</td><td>{g.sessions ? `${g.sessions} حصص أسبوعيًا` : 'لم تحدد الحصص'}<br />{g.weeks ? `${g.weeks} أسابيع` : 'لم تحدد المدة'}</td><td className="whitespace-pre-wrap">{g.skills || '—'}<br />{g.reason || '—'}</td><td className="needs-decision">{decision}</td></tr>)}</tbody></table>;
}

function CommitteeTable({ groups, referral = false }: { groups: NeedGroup[]; referral?: boolean }) {
  const rows = groups.flatMap(g => {
    const students = g.students.filter(s => s.included);
    return Array.from({ length: Math.ceil(students.length / 8) }, (_, i) => ({ group: g, students: students.slice(i * 8, (i + 1) * 8), part: i }));
  });
  return <table className="w-full border-collapse text-sm [&_td]:border [&_td]:border-border [&_td]:p-2 [&_td]:align-top [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:p-2"><thead><tr><th>المادة / الفصل / النوع</th><th>الطلاب والدرجات</th><th>توصية الحصص</th><th>المهارات والمبرر</th>{!referral && <th>قرار اللجنة</th>}</tr></thead><tbody>{rows.map(({ group: g, students, part }) => <tr key={`${g.id}-${part}`}><td>{g.subject}<br />{gradeDisplay(g.grade)} — {g.section}<br />{NEED_LABELS[g.kind]}{part > 0 && ' (تابع)'}</td><td>{students.map((s, i) => <div key={i}>{s.name} ({s.score === null ? 'ترشيح يدوي' : `${s.score}/${s.max}`})</div>)}</td><td>{g.teacher || '—'}<br />{g.sessions ? `${g.sessions} حصص أسبوعيًا` : 'لم تحدد الحصص'}<br />{g.weeks ? `${g.weeks} أسابيع` : 'لم تحدد المدة'}</td><td className="whitespace-pre-wrap">{g.skills || '—'}<br />{g.reason || '—'}</td>{!referral && <td className="whitespace-pre-wrap"></td>}</tr>)}</tbody></table>;
}
function AssignmentPrintTable({ groups }: { groups: NeedGroup[] }) {
  return <table className="needs-assignments"><colgroup><col width="24%" /><col width="12%" /><col width="12%" /><col width="15%" /><col width="24%" /><col width="13%" /></colgroup><thead><tr><th>الطلاب</th><th>المادة</th><th>الصف</th><th>الحصص ومدة التنفيذ</th><th>المعلم المكلف</th><th>توقيع المعلم</th></tr></thead><tbody>{groups.flatMap(g => { const students = g.students.filter(s => s.included); return Array.from({ length: Math.ceil(students.length / 8) }, (_, i) => <tr key={`${g.id}-${i}`}><td>{students.slice(i * 8, (i + 1) * 8).map(s => <div key={s.name}>{s.name}</div>)}</td><td>{g.subject}</td><td>{gradeDisplay(g.grade)}<br />{g.section}</td><td>{g.sessions ? `${g.sessions} حصص أسبوعيًا` : 'لم تحدد الحصص'}<br />{g.weeks ? `${g.weeks} أسابيع` : 'لم تحدد المدة'}</td><td>{g.teacher || 'لم يحدد المعلم'}</td><td className="needs-decision" /></tr>); })}</tbody></table>;
}
