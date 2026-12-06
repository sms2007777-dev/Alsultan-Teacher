import { countedAbsences } from "@/lib/absence-accountability";
import { useEffect, useState } from 'react';
import { includedAttendancePeople } from '@/lib/attendance-roster-browser';
import { createPortal } from 'react-dom';
import { FileCheck2, Pencil, Printer, Save, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { ar, dayName, hijri, todayIso } from '@/lib/accountability';
import { printPage } from '@/lib/print';
import { deductionCandidates, deductionDates, deductionSnapshot, type DeductionAbsence, type DeductionPerson } from '@/lib/absence-deduction';

type Decision = Database['public']['Tables']['absence_deduction_decisions']['Row'];
const input = 'mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm';
function DecisionDocument({ row }: { row: Decision }) {
  return <article className="deduction-document" dir="rtl">
    <PrintHeader title="قرار حسم غياب" />
    <table><tbody><tr><th>المدرسة</th><td colSpan={5}>{row.school_name}</td></tr><tr><th>السجل المدني</th><td colSpan={5}>{ar(row.national_id)}</td></tr>
      <tr>{['الاسم','التخصص','المستوى / الرتبة','الدرجة','رقم الوظيفة','عدد أيام الغياب'].map(h=><th key={h}>{h}</th>)}</tr>
      <tr><td>{row.person_name}</td><td>{row.specialty || '—'}</td><td>{row.rank || '—'}</td><td>{ar(row.grade) || '—'}</td><td>{ar(row.job_number) || '—'}</td><td>{ar(row.absence_dates.length)}</td></tr>
      <tr><th colSpan={2}>الأيام الواجب حسمها بالتاريخ</th><td colSpan={4}>{deductionDates(row.absence_dates).map(d=><div key={d}>{dayName(d)} · {hijri(d)}</div>)}</td></tr>
    </tbody></table>
    <div className="deduction-letter">{row.letter_text}</div>
    <p className="deduction-center">والله الموفق</p>
    <div className="deduction-sign"><strong>الرئيس المباشر</strong><p>الاسم: {row.principal_name}</p><p>التوقيع: ………………………</p><p>الختم: ………………………</p><p>التاريخ: {hijri(row.decision_date)}</p></div>
    {row.closing_text && <div className="deduction-letter">{row.closing_text}</div>}
  </article>;
}
export function AbsenceDeductions() {
  const [date,setDate] = useState(todayIso());
  const [people,setPeople] = useState<DeductionPerson[]>([]);
  const [absences,setAbsences] = useState<DeductionAbsence[]>([]);
  const [records,setRecords] = useState<Decision[]>([]);
  const [defaultText,setDefaultText] = useState('');
  const [template,setTemplate] = useState(false);
  const [form,setForm] = useState<Decision | null>(null);
  const [preview,setPreview] = useState(false);
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [msg,setMsg] = useState('');
  const [school,setSchool] = useState({ school_name:'',principal_name:'' });
  async function load() {
    setLoading(true);
    const responses = await Promise.all([
      supabase.from('teachers').select('id,full_name,national_id,specialization'),
      supabase.from('staff').select('id,full_name,national_id,position'),
      supabase.from('teacher_absences').select('teacher_id,absence_date,excused,excuse_note').order('absence_date',{ascending:false}),
      supabase.from('staff_absences').select('teacher_id,absence_date,excused,excuse_note').order('absence_date',{ascending:false}),
      supabase.from('absence_deduction_decisions').select('*').order('created_at',{ascending:false}),
      supabase.from('absence_deduction_settings').select('letter_text').eq('id',1).maybeSingle(),
      supabase.from('school_profile').select('school_name,print_school,principal_name').eq('id',1).maybeSingle(),
    ]);
    const [t,s,a,b,r,settings,profile] = responses;
    if (responses.some(x=>x.error)) { setMsg('تعذّر تحميل بيانات قرارات الحسم');setLoading(false);return; }
    try { setPeople((await includedAttendancePeople([...(t.data??[]).map(p=>({...p,specialty:p.specialization,staff:false})),...(s.data??[]).map(p=>({...p,specialty:p.position,staff:true}))])).sort((a,b)=>a.full_name.localeCompare(b.full_name,'ar'))); } catch { setMsg('تعذر تحميل استبعادات الدوام'); setLoading(false); return; }
    setAbsences(countedAbsences([...(a.data??[]).map(r=>({...r,staff:false})),...(b.data??[]).map(r=>({...r,staff:true}))]));
    setRecords(r.data??[]);setDefaultText(settings.data?.letter_text??'');
    if(profile.data) setSchool({school_name:profile.data.print_school||profile.data.school_name,principal_name:profile.data.principal_name});
    setLoading(false);
  }
  useEffect(()=>{void load();},[]);
  const candidates = deductionCandidates(people,absences,date);
  const personDates = form ? absences.filter(a=>a.teacher_id===form.person_id && a.staff===form.is_staff) : [];
  function create(key:string) {
    const p = candidates.find(p=>`${p.staff?'s':'t'}:${p.id}`===key);if(!p)return;
    const now = new Date().toISOString();
    setForm({id:'',person_id:p.id,is_staff:p.staff,person_name:p.full_name,national_id:p.national_id,specialty:p.specialty,...school,rank:'',grade:'',job_number:'',absence_dates:[date],decision_date:todayIso(),letter_text:deductionSnapshot(defaultText),closing_text:'',created_by:'',created_at:now,updated_at:now});setPreview(false);setMsg('');
  }
  async function save() {
    if(!form)return;
    if(!form.letter_text.trim() || !form.absence_dates.length) {setMsg('ألصق نص الخطاب واختر أيام الغياب');return;}
    setBusy(true);setMsg('');
    const {id,created_by,created_at,updated_at,...data}=form;
    const payload={...data,absence_dates:deductionDates(form.absence_dates)};
    const result=id ? await supabase.from('absence_deduction_decisions').update(payload).eq('id',id).eq('updated_at',updated_at).select('*').maybeSingle() : await supabase.from('absence_deduction_decisions').insert(payload).select('*').single();
    setBusy(false);
    if(result.error || !result.data){setMsg('تعذّر الحفظ؛ قد يكون القرار تغير أو حُذف يوم الغياب. أعد فتحه ثم حاول مجددًا');return;}
    const saved = result.data;
    setForm(saved);setRecords(prev=>[saved,...prev.filter(r=>r.id!==saved.id)]);setMsg('تم حفظ قرار الحسم');
  }
  async function print() {
    if(!form?.id)return;setPreview(true);
    await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    await document.fonts.ready;
    await Promise.all(Array.from(document.querySelectorAll<HTMLImageElement>('.deduction-print img')).map(i=>i.decode()));
    document.body.classList.add('printing-deduction');
    window.addEventListener('afterprint',()=>document.body.classList.remove('printing-deduction'),{once:true});
    printPage();setTimeout(()=>document.body.classList.remove('printing-deduction'),8000);
  }
  const set = (key: keyof Decision,value:string)=>setForm(prev=>prev?{...prev,[key]:value}:prev);
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-2xl">قرارات الحسم</h2><Button variant="outline" onClick={()=>setTemplate(!template)}><Pencil className="size-4"/>نص الخطاب الافتراضي</Button></div>
    {template && <div className="space-y-3 border-y border-border py-4"><label className="block text-sm">نص الخطاب للقرارات الجديدة<textarea aria-label="نص الخطاب الافتراضي" className={input} rows={8} value={defaultText} onChange={e=>setDefaultText(e.target.value)}/></label><Button disabled={busy} onClick={async()=>{setBusy(true);const {error}=await supabase.from('absence_deduction_settings').upsert({id:1,letter_text:defaultText,updated_at:new Date().toISOString()});setBusy(false);setMsg(error?'تعذّر حفظ النص':'تم حفظ النص للقرارات الجديدة فقط');if(!error)setTemplate(false);}}><Save className="size-4"/>حفظ النص الافتراضي</Button></div>}
    {loading ? <p>جارٍ التحميل…</p> : <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">يوم الغياب<input aria-label="يوم الغياب" type="date" className={input} value={date} onChange={e=>{if(e.target.value)setDate(e.target.value);}}/><span className="text-xs text-muted-foreground">{hijri(date)}</span></label><label className="text-sm">الغائب<select aria-label="الغائب" className={input} value="" onChange={e=>create(e.target.value)}><option value="">اختر الاسم لإنشاء قرار</option>{candidates.map(p=><option key={`${p.staff}:${p.id}`} value={`${p.staff?'s':'t'}:${p.id}`}>{p.full_name}{p.staff?' — إداري':''}</option>)}</select>{!candidates.length&&<span className="text-xs text-muted-foreground">لا يوجد غياب مسجل لهذا اليوم</span>}</label></div>}
    {msg&&<p role="status" className="text-sm">{msg}</p>}
    {form&&<div className="space-y-4 border-y border-border py-5"><div className="flex flex-wrap justify-between gap-3"><h3 className="font-display text-xl">{form.person_name}</h3><Button variant="ghost" size="icon" aria-label="إغلاق القرار" onClick={()=>setForm(null)}><X/></Button></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{([['school_name','المدرسة'],['national_id','السجل المدني'],['specialty','التخصص'],['rank','المستوى / الرتبة'],['grade','الدرجة'],['job_number','رقم الوظيفة'],['principal_name','اسم الرئيس المباشر']] as const).map(([key,label])=><label key={key} className="text-sm">{label}<input className={input} value={form[key]} onChange={e=>set(key,e.target.value)}/></label>)}<label className="text-sm">تاريخ القرار<input aria-label="تاريخ القرار" type="date" className={input} value={form.decision_date} onChange={e=>{if(e.target.value)set('decision_date',e.target.value);}}/><span className="text-xs text-muted-foreground">{hijri(form.decision_date)}</span></label></div>
      <fieldset><legend className="mb-2 font-medium">الأيام الواجب حسمها · {ar(form.absence_dates.length)}</legend><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{deductionDates([...personDates.map(a=>a.absence_date),...form.absence_dates]).map(d=><label key={d} className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm"><input type="checkbox" checked={form.absence_dates.includes(d)} onChange={e=>setForm({...form,absence_dates:e.target.checked?deductionDates([...form.absence_dates,d]):form.absence_dates.filter(x=>x!==d)})}/><span>{dayName(d)} · {hijri(d)}{personDates.find(a=>a.absence_date===d)?.excused&&<span className="block text-xs text-muted-foreground">غياب بعذر</span>}</span></label>)}</div></fieldset>
      <label className="block text-sm">نص خطاب القرار<textarea aria-label="نص خطاب القرار" className={input} rows={10} value={form.letter_text} onChange={e=>set('letter_text',e.target.value)}/></label>
      <label className="block text-sm">الملاحظات وصور الخطاب<textarea className={input} rows={3} value={form.closing_text} onChange={e=>set('closing_text',e.target.value)}/></label>
      <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>void save()}><Save className="size-4"/>{busy?'جارٍ الحفظ…':'حفظ القرار'}</Button><Button variant="outline" onClick={()=>setPreview(!preview)}><FileCheck2 className="size-4"/>معاينة</Button><Button variant="outline" disabled={!form.id||busy||records.find(r=>r.id===form.id)!==form} onClick={()=>void print()}><Printer className="size-4"/>طباعة القرار المحفوظ</Button></div>
      {preview&&<DecisionDocument row={form}/>}</div>}
    <div className="divide-y divide-border border-y border-border">{records.map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><strong>{r.person_name}</strong><div className="mt-1 text-xs text-muted-foreground">{ar(r.absence_dates.length)} أيام · {hijri(r.decision_date)}</div></div><Button variant="outline" onClick={()=>{setForm(r);setPreview(false);setMsg('');}}><Pencil className="size-4"/>فتح القرار</Button></div>)}{!loading&&!records.length&&<p className="py-8 text-center text-muted-foreground">لا توجد قرارات محفوظة</p>}</div>
    {form&&preview&&createPortal(<div className="deduction-print"><DecisionDocument row={form}/></div>,document.body)}
  </section>;
}