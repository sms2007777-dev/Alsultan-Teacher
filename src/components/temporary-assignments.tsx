import { useEffect, useState, type ReactNode } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { CalendarDays, Pencil, Plus, Printer, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { getCircularRecipients } from '@/lib/circular-recipients.functions';
import { temporaryPeople, validateTemporaryAssignment, type TemporaryPerson } from '@/lib/temporary-assignments';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';

type Draft = { person_key: string; person_name: string; national_id: string; job_title: string; start_date: string; end_date: string; duration: string; body: string };
type RecordRow = Draft & { id: string; updated_at: string };
const blank = (): Draft => ({ person_key: '', person_name: '', national_id: '', job_title: '', start_date: '', end_date: '', duration: '', body: '' });
const input = 'mt-1 h-11 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground';
const dateLabel = (date: string) => new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${date}T12:00:00`));
export function TemporaryAssignments({ print, principal }: { print: (doc: ReactNode) => void; principal: string }) {
  const fetchAccounts = useServerFn(getCircularRecipients);
  const [people, setPeople] = useState<TemporaryPerson[]>([]);
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [edit, setEdit] = useState<RecordRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [absenceSuggestions, setAbsenceSuggestions] = useState<{key:string;name:string;title:string;from:string;to:string;days:number}[]>([]);
  const load = async () => {
    const { data, error } = await supabase.from('temporary_assignments').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    setRows(data ?? []);
  };
  useEffect(() => { void (async () => {
    try {
      const [teachers, staff, accounts] = await Promise.all([supabase.from('teachers').select('id,full_name,national_id,user_id'), supabase.from('staff').select('id,full_name,national_id,user_id,position'), fetchAccounts()]);
      if (teachers.error || staff.error) throw new Error('تعذر تحميل دليل المنسوبين.');
      setPeople(temporaryPeople(teachers.data ?? [], staff.data ?? [], accounts));
      const [teacherAbsences, staffAbsences, currentAssignments] = await Promise.all([
        supabase.from('teacher_absences').select('teacher_id,absence_date').eq('leave_uploaded', true).order('absence_date'),
        supabase.from('staff_absences').select('teacher_id,absence_date').eq('leave_uploaded', true).order('absence_date'),
        supabase.from('assignments').select('person_name,category,start_date,end_date,expires_on'),
      ]);
      if (teacherAbsences.error || staffAbsences.error || currentAssignments.error) throw new Error('تعذّر فحص الإجازات والتكليفات الإدارية.');
      const adminTitles = ['وكيل','موجه طلابي','رائد النشاط'];
      const directory = [
        ...(teachers.data ?? []).map(p => ({id:p.id,name:p.full_name,title:'معلم'})),
        ...(staff.data ?? []).map(p => ({id:p.id,name:p.full_name,title:p.position || 'إداري'})),
      ];
      const absences = [
        ...(teacherAbsences.data ?? []).map(x => ({id:x.teacher_id,date:x.absence_date})),
        ...(staffAbsences.data ?? []).map(x => ({id:x.teacher_id,date:x.absence_date})),
      ];
      const todayKey = new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Riyadh'});
      const suggestions = directory.flatMap(person => {
        const role = (currentAssignments.data ?? []).find(a => a.person_name.trim() === person.name.trim() && adminTitles.some(t => a.category.includes(t)) && (!a.end_date || a.end_date >= todayKey) && (!a.expires_on || a.expires_on >= todayKey));
        if (!role) return [];
        const dates = [...new Set(absences.filter(x=>x.id===person.id).map(x=>x.date))].sort();
        if (dates.length < 3) return [];
        const recent = dates.filter(d => {
          const age = (new Date(todayKey+'T12:00:00').getTime()-new Date(d+'T12:00:00').getTime())/86400000;
          return age >= 0 && age <= 14;
        });
        let streak: string[] = [], best: string[] = [];
        for (const date of recent) {
          const previous = streak[streak.length - 1];
          const consecutive = previous && (new Date(date+'T12:00:00').getTime()-new Date(previous+'T12:00:00').getTime())===86400000;
          streak = consecutive ? [...streak,date] : [date];
          if (streak.length > best.length) best = streak;
        }
        if (best.length < 3) return [];
        return [{key:person.id,name:person.name,title:role.category,from:best[0]??"",to:best[best.length-1]??"",days:best.length}];
      });
      setAbsenceSuggestions(suggestions);
      await load();
    } catch { setError('تعذر تحميل التكليفات أو قائمة المنسوبين. أعد فتح القسم.'); }
    finally { setLoading(false); }
  })(); }, []);
  const save = async () => {
    if (!draft) return;
    const message = validateTemporaryAssignment(draft);
    if (message) { toast.error(message); return; }
    setBusy(true);
    try {
      const result = edit ? await supabase.from('temporary_assignments').update(draft).eq('id', edit.id).eq('updated_at', edit.updated_at).select().maybeSingle() : await supabase.from('temporary_assignments').insert(draft).select().single();
      if (result.error) throw result.error;
      if (!result.data) { toast.error('تغير التكليف من جهاز آخر؛ أعد فتحه قبل التعديل.'); return; }
      await load(); setDraft(null); setEdit(null); toast.success('حُفظ التكليف المؤقت.');
    } catch { toast.error('تعذر حفظ التكليف؛ بقيت بياناتك في النموذج.'); }
    finally { setBusy(false); }
  };
  return <section dir="rtl" className="space-y-5">
    <style>{`@media print{body.printing .print-doc:has(.temporary-document){border:0;padding:0;min-height:0;overflow:visible}.temporary-document .temporary-body{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.8}.temporary-document .temporary-signatures{break-inside:avoid;display:flex;justify-content:space-between;gap:10mm;margin-top:10mm}}`}</style>
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-display text-2xl text-primary"><CalendarDays className="size-6 text-gold" />التكليفات المؤقتة</h2><Button disabled={loading || !!error} onClick={() => { setEdit(null); setDraft(blank()); }}><Plus />تكليف مؤقت جديد</Button></div>
    {loading ? <p role="status" className="text-muted-foreground">جارٍ التحميل…</p> : error ? <p role="alert" className="text-destructive">{error}</p> : null}
    {absenceSuggestions.length > 0 && <section className="rounded-xl border border-gold/40 bg-gold/5 p-4 space-y-3"><div><h3 className="font-bold">اقتراحات تكليف مؤقت بسبب إجازة مسجلة</h3><p className="mt-1 text-xs text-muted-foreground">تظهر عند وجود إجازة مرفوعة لثلاثة أيام أو أكثر خلال آخر ١٤ يومًا لمن لديه تكليف إداري ساري. لا يُنشأ أي تكليف تلقائيًا.</p></div>{absenceSuggestions.map(item=><article key={item.key} className="rounded-lg border bg-card p-3"><b>{item.name}</b><p className="mt-1 text-xs text-muted-foreground">{item.title} · {item.days} أيام مسجلة · {dateLabel(item.from)} — {dateLabel(item.to)}</p><Button size="sm" className="mt-3" onClick={()=>{setEdit(null);setDraft({...blank(),job_title:item.title,start_date:item.from,end_date:item.to,duration:"من "+dateLabel(item.from)+" إلى "+dateLabel(item.to),body:"بناءً على الإجازة المسجلة للمنسوب "+item.name+"، يُقترح تكليف من ينوب عنه بمهام "+item.title+" خلال الفترة المحددة أعلاه."});}}>إصدار تكليف مؤقت <Plus className="size-4"/></Button></article>)}</section>}
    {draft && <form onSubmit={e => { e.preventDefault(); void save(); }} className="space-y-4 border-y border-border py-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm">اسم المكلف<select aria-label="اسم المكلف بالتكليف المؤقت" className={input} value={draft.person_key} required onChange={e => { const person = people.find(p => p.key === e.target.value); if (person) setDraft({ ...draft, person_key: person.key, person_name: person.name, national_id: person.nationalId, job_title: person.jobTitle }); }}><option value="">اختر من القائمة</option>{!people.some(p => p.key === draft.person_key) && draft.person_key && <option value={draft.person_key}>{draft.person_name}</option>}{people.map(p => <option key={p.key} value={p.key}>{p.name} — {p.jobTitle}</option>)}</select></label>
        <label className="text-sm">السجل المدني<input className={input} aria-label="السجل المدني للتكليف المؤقت" readOnly value={draft.national_id} placeholder="غير مسجل في بيانات المنسوب" /></label>
        <label className="text-sm">الوظيفة<input className={input} readOnly value={draft.job_title} /></label>
        <label className="text-sm">تاريخ بداية التكليف<input className={input} required type="date" value={draft.start_date} onChange={e => setDraft({ ...draft, start_date: e.target.value })} /></label>
        <label className="text-sm">تاريخ نهاية التكليف<input className={input} required type="date" min={draft.start_date} value={draft.end_date} onChange={e => setDraft({ ...draft, end_date: e.target.value })} /></label>
        <label className="text-sm">مدة التكليف<input className={input} required value={draft.duration} onChange={e => setDraft({ ...draft, duration: e.target.value })} /></label>
      </div>
      <label className="block text-sm">نص التكليف<textarea className="mt-1 min-h-48 w-full rounded-md border border-border bg-background p-3 text-sm leading-7" required value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} /></label>
      <div className="flex gap-2"><Button type="submit" disabled={busy}><Save />حفظ التكليف المؤقت</Button><Button type="button" variant="outline" disabled={busy} onClick={() => { setDraft(null); setEdit(null); }}>إلغاء</Button></div>
    </form>}
    <div className="grid gap-3 sm:grid-cols-2">{rows.map(row => <article key={row.id} className="min-w-0 rounded-lg border border-border bg-card p-4"><h3 className="font-bold text-primary">{row.person_name}</h3><p className="mt-1 text-sm text-muted-foreground">{row.job_title} · {row.duration}</p><p className="mt-2 text-xs text-muted-foreground">{dateLabel(row.start_date)} — {dateLabel(row.end_date)}</p><div className="mt-3 flex gap-2"><Button variant="outline" size="sm" onClick={() => print(<TemporaryAssignmentDocument row={row} principal={principal} />)}><Printer />طباعة</Button><Button variant="ghost" size="icon" title="تعديل التكليف" aria-label={`تعديل تكليف ${row.person_name}`} onClick={() => { const { id, updated_at, ...values } = row; setEdit(row); setDraft(values); }}><Pencil /></Button><Button variant="ghost" size="icon" title="حذف التكليف" aria-label={`حذف تكليف ${row.person_name}`} onClick={async () => { if (!confirm('حذف هذا التكليف المؤقت؟')) return; const result = await supabase.from('temporary_assignments').delete().eq('id', row.id).eq('updated_at', row.updated_at).select().maybeSingle(); if (result.error || !result.data) { toast.error('تعذر الحذف أو تغير التكليف؛ أعد فتح القسم.'); return; } await load(); }}><Trash2 /></Button></div></article>)}</div>
    {!loading && !error && !rows.length && <p className="py-6 text-center text-muted-foreground">لا توجد تكليفات مؤقتة محفوظة.</p>}
  </section>;
}
function TemporaryAssignmentDocument({ row, principal }: { row: RecordRow; principal: string }) {
  return <div className="temporary-document"><PrintHeader title="قرار تكليف مؤقت" /><table><thead><tr><th>اسم المكلف</th><th>السجل المدني</th><th>الوظيفة</th></tr></thead><tbody><tr><td>{row.person_name}</td><td>{row.national_id || 'غير مسجل'}</td><td>{row.job_title}</td></tr></tbody></table><table><tbody><tr><th>بداية التكليف</th><td>{dateLabel(row.start_date)}</td><th>نهاية التكليف</th><td>{dateLabel(row.end_date)}</td></tr><tr><th>مدة التكليف</th><td colSpan={3}>{row.duration}</td></tr></tbody></table><div className="temporary-body">{row.body}</div><div className="temporary-signatures"><div>المكلف: <b>{row.person_name}</b><p>التوقيع: …………………………</p></div><div>مدير المدرسة: <b>{principal || '…………………………'}</b><p>التوقيع: …………………………</p></div></div></div>;
}