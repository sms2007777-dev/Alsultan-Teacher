import { fitHadouriPrint } from "@/lib/hadouri-print";
import { useEffect, useMemo, useRef, useState } from 'react';
import { DayOffBanner, useSchoolDayOff } from "@/hooks/use-school-day-off";
import { createPortal } from 'react-dom';
import { useServerFn } from '@tanstack/react-start';
import { CalendarMinus, Check, Clock, FileUp, ListChecks, Pencil, Printer, RotateCcw, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog';
import { attendanceNoteFor, combinedAttendanceNote, noteAttendanceStatus, ATTENDANCE_NOTE_PRESETS } from '@/lib/attendance-notes';
import { PrintHeader } from '@/components/print-header';
import { PdfPages } from '@/components/pdf-pages';
import { printPage } from '@/lib/print';
import { loadHadouriDay, saveHadouriDay, correctHadouriRecord, correctHadouriDeparture, saveAttendanceExclusion, riyadhToday } from '@/lib/hadouri.functions';
import { dailyHadouriRows, correctedDeparture, parseDeparture, nextHadouriDate, draftFromLine, morningMinutes, parseArrival, personKey, rowProblem, shiftForDate, validHadouriDate, type HadouriDraft } from '@/lib/hadouri';
import { readHadouriExcel, readHadouriLines } from '@/lib/hadouri-pdf';
import { useAttendanceRefresh } from '@/hooks/use-attendance-refresh';

const field = 'h-10 w-full min-w-0 rounded-lg border border-border bg-background px-2 text-sm';
const ar = (n: number) => n.toLocaleString('ar-SA', { useGrouping: false });
type Day = Awaited<ReturnType<typeof loadHadouriDay>>;
export function HadouriImport({ initialDate = '', onOpenRecords }: { initialDate?: string; onOpenRecords: (tab: 'absence' | 'followup' | 'late', date: string) => void }) {
  const loadDay = useServerFn(loadHadouriDay), saveDay = useServerFn(saveHadouriDay);
  const [date, setDate] = useState('');
  const correctRecord = useServerFn(correctHadouriRecord);
  const correctDeparture = useServerFn(correctHadouriDeparture);
  const [departureEditor, setDepartureEditor] = useState<{ person: Day['people'][number]; date: string; expected: Day['state']; time: string | null; label: string } | null>(null);
  const [departureMode, setDepartureMode] = useState<'next' | 'missing'>('next');
  const [departureBusy, setDepartureBusy] = useState(false);
  const [departureError, setDepartureError] = useState('');
  const saveExclusion = useServerFn(saveAttendanceExclusion);
  const [excludePerson, setExcludePerson] = useState<Day["people"][number] | null>(null);
  const [excludeScope, setExcludeScope] = useState("day");
  const dayOff = useSchoolDayOff(date);
  const [noteEditor, setNoteEditor] = useState<{ id: string; staff: boolean; full_name: string; expected: string } | null>(null);
  const [noteChoice, setNoteChoice] = useState('manual');
  const [manualNote, setManualNote] = useState('');
  const [noteStatus, setNoteStatus] = useState<'auto' | 'keep' | 'present' | 'absent'>('auto');
  const [noteArrival, setNoteArrival] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState('');
  const [day, setDay] = useState<Day | null>(null);
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(''), [success, setSuccess] = useState('');
  const [rows, setRows] = useState<HadouriDraft[]>([]);
  const [source, setSource] = useState<{ name: string; hash: string; url: string } | null>(null);
  const [dateReviewed, setDateReviewed] = useState(false);
  const [reload, setReload] = useState(0);
  const [printing, setPrinting] = useState(false);
  const [filter, setFilter] = useState<'all' | 'pending' | 'excluded'>('all');
  const fileInput = useRef<HTMLInputElement>(null);
  const printRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setDate(initialDate || riyadhToday()); }, [initialDate]);
  useAttendanceRefresh(() => {
    if (!date || busy || loading || rows.length || printing || noteEditor || excludePerson || noteBusy || departureEditor || departureBusy) return;
    setReload(n => n + 1);
  });
  useEffect(() => {
    if (!date || !validHadouriDate(date, riyadhToday())) { setDay(null); setLoading(false); return; }
    let alive = true; setLoading(true); setDay(prev => prev?.date === date ? prev : null); setMessage('');
    void loadDay({ data: { date } }).then(result => { if (alive) setDay(result); }).catch(e => { if (alive) setMessage(e instanceof Error ? e.message : 'تعذر تحميل اليوم'); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [date, reload]);
  useEffect(() => { return () => { if (source?.url) URL.revokeObjectURL(source.url); }; }, [source]);
  useEffect(() => {
    if (!printing) return;
    let active = true;
    const clear = () => { document.body.classList.remove('printing-hadouri'); setPrinting(false); };
    const ready = async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(printRef.current?.querySelectorAll('img') ?? []).map(img => img.decode().catch(() => undefined)));
      if (!active) return;
      const sheet = printRef.current;
      const content = sheet?.querySelector<HTMLElement>('.hadouri-print-content');
      if (!sheet || !content) { clear(); return; }
      fitHadouriPrint(sheet);
      document.body.classList.add('printing-hadouri');
      try { await printPage(); } finally { clear(); }
    };
    const fit = () => { if (printRef.current) fitHadouriPrint(printRef.current); };
    window.addEventListener('school-stamp-ready', fit);
    window.addEventListener('afterprint', clear, { once: true });
    void ready();
    return () => { active = false; document.body.classList.remove('printing-hadouri'); window.removeEventListener('afterprint', clear); window.removeEventListener('school-stamp-ready', fit); };
  }, [printing]);
  const byKey = useMemo(() => new Map(day?.people.map(p => [personKey(p), p]) ?? []), [day]);
  const selected = rows.filter(r => !r.excluded);
  const duplicateKeys = new Set(selected.filter((r, i) => r.personKey && selected.findIndex(x => x.personKey === r.personKey) !== i).map(r => r.personKey));
  const problem = (r: HadouriDraft) => day ? duplicateKeys.has(r.personKey) ? 'المنسوب مكرر؛ استبعد السطر الزائد' : rowProblem(r, byKey.get(r.personKey), day.state, date) : 'لم يكتمل تحميل سجل اليوم';
  const pending = selected.filter(r => !r.reviewed || problem(r));
  const daily = day ? dailyHadouriRows(day.people, day.state, date).map(p => ({ ...p, dailyNote: attendanceNoteFor(p, day.notes), note: combinedAttendanceNote(p.note, attendanceNoteFor(p, day.notes)) })) : [];
  const display = rows.filter(r => filter === 'excluded' ? r.excluded : filter === 'pending' ? !r.excluded && (!r.reviewed || problem(r)) : true);
  let shift: { season: string; start: string } | null = null;
  try { if (day?.state.shift) shift = shiftForDate(day.state.shift, date); } catch { /* saving remains blocked */ }
  const change = (key: string, patch: Partial<HadouriDraft>) => { setRows(prev => prev.map(r => r.key === key ? { ...r, ...patch, reviewed: false } : r)); setSuccess(''); };
  async function read(file: File) {
    if (!day) return;
    setBusy(true); setMessage(''); setSuccess(''); setRows([]); setSource(null); setDateReviewed(false);
    try {
      const excel = /\.(xlsx|xls|csv)$/i.test(file.name);
      const lines = excel ? await readHadouriExcel(file) : await readHadouriLines(file);
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))).map(b => b.toString(16).padStart(2, '0')).join('');
      setSource({ name: file.name, hash, url: excel ? '' : URL.createObjectURL(file) });
      setRows(lines.map((line, i) => ({ ...draftFromLine(line.source, line.page, i, day.people, line.arrival, line.absent), ...parseDeparture(line.departure, date) })));
    } catch (e) { setMessage(e instanceof Error ? e.message : 'تعذر قراءة الكشف؛ لم تُسجل أي بيانات'); }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = ''; }
  }
  async function save() {
    if (!day || !source || !dateReviewed || pending.length || !selected.length || !shift) return;
    setBusy(true); setMessage(''); setSuccess('');
    try {
      const prepared = selected.map(r => {
        const p = byKey.get(r.personKey);
        if (!p || !r.status) throw new Error('سطر غير مكتمل');
        return { person_id: p.id, is_staff: p.staff, status: r.status, arrival_time: r.status === 'present' ? parseArrival(r.arrival) : null, departure_time: r.departure || null, departure_date: r.departure ? r.departureDate || null : null };
      });
      const result = await saveDay({ data: { date, rows: prepared, expected: day.state, sourceName: source.name, sourceHash: source.hash } });
      const fresh = await loadDay({ data: { date } });
      setDay(fresh); setRows([]); setSource(null); setDateReviewed(false);
      setSuccess(`تم الحفظ والتحقق: ${ar(result.absences)} غياب جديد، ${ar(result.lates)} تأخر صباحي جديد، ${ar(result.entries)} وقت/حالة محفوظة؛ السابق بقي دون تغيير.`);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'تعذر الحفظ؛ أعد مراجعة سجل اليوم'); }
    finally { setBusy(false); }
  }
  function selectDate(next: string) {
    if (rows.length && !window.confirm('تغيير اليوم يُلغي مراجعة الكشف الحالي دون حفظ؛ هل تتابع؟')) return;
    setRows([]); setSource(null); setSuccess(''); setDateReviewed(false); setDay(null); setDate(next);
  }
  function openNote(p: typeof daily[number], arrivalFix = false) {
    setNoteEditor({ id: p.id, staff: p.staff, full_name: p.full_name, expected: p.dailyNote });
    setNoteChoice(ATTENDANCE_NOTE_PRESETS.some(n => n === p.dailyNote) ? p.dailyNote : arrivalFix && !p.dailyNote ? ATTENDANCE_NOTE_PRESETS[0] : 'manual');
    setManualNote(p.dailyNote); setNoteError(''); setNoteStatus('auto'); setNoteArrival(p.arrival === '—' ? '' : p.arrival.slice(0, 5));
  }
  async function persistCorrection(p: typeof daily[number], status: 'keep' | 'present' | 'absent', excused: boolean, note = p.dailyNote, arrival = p.arrival === '—' ? '' : p.arrival.slice(0, 5)) {
    if (!day || dayOff) return;
    const result = await correctRecord({ data: { date, personId: p.id, isStaff: p.staff, status, arrival, excused, note, expected: day.state, expectedNote: p.dailyNote } });
    const fresh = await loadDay({ data: { date } });
    setDay(fresh);
    if (JSON.stringify(result) !== JSON.stringify(fresh.state) || attendanceNoteFor(p, fresh.notes) !== note.trim()) throw new Error('تغير السجل بعد الحفظ؛ راجع البيانات المحدثة');
    if (status === 'present' && arrival && dailyHadouriRows(fresh.people, fresh.state, date).find(row => row.id === p.id && row.staff === p.staff)?.arrival.slice(0, 5) !== arrival) throw new Error('لم يثبت وقت الحضور المطلوب؛ راجع السجل وأعد المحاولة');
    setSuccess('تم حفظ الحالة والملاحظة والعذر والتحقق من السجلات');
  }
  async function editRow(p: typeof daily[number], status: 'keep' | 'present' | 'absent', excused: boolean) {
    if (status !== 'keep' && !window.confirm(`تغيير حالة ${p.full_name} إلى ${status === 'present' ? 'حاضر' : 'غائب'} في ${date} وتحديث سجل الغياب والتأخر لهذا اليوم؟`)) return;
    setNoteBusy(true); setMessage('');
    try { await persistCorrection(p, status, excused); } catch (e) { setMessage(e instanceof Error ? e.message : 'تعذر حفظ التعديل'); } finally { setNoteBusy(false); }
  }
  async function persistNote() {
    if (!noteEditor || !day || dayOff) return;
    setNoteBusy(true); setNoteError('');
    try {
      const p = daily.find(p => p.id === noteEditor.id && p.staff === noteEditor.staff);
      if (!p) throw new Error('حدّث السجل قبل التعديل');
      const note = noteChoice === 'manual' ? manualNote : noteChoice;
      const previousArrival = p.arrival === '—' ? '' : p.arrival.slice(0, 5);
      const status = noteAttendanceStatus(note, p.status, noteStatus, noteArrival, p.training ? noteArrival : previousArrival);
      await persistCorrection(p, status, p.excused, note, noteArrival);
      setNoteEditor(null);
    } catch (e) { setNoteError(e instanceof Error ? e.message : 'تعذر حفظ الملاحظة'); }
    finally { setNoteBusy(false); }
  }
  function openDeparture(p: typeof daily[number]) {
    if (!day) return;
    const identities = [p, ...(p.aliases ?? [])];
    const entries = day.state.entries.filter(e => identities.some(a => a.id === e.person_id && a.staff === e.is_staff));
    const time = entries.find(e => e.departure_time)?.departure_time ?? null;
    setDepartureEditor({ person: p, date, expected: day.state, time, label: p.departure });
    setDepartureMode(time ? 'next' : 'missing'); setDepartureError(''); setSuccess('');
  }
  async function persistDeparture() {
    if (!departureEditor || dayOff) return;
    setDepartureBusy(true); setDepartureError('');
    try {
      const editor = departureEditor, p = editor.person;
      const identities = [p, ...(p.aliases ?? [])];
      const expected = correctedDeparture({ person_id: p.id, is_staff: p.staff, status: 'present', arrival_time: null, minutes: 0, departure_time: editor.time }, editor.date, departureMode);
      await correctDeparture({ data: { date: editor.date, personId: p.id, isStaff: p.staff, mode: departureMode, expected: editor.expected } });
      const fresh = await loadDay({ data: { date: editor.date } });
      setDay(fresh);
      const entries = fresh.state.entries.filter(e => identities.some(a => a.id === e.person_id && a.staff === e.is_staff));
      if (!entries.length || entries.some(e => departureMode === 'missing' ? !!e.departure_time || !!e.departure_date : e.departure_time && (e.departure_time !== expected.departure_time || e.departure_date !== expected.departure_date))) throw new Error('تغير الانصراف بعد الحفظ؛ راجع السجل المحدث');
      setDepartureEditor(null); setSuccess(departureMode === 'next' ? 'تم تحويل الانصراف إلى اليوم التالي والتحقق من السجل' : 'تم حفظ لا يوجد انصراف والتحقق من السجل');
    } catch (e) { setDepartureError(e instanceof Error ? e.message : 'تعذر حفظ تصحيح الانصراف'); }
    finally { setDepartureBusy(false); }
  }
  async function updateExclusion(p: Day['people'][number], scope: string, excluded: boolean) {
    if (!day) return;
    setNoteBusy(true); setMessage('');
    try {
      const saved = day.exclusions.find(e => e.person_id === p.id && e.is_staff === p.staff && e.scope === scope);
      await saveExclusion({ data: { personId: p.id, isStaff: p.staff, scope, excluded, expected: saved?.updated_at ?? '' } });
      const fresh = await loadDay({ data: { date } });
      if (fresh.exclusions.find(e => e.person_id === p.id && e.is_staff === p.staff && e.scope === scope)?.excluded !== excluded) throw new Error('تعذر التحقق من الاستبعاد');
      setDay(fresh); setExcludePerson(null); setSuccess(excluded ? 'تم استبعاد الاسم؛ ملفه وسجلاته السابقة محفوظة' : 'تم إرجاع الاسم والتحقق منه');
      window.dispatchEvent(new Event('attendance-roster-changed'));
    } catch (e) { setMessage(e instanceof Error ? e.message : 'تعذر حفظ الاستبعاد'); }
    finally { setNoteBusy(false); }
  }
  const disabledEdit = busy || loading || printing || noteBusy || departureBusy || !!departureEditor || rows.length > 0 || !!dayOff;
  const renderTable = (editable: boolean) => <table className="w-full min-w-[680px] text-sm"><thead><tr className="border-b border-border bg-muted/50 text-right text-xs">{['م', 'الاسم', 'العمل', 'الحالة', 'وقت الحضور', 'وقت الانصراف', 'دقائق التأخر', 'ملاحظات'].map(h => <th key={h} className="px-3 py-3 font-semibold">{h}</th>)}</tr></thead><tbody>{daily.map((p, i) => <tr key={personKey(p)} className="border-b border-border"><td className="px-3 py-3">{ar(i + 1)}</td><td className="px-3 py-3 font-medium"><div className="flex items-center gap-2"><span>{p.full_name}</span>{editable && <Button size="icon" variant="ghost" title={`حذف ${p.full_name} من سجل الدوام`} aria-label={`حذف ${p.full_name} من سجل الدوام`} disabled={disabledEdit} onClick={() => { setExcludePerson(p); setExcludeScope("day"); }}><Trash2 className="h-4 w-4" /></Button>}</div></td><td className="px-3 py-3">{p.role}</td><td className="px-3 py-3">{editable ? <select aria-label={`حالة ${p.full_name}`} className={field} value="keep" disabled={disabledEdit} onChange={e => void editRow(p, e.target.value as 'present' | 'absent', p.excused)}><option value="keep">{p.status}</option><option value="present">حاضر</option><option value="absent">غياب</option></select> : p.status}</td><td className="px-3 py-3"><div className="flex items-center gap-1"><span dir="ltr">{p.arrival}</span>{editable && <Button variant="ghost" size="icon" className="shrink-0" title={`رصد وقت حضور ${p.full_name}`} aria-label={`رصد وقت حضور ${p.full_name}`} disabled={disabledEdit} onClick={() => openNote(p, true)}><Clock className="h-4 w-4" /></Button>}</div></td><td className="px-3 py-3"><div className="flex items-center gap-1"><span className="whitespace-pre-wrap">{p.departure}</span>{editable && <Button variant="ghost" size="icon" className="shrink-0" title={`تعديل انصراف ${p.full_name}`} aria-label={`تعديل انصراف ${p.full_name}`} disabled={disabledEdit || !day?.state.entries.some(e => [p, ...(p.aliases ?? [])].some(a => a.id === e.person_id && a.staff === e.is_staff))} onClick={() => openDeparture(p)}><Pencil className="h-4 w-4" /></Button>}</div></td><td className="px-3 py-3">{ar(p.minutes)}</td><td className="px-3 py-3"><div className="flex items-start gap-2"><div className="min-w-0 space-y-2"><span className="whitespace-pre-wrap break-words">{p.note || '—'}</span>{editable && (p.minutes > 0 || p.status === 'غياب') && <select aria-label={`عذر ${p.full_name}`} className={field} value={p.excused ? 'excused' : 'unexcused'} disabled={disabledEdit} onChange={e => void editRow(p, 'keep', e.target.value === 'excused')}><option value="excused">{p.minutes > 0 ? 'تأخر' : 'غياب'} بعذر</option><option value="unexcused">{p.minutes > 0 ? 'تأخر' : 'غياب'} بدون عذر</option></select>}</div>{editable && <Button variant="ghost" size="icon" className="shrink-0" title={`ملاحظات ${p.full_name}`} aria-label={`ملاحظات ${p.full_name}`} disabled={disabledEdit} onClick={() => openNote(p)}><Pencil className="h-4 w-4" /></Button>}</div></td></tr>)}</tbody></table>;
  return <section className="space-y-5">
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-xs text-muted-foreground">تاريخ الكشف والسجل<input aria-label="تاريخ كشف حضوري" type="date" max={riyadhToday()} value={date} disabled={busy || printing || !!departureEditor || departureBusy} onChange={e => selectDate(e.target.value)} className={`${field} mt-1 w-44`} /></label>
      <div className="basis-full"><DayOffBanner date={date} note="لا يُسمح برفع كشف ليوم إجازة حسب التقويم المدرسي." /></div>
      <Button disabled={busy || loading || !day || !shift} onClick={() => fileInput.current?.click()}><FileUp className="h-4 w-4" />رفع كشف حضوري PDF أو Excel</Button>
      <Button variant="outline" disabled={busy || loading || !day || printing} onClick={() => setPrinting(true)}><Printer className="h-4 w-4" />طباعة سجل اليوم / PDF</Button>
      <Button variant="outline" size="icon" title="تحديث سجل اليوم" aria-label="تحديث سجل اليوم" disabled={busy || loading} onClick={() => { setRows(prev => prev.map(r => ({ ...r, reviewed: false }))); setDateReviewed(false); setReload(n => n + 1); }}><RotateCcw className="h-4 w-4" /></Button>
      <input ref={fileInput} type="file" accept="application/pdf,.pdf,.xlsx,.xls,.csv" className="hidden" aria-label="ملف كشف حضوري" onChange={e => { const f = e.target.files?.[0]; if (f) void read(f); }} />
    </div>
    {shift && <p className="text-sm text-muted-foreground">بداية الدوام لهذا التاريخ: <strong dir="ltr" className="text-foreground">{shift.start}</strong> · {shift.season === 'summer' ? 'صيفي' : 'شتوي'}</p>}
    {loading && !day && <p role="status" className="text-sm text-muted-foreground">جارٍ تحميل سجل اليوم…</p>}
    {busy && <p role="status" className="text-sm text-muted-foreground">جارٍ معالجة الكشف…</p>}
    {message && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{message}</p>}
    {success && <p role="status" className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm text-primary">{success}</p>}
    {day && !shift && <p className="text-sm text-destructive">لا توجد بداية دوام صالحة؛ احفظ إعدادات الدوام من تبويب التأخر أولًا.</p>}
    {source && <div className="space-y-4 border-y border-border py-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-xl">مراجعة الكشف: {source.name}</h2>{source.url && <a href={source.url} target="_blank" rel="noreferrer" className="text-sm text-primary underline">فتح الأصل</a>}</div>
      {source.url && <details><summary className="cursor-pointer text-sm text-primary">عرض صفحات الكشف الأصلي</summary><PdfPages url={source.url} title="كشف حضوري" /></details>}
      <label className="flex items-start gap-2 text-sm"><input aria-label="تأكيد تاريخ الكشف" type="checkbox" className="mt-1 h-4 w-4" checked={dateReviewed} disabled={busy} onChange={e => setDateReviewed(e.target.checked)} /><span>راجعت أن الكشف يخص يوم <strong>{date}</strong>، وأن توقيت الحضور من عمود الحضور وليس الانصراف.</span></label>
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">متبقي للمراجعة: {ar(pending.length)} · مستبعد: {ar(rows.length - selected.length)}</span><Button size="sm" variant="secondary" disabled={busy || !day} onClick={() => setRows(prev => prev.map(r => !r.excluded && !r.reviewed && byKey.get(r.personKey) && !problem(r) ? { ...r, reviewed: true } : r))}><Check className="h-4 w-4" />اعتماد كل الأسطر السليمة</Button>{([['all', 'كل الأسطر'], ['pending', 'تحتاج مراجعة'], ['excluded', 'المستبعدة']] as const).map(([v, label]) => <Button key={v} size="sm" variant={filter === v ? 'default' : 'outline'} onClick={() => setFilter(v)}>{label}</Button>)}</div>
      <div className="space-y-3">{display.map(r => { const issue = problem(r); const person = byKey.get(r.personKey); const minutes = r.status === 'present' && parseArrival(r.arrival) && shift ? morningMinutes(r.arrival, shift.start) : 0;
        return <div key={r.key} className={`rounded-lg border p-3 ${r.excluded ? 'border-border bg-muted/30' : issue ? 'border-destructive/30' : 'border-border'}`}>
          <div className="mb-3 flex items-start justify-between gap-3"><div className="min-w-0"><span className="text-[11px] text-muted-foreground">صفحة {ar(r.page)}</span><p className="mt-1 whitespace-pre-wrap break-words text-sm" dir="auto">{r.source}</p></div><Button variant="ghost" size="icon" disabled={busy} title={r.excluded ? 'إرجاع السطر' : 'استبعاد السطر من الاستيراد'} aria-label={`${r.excluded ? 'إرجاع' : 'استبعاد'} السطر ${r.key}`} onClick={() => change(r.key, { excluded: !r.excluded })}>{r.excluded ? <RotateCcw className="h-4 w-4" /> : <X className="h-4 w-4" />}</Button></div>
          {!r.excluded && <><div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <label className="text-xs text-muted-foreground">الاسم في المنصة<select aria-label={`منسوب السطر ${r.key}`} value={r.personKey} disabled={busy} onChange={e => change(r.key, { personKey: e.target.value })} className={`${field} mt-1`}><option value="">اختر الاسم أو استبعد السطر</option>{day?.people.map(p => <option key={personKey(p)} value={personKey(p)}>{p.full_name} — {p.staff ? 'إداري' : 'معلم'} · {p.role}</option>)}</select></label>
            <label className="text-xs text-muted-foreground">الحالة<select aria-label={`حالة السطر ${r.key}`} className={`${field} mt-1`} disabled={busy} value={r.status} onChange={e => change(r.key, { status: e.target.value as HadouriDraft['status'], ...(e.target.value === 'absent' ? { arrival: '' } : {}) })}><option value="">تحتاج تحديدًا</option><option value="present">حاضر ببصمة</option><option value="absent">غياب / لا بصمة حضور</option></select></label>
            <label className="text-xs text-muted-foreground">وقت الحضور<input aria-label={`وقت السطر ${r.key}`} type="time" className={`${field} mt-1`} disabled={busy || r.status === 'absent'} value={r.arrival} onChange={e => change(r.key, { arrival: e.target.value })} /></label>
            <label className="text-xs text-muted-foreground">وقت الانصراف<input aria-label={`انصراف السطر ${r.key}`} type="time" className={`${field} mt-1`} disabled={busy} value={r.departure ?? ''} onChange={e => change(r.key, { departure: e.target.value, departureDate: e.target.value ? r.departureDate || date : '', departureIssue: '' })} />{!r.departure && <span>لم يتم تسجيل الانصراف</span>}</label>
            <label className="text-xs text-muted-foreground">تاريخ الانصراف<input aria-label={`تاريخ انصراف السطر ${r.key}`} type="date" min={date} max={nextHadouriDate(date)} className={`${field} mt-1`} disabled={busy || !r.departure} value={r.departureDate ?? ''} onChange={e => change(r.key, { departureDate: e.target.value })} />{r.departure && r.departureDate === nextHadouriDate(date) && <span>انصراف في اليوم التالي — يظهر في كشف يوم الحضور</span>}</label>
          </div><div className="mt-3 flex flex-wrap items-center justify-between gap-3"><span className={`text-xs ${issue ? 'text-destructive' : 'text-muted-foreground'}`}>{issue || (r.status === 'present' ? `التأخر الصباحي: ${ar(minutes)} دقيقة` : 'سيُسجل الغياب دون تغيير أي عذر سابق')}</span><label className="flex items-center gap-2 text-sm"><input aria-label={`راجعت السطر ${r.key}`} type="checkbox" className="h-4 w-4" checked={r.reviewed} disabled={busy || !!issue || !person} onChange={e => setRows(prev => prev.map(x => x.key === r.key ? { ...x, reviewed: e.target.checked } : x))} />راجعت هذا السطر</label></div>{issue.startsWith('تعارض') && <Button className="mt-2" size="sm" variant="outline" disabled={busy} onClick={() => change(r.key, { excluded: true })}>إبقاء السابق واستبعاد هذا السطر</Button>}</>}
        </div>;
      })}</div>
      <div className="sticky bottom-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"><span className="text-xs text-muted-foreground">جاهز للحفظ: {ar(selected.length - pending.length)} من {ar(selected.length)}</span><Button disabled={busy || loading || !dateReviewed || pending.length > 0 || !selected.length || !shift} onClick={() => void save()}><Check className="h-4 w-4" />حفظ الكشف بعد المراجعة</Button></div>
    </div>}
    {day && <><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-xl">سجل الدوام اليومي — {date}</h2><span className="text-xs text-muted-foreground">التأخر الصباحي: {ar(daily.reduce((s, p) => s + p.minutes, 0))} دقيقة · بعذر: {ar(daily.reduce((s, p) => s + p.excusedMinutes, 0))} · المحتسب بدون عذر: {ar(daily.reduce((s, p) => s + p.netMinutes, 0))}</span></div><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy || loading || rows.length > 0} onClick={() => onOpenRecords('absence', date)}><CalendarMinus className="h-4 w-4" />غياب اليوم وتعديل العذر</Button><Button variant="outline" disabled={busy || loading || rows.length > 0} onClick={() => onOpenRecords('followup', date)}><ListChecks className="h-4 w-4" />متابعة غياب اليوم والإجازات</Button><Button variant="outline" disabled={busy || loading || rows.length > 0} onClick={() => onOpenRecords('late', date)}><Clock className="h-4 w-4" />تأخر اليوم وتعديل العذر</Button></div><div className="overflow-x-auto rounded-lg border border-border">{renderTable(true)}</div></>}
    {day && day.excludedPeople.length > 0 && <details className="border-y border-border py-3"><summary className="cursor-pointer text-sm">الأسماء المستبعدة ({ar(day.excludedPeople.length)})</summary><div className="mt-3 space-y-2">{day.excludedPeople.map(p => <div key={personKey(p)} className="flex flex-wrap items-center justify-between gap-2"><span>{p.full_name}</span><div className="flex gap-2">{day.exclusions.filter(e => e.excluded && (e.scope === 'all' || e.scope === date) && [{ id: p.id, staff: p.staff }, ...(p.aliases ?? [])].some(a => a.id === e.person_id && a.staff === e.is_staff)).map(e => <Button key={e.scope} variant="outline" size="sm" disabled={disabledEdit} onClick={() => { if (window.confirm(`إرجاع ${p.full_name} إلى سجل الدوام؟`)) void updateExclusion({ ...p, id: e.person_id, staff: e.is_staff }, e.scope, false); }}><RotateCcw className="h-4 w-4" />{e.scope === 'all' ? 'إلغاء الاستبعاد الدائم' : 'إرجاع إلى هذا اليوم'}</Button>)}</div></div>)}</div></details>}
    <Dialog open={!!departureEditor} onOpenChange={open => { if (!open && !departureBusy) setDepartureEditor(null); }}>
      <DialogContent dir="rtl" className="max-w-[calc(100%-2rem)] sm:max-w-lg" onEscapeKeyDown={e => { if (departureBusy) e.preventDefault(); }} onPointerDownOutside={e => { if (departureBusy) e.preventDefault(); }}>
        <DialogTitle>تعديل الانصراف</DialogTitle>
        <DialogDescription>{departureEditor?.person.full_name} · يوم الحضور {departureEditor?.date}</DialogDescription>
        <p className="text-sm">الانصراف الحالي: {departureEditor?.label}</p>
        <label className="space-y-2 text-sm">تصحيح الانصراف<select aria-label="تصحيح الانصراف" className={field} value={departureMode} disabled={departureBusy} onChange={e => setDepartureMode(e.target.value as typeof departureMode)}>
          <option value="next" disabled={!departureEditor?.time}>تحويل إلى اليوم التالي</option>
          <option value="missing">لا يوجد انصراف</option>
        </select></label>
        <p className="text-sm">{departureMode === 'next' && departureEditor ? `يُحفظ الوقت ${departureEditor.time} بتاريخ ${nextHadouriDate(departureEditor.date)}، ويبقى في سجل يوم الحضور.` : 'يُمسح وقت الانصراف وتاريخه، ويظهر لم يتم تسجيل الانصراف.'}</p>
        <p className="text-xs text-muted-foreground">لا تتغير حالة الدوام أو وقت الحضور أو دقائق التأخر أو الملاحظات.</p>
        {departureError && <p role="alert" className="text-sm text-destructive">{departureError}</p>}
        <DialogFooter><Button variant="outline" disabled={departureBusy} onClick={() => setDepartureEditor(null)}>إلغاء</Button><Button disabled={departureBusy || !!dayOff || (departureMode === 'next' && !departureEditor?.time)} onClick={() => void persistDeparture()}>{departureBusy ? 'جارٍ الحفظ…' : 'حفظ تصحيح الانصراف'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={!!excludePerson} onOpenChange={open => { if (!open && !noteBusy) setExcludePerson(null); }}><DialogContent dir="rtl"><DialogTitle>حذف الاسم من سجل الدوام</DialogTitle><DialogDescription>{excludePerson?.full_name} — ملف المنسوب وسجلات الغياب والتأخر السابقة تبقى محفوظة.</DialogDescription><label className="space-y-2 text-sm">نطاق الحذف<select aria-label="نطاق حذف الاسم" className={field} value={excludeScope} disabled={noteBusy} onChange={e => setExcludeScope(e.target.value)}><option value="day">من سجل هذا اليوم فقط — {date}</option><option value="all">استبعاد دائم من سجل الدوام وحضوري</option></select></label><DialogFooter><Button variant="outline" disabled={noteBusy} onClick={() => setExcludePerson(null)}>إلغاء</Button><Button variant="destructive" disabled={noteBusy || !!dayOff} onClick={() => { if (excludePerson) void updateExclusion(excludePerson, excludeScope === 'all' ? 'all' : date, true); }}>تأكيد الحذف</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={!!noteEditor} onOpenChange={open => { if (!open && !noteBusy) setNoteEditor(null); }}>
      <DialogContent dir="rtl" className="max-w-[calc(100%-2rem)] sm:max-w-lg" onEscapeKeyDown={e => { if (noteBusy) e.preventDefault(); }} onPointerDownOutside={e => { if (noteBusy) e.preventDefault(); }}>
        <DialogTitle className="pl-6">ملاحظات سجل الدوام</DialogTitle>
        <DialogDescription>{noteEditor?.full_name} · {date}</DialogDescription>
        <label className="space-y-2 text-sm">حالة الدوام<select aria-label="حالة الدوام مع الملاحظة" className={field} value={noteStatus} disabled={noteBusy} onChange={e => setNoteStatus(e.target.value as typeof noteStatus)}><option value="auto">تلقائي: الملاحظة تحوّل الغائب إلى حاضر</option><option value="keep">إبقاء الحالة الحالية</option><option value="present">حاضر</option><option value="absent">غياب</option></select></label>
        {noteStatus !== 'absent' && <label className="space-y-2 text-sm">وقت الحضور الفعلي (لمن لديه مشكلة تقنية في حضوري أو نسي البصمة)<input aria-label="وقت الحضور مع الملاحظة" type="time" value={noteArrival} disabled={noteBusy} onChange={e => setNoteArrival(e.target.value)} className={field} /></label>}
        <label className="space-y-2 text-sm">الملاحظة<select aria-label="اختيار ملاحظة الدوام" className={field} value={noteChoice} disabled={noteBusy} onChange={e => setNoteChoice(e.target.value)}>{ATTENDANCE_NOTE_PRESETS.map(n => <option key={n} value={n}>{n}</option>)}<option value="manual">كتابة يدوية</option></select></label>
        {noteChoice === 'manual' && <label className="space-y-2 text-sm">نص الملاحظة<textarea aria-label="نص ملاحظة الدوام" value={manualNote} disabled={noteBusy} maxLength={2000} rows={4} onChange={e => setManualNote(e.target.value)} className="w-full resize-y rounded-lg border border-border bg-background p-3 text-sm" /></label>}
        {noteStatus !== 'absent' && <p className="text-xs text-muted-foreground">يُحفظ تعديل وقت الحاضر أو المتأخر مع أي ملاحظة، حتى مع الخيار التلقائي أو إبقاء الحالة الحالية. يُعاد حساب التأخر حسب إعدادات الدوام، ولا تعني الملاحظة وحدها قبول العذر.</p>}
        {noteError && <p role="alert" className="text-sm text-destructive">{noteError}</p>}
        <DialogFooter className="gap-2"><Button variant="outline" disabled={noteBusy} onClick={() => setNoteEditor(null)}>إلغاء</Button><Button disabled={noteBusy || !!dayOff} onClick={() => void persistNote()}><Check className="h-4 w-4" />{noteBusy ? 'جارٍ الحفظ…' : 'حفظ الملاحظة'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    {printing && createPortal(<div ref={printRef} className="hadouri-print" dir="rtl"><div className="hadouri-print-content"><PrintHeader title="سجل الدوام اليومي" /><p className="hadouri-print-date">{new Intl.DateTimeFormat('ar-SA', { weekday: 'long' }).format(new Date(`${date}T12:00:00`))} · {date} · {new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${date}T12:00:00`))}</p>{renderTable(false)}<p className="hadouri-print-summary">عدد المنسوبين: {ar(daily.length)} · غياب: {ar(daily.filter(p => p.status.startsWith('غياب')).length)} · تأخر صباحي: {ar(daily.filter(p => p.minutes > 0).length)} · مجموع الدقائق: {ar(daily.reduce((s, p) => s + p.minutes, 0))} · بعذر: {ar(daily.reduce((s, p) => s + p.excusedMinutes, 0))} · المحتسب بدون عذر: {ar(daily.reduce((s, p) => s + p.netMinutes, 0))}</p></div></div>, document.body)}
  </section>;
}