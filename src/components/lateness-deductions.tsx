import { useEffect, useState } from 'react';
import { includedAttendancePeople } from '@/lib/attendance-roster-browser';
import { createPortal } from 'react-dom';
import { CheckCheck, FileCheck2, Pencil, Printer, Save, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { ar, hijri, todayIso } from '@/lib/accountability';
import { printPage } from '@/lib/print';
import { deductionAcademicRange, latenessEntitlement } from '@/lib/lateness-deduction';
import { DEFAULT_CALENDAR, type SchoolCalendar } from '@/lib/school-weeks';

type Decision = Database['public']['Tables']['lateness_deduction_decisions']['Row'];
type Person = { id: string; full_name: string; national_id: string; specialty: string; staff: boolean };
type Late = { teacher_id: string; late_date: string; minutes: number; excused: boolean; staff: boolean };
const input = 'mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm';
const TITLE = 'قرار حسم مجموع ساعات تأخر وخروج مبكر';

function DecisionDocument({ row }: { row: Decision }) {
  return <article className="deduction-document" dir="rtl">
    <PrintHeader title={TITLE}/>
    <table><tbody>
      <tr><th>المدرسة</th><td colSpan={5}>{row.school_name}</td></tr>
      <tr><th>السجل المدني</th><td colSpan={5}>{ar(row.national_id)}</td></tr>
      <tr>{['الاسم','التخصص','المستوى / الرتبة','الدرجة','رقم الوظيفة','العام الدراسي'].map(h=><th key={h}>{h}</th>)}</tr>
      <tr><td>{row.person_name}</td><td>{row.specialty || '—'}</td><td>{row.rank || '—'}</td><td>{ar(row.grade) || '—'}</td><td>{ar(row.job_number) || '—'}</td><td>{ar(row.academic_year)}هـ</td></tr>
      <tr><th colSpan={2}>فترة رصد التأخر والخروج المبكر</th><td colSpan={4}>من {hijri(row.period_from)} إلى {hijri(row.period_to)}</td></tr>
      <tr><th colSpan={2}>مجموع الدقائق بدون عذر</th><td colSpan={4}>{ar(row.total_minutes)} دقيقة · {ar(Math.floor(row.total_minutes/60))} ساعة و{ar(row.total_minutes%60)} دقيقة</td></tr>
      <tr><th colSpan={2}>أيام الحسم المنفذة سابقًا</th><td colSpan={4}>{ar(row.previous_days)}</td></tr>
      <tr><th colSpan={2}>الأيام الواجب حسمها بهذا القرار</th><td colSpan={4}><strong>{ar(row.deduction_days)}</strong></td></tr>
      <tr><th colSpan={2}>الدقائق المقابلة للحسم الحالي</th><td colSpan={4}>{ar(row.deduction_days*420)} دقيقة</td></tr>
    </tbody></table>
    <div className="deduction-letter">{row.letter_text}</div><p className="deduction-center">والله الموفق</p>
    <div className="deduction-sign"><strong>الرئيس المباشر</strong><p>الاسم: {row.principal_name}</p><p>التوقيع: ………………………</p><p>الختم: ………………………</p><p>التاريخ: {hijri(row.decision_date)}</p></div>
    {row.closing_text&&<div className="deduction-letter">{row.closing_text}</div>}
  </article>;
}

export function LatenessDeductions() {
  const [year,setYear]=useState(1448);
  const [calendar,setCalendar]=useState<SchoolCalendar>(DEFAULT_CALENDAR);
  const [people,setPeople]=useState<Person[]>([]);
  const [lates,setLates]=useState<Late[]>([]);
  const [records,setRecords]=useState<Decision[]>([]);
  const [school,setSchool]=useState({school_name:'',principal_name:''});
  const [defaultText,setDefaultText]=useState('');
  const [template,setTemplate]=useState(false);
  const [form,setForm]=useState<Decision|null>(null);
  const [preview,setPreview]=useState(false);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [msg,setMsg]=useState('');
  async function load() {
    setLoading(true);
    const results=await Promise.all([
      supabase.from('teachers').select('id,full_name,national_id,specialization'),
      supabase.from('staff').select('id,full_name,national_id,position'),
      supabase.from('teacher_lateness').select('teacher_id,late_date,minutes,excused').order('late_date').limit(10000),
      supabase.from('staff_lateness').select('teacher_id,late_date,minutes,excused').order('late_date').limit(10000),
      supabase.from('lateness_deduction_decisions').select('*').order('created_at',{ascending:false}),
      supabase.from('lateness_deduction_settings').select('letter_text').eq('id',1).maybeSingle(),
      supabase.from('school_profile').select('school_name,print_school,principal_name').eq('id',1).maybeSingle(),
      supabase.from('school_calendar').select('*').eq('id',1).maybeSingle(),
    ]);
    if(results.some(r=>r.error)){setMsg('تعذّر تحميل قرارات حسم التأخر');setLoading(false);return;}
    const [t,s,a,b,r,settings,profile,cal]=results;
    try { setPeople((await includedAttendancePeople([...(t.data??[]).map(p=>({...p,specialty:p.specialization,staff:false})),...(s.data??[]).map(p=>({...p,specialty:p.position,staff:true}))])).sort((a,b)=>a.full_name.localeCompare(b.full_name,'ar'))); } catch { setMsg('تعذر تحميل استبعادات الدوام'); setLoading(false); return; }
    setLates([...(a.data??[]).map(l=>({...l,staff:false})),...(b.data??[]).map(l=>({...l,staff:true}))]);
    setRecords(r.data??[]);setDefaultText(settings.data?.letter_text??'');
    if(profile.data)setSchool({school_name:profile.data.print_school||profile.data.school_name,principal_name:profile.data.principal_name});
    if(cal.data)setCalendar({...cal.data,holidays:cal.data.holidays as SchoolCalendar['holidays'],week_overrides:(cal.data.week_overrides ?? {}) as NonNullable<SchoolCalendar['week_overrides']>});
    setLoading(false);
  }
  useEffect(()=>{void load();},[]);
  const range=deductionAcademicRange(calendar,year);
  const totals=people.map(p=>{
    const totalMinutes=lates.filter(l=>l.teacher_id===p.id&&l.staff===p.staff&&!l.excused&&l.late_date>=range.from&&l.late_date<=range.to).reduce((n,l)=>n+l.minutes,0);
    const previousDays=records.filter(r=>r.person_id===p.id&&r.is_staff===p.staff&&r.academic_year===year&&r.executed_at).reduce((n,r)=>n+r.deduction_days,0);
    return {...p,totalMinutes,previousDays,...latenessEntitlement(totalMinutes,previousDays)};
  }).filter(p=>p.dueDays>0);
  function create(key:string) {
    const p=totals.find(p=>`${p.staff?'s':'t'}:${p.id}`===key);if(!p)return;
    const existing=records.find(r=>r.person_id===p.id&&r.is_staff===p.staff&&r.academic_year===year&&!r.executed_at);
    if(existing){setForm(existing);setMsg('يوجد قرار محفوظ لم يُنفذ بعد؛ يمكنك تحديثه قبل تأكيد التنفيذ');setPreview(false);return;}
    const now=new Date().toISOString();
    setForm({id:'',person_id:p.id,is_staff:p.staff,person_name:p.full_name,national_id:p.national_id,specialty:p.specialty,...school,rank:'',grade:'',job_number:'',academic_year:year,period_from:range.from,period_to:range.to,total_minutes:p.totalMinutes,previous_days:p.previousDays,deduction_days:p.dueDays,decision_date:todayIso(),letter_text:defaultText,closing_text:'',executed_at:null,executed_by:null,created_by:'',created_at:now,updated_at:now});setPreview(false);setMsg('');
  }
  async function save(execute=false) {
    if(!form||form.executed_at)return;
    if(!form.letter_text.trim()){setMsg('ألصق نص خطاب القرار أولًا');return;}
    if(execute&&(!form.id||!window.confirm(`تأكيد تنفيذ حسم ${ar(form.deduction_days)} يوم للمنسوب ${form.person_name}؟ لن تُحسب هذه الأيام مرة أخرى.`)))return;
    setBusy(true);setMsg('');
    const payload=JSON.parse(JSON.stringify(form));
    const {data,error}=form.id ? await supabase.rpc('save_lateness_deduction',{_id:form.id,_expected:form.updated_at,_data:payload,_execute:execute}) : await supabase.rpc('create_lateness_deduction',{_data:payload});
    setBusy(false);
    if(error||!data){setMsg('تعذّر الحفظ أو تغير المجموع؛ أعد فتح القرار واحفظه وراجعه قبل تأكيد التنفيذ');return;}
    setForm(data);await load();setMsg(execute?'تم تأكيد تنفيذ الحسم؛ لن يتكرر في القرارات التالية':'تم حفظ القرار؛ لم يُسجل الحسم كمنفذ');
  }
  async function print() {
    if(!form?.id)return;setPreview(true);
    await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    await document.fonts.ready;
    await Promise.all(Array.from(document.querySelectorAll<HTMLImageElement>('.deduction-print img')).map(i=>i.decode()));
    document.body.classList.add('printing-deduction');window.addEventListener('afterprint',()=>document.body.classList.remove('printing-deduction'),{once:true});printPage();setTimeout(()=>document.body.classList.remove('printing-deduction'),8000);
  }
  const set=(key:keyof Decision,value:string)=>setForm(prev=>prev?{...prev,[key]:value}:prev);
  const unchanged=!!form?.id&&records.some(r=>r.id===form.id&&JSON.stringify(r)===JSON.stringify(form));
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-2xl leading-relaxed">حسم مجموع التأخر والخروج المبكر</h2><Button variant="outline" onClick={()=>setTemplate(!template)}><Pencil/>نص الخطاب الافتراضي</Button></div>
    {template&&<div className="space-y-3 border-y border-border py-4"><label className="block text-sm">نص الخطاب للقرارات الجديدة<textarea aria-label="نص حسم التأخر الافتراضي" className={input} rows={8} value={defaultText} onChange={e=>setDefaultText(e.target.value)}/></label><Button disabled={busy} onClick={async()=>{setBusy(true);const {error}=await supabase.from('lateness_deduction_settings').upsert({id:1,letter_text:defaultText,updated_at:new Date().toISOString()});setBusy(false);setMsg(error?'تعذّر حفظ النص':'تم حفظ النص للقرارات الجديدة فقط');if(!error)setTemplate(false);}}><Save/>حفظ النص الافتراضي</Button></div>}
    <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">العام الدراسي<select aria-label="عام حسم التأخر" className={input} value={year} onChange={e=>{setYear(Number(e.target.value));setForm(null);setPreview(false);}}>{[1448,1447,1446].map(y=><option key={y} value={y}>{ar(y)}هـ</option>)}</select><span className="mt-2 block text-xs text-muted-foreground">{hijri(range.from)} — {hijri(range.to)}</span></label><label className="text-sm">المستحق لقرار الحسم<select aria-label="المستحق لقرار الحسم" className={input} value="" disabled={loading} onChange={e=>create(e.target.value)}><option value="">اختر الاسم لإنشاء قرار</option>{totals.map(p=><option key={`${p.staff}:${p.id}`} value={`${p.staff?'s':'t'}:${p.id}`}>{p.full_name} — {ar(p.totalMinutes)} دقيقة — {ar(p.dueDays)} يوم</option>)}</select><span className="mt-2 block text-xs text-muted-foreground">جميع أنواع التأخر بدون عذر · كل ٤٢٠ دقيقة = يوم حسم</span></label></div>
    {!loading&&!totals.length&&<p className="text-sm text-muted-foreground">لا يوجد مستحق لقرار حسم جديد خلال هذا العام</p>}
    {msg&&<p role="status" className="text-sm">{msg}</p>}
    {form&&<div className="space-y-4 border-y border-border py-5"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-display text-xl">{form.person_name}</h3><Button variant="ghost" size="icon" aria-label="إغلاق قرار التأخر" onClick={()=>{setForm(null);setPreview(false);}}><X/></Button></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{([['المجموع بالدقائق',form.total_minutes],['المحسوم المنفذ سابقًا',form.previous_days],['أيام الحسم بهذا القرار',form.deduction_days],['الدقائق المتبقية',form.total_minutes%420]] as const).map(([label,value])=><div key={label} className="border-b border-border pb-3"><p className="text-xs text-muted-foreground">{label}</p><strong className="mt-2 block text-xl text-primary">{ar(value)}</strong></div>)}</div>
      {form.executed_at&&<p className="text-sm font-medium text-primary">تم تنفيذ الحسم بتاريخ {hijri(form.executed_at.slice(0,10))}</p>}
      <fieldset disabled={!!form.executed_at} className="space-y-4"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{([['school_name','المدرسة'],['national_id','السجل المدني'],['specialty','التخصص'],['rank','المستوى / الرتبة'],['grade','الدرجة'],['job_number','رقم الوظيفة'],['principal_name','اسم الرئيس المباشر']] as const).map(([key,label])=><label key={key} className="text-sm">{label}<input className={input} value={form[key]} onChange={e=>set(key,e.target.value)}/></label>)}<label className="text-sm">تاريخ القرار<input aria-label="تاريخ قرار التأخر" type="date" className={input} value={form.decision_date} onChange={e=>{if(e.target.value)set('decision_date',e.target.value);}}/><span className="text-xs text-muted-foreground">{hijri(form.decision_date)}</span></label></div>
        <label className="block text-sm">نص خطاب القرار<textarea aria-label="نص خطاب قرار التأخر" className={input} rows={10} value={form.letter_text} onChange={e=>set('letter_text',e.target.value)}/></label><label className="block text-sm">الملاحظات وصور الخطاب<textarea className={input} rows={3} value={form.closing_text} onChange={e=>set('closing_text',e.target.value)}/></label></fieldset>
      <div className="flex flex-wrap gap-2">{!form.executed_at&&<><Button disabled={busy} onClick={()=>void save()}><Save/>حفظ القرار</Button><Button variant="outline" disabled={busy||!unchanged} onClick={()=>void save(true)}><CheckCheck/>تأكيد تنفيذ الحسم</Button></>}<Button variant="outline" onClick={()=>setPreview(!preview)}><FileCheck2/>معاينة</Button><Button variant="outline" disabled={busy||!unchanged} onClick={()=>void print()}><Printer/>طباعة القرار المحفوظ</Button></div>
      {preview&&<DecisionDocument row={form}/>}</div>}
    <div className="divide-y divide-border border-y border-border">{records.filter(r=>r.academic_year===year).map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><strong>{r.person_name}</strong><div className="mt-1 text-xs text-muted-foreground">{ar(r.deduction_days)} يوم · {hijri(r.decision_date)} · {r.executed_at?'حسم منفذ':'بانتظار تنفيذ الحسم'}</div></div><Button variant="outline" onClick={()=>{setForm(r);setPreview(false);setMsg('');}}><Pencil/>فتح القرار</Button></div>)}</div>
    {form&&preview&&createPortal(<div className="deduction-print"><DecisionDocument row={form}/></div>,document.body)}
  </section>;
}