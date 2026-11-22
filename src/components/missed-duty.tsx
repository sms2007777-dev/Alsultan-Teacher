import { useEffect, useState } from 'react';
import { AlertTriangle, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { supabase } from '@/integrations/supabase/client';
import { missedDutyMinutes } from '@/lib/missed-duty';
export function MissedDuty({ onSaved }: { onSaved:()=>void }) {
  const today=new Date().toLocaleDateString('en-CA');
  const [date,setDate]=useState(today),[minutes,setMinutes]=useState(''),[note,setNote]=useState('');
  const [person,setPerson]=useState<string|null>(null),[busy,setBusy]=useState(false);
  useEffect(()=>{let alive=true;setPerson(null);void supabase.from('duty_roster').select('person_name').eq('duty_date',date).maybeSingle().then(({data,error})=>{if(alive)setPerson(error?'تعذر تحميل المناوب':data?.person_name??'لا توجد مناوبة مسندة');});return()=>{alive=false;};},[date]);
  const save=async()=>{
    const value=missedDutyMinutes(minutes);if(value===null){toast.error('أدخل دقائق صحيحة من ١ إلى ١٤٤٠');return;}
    setBusy(true);const {error}=await supabase.rpc('record_missed_duty',{_date:date,_minutes:value,_note:note});setBusy(false);
    if(error){toast.error(error.message);return;}toast.success('سُجل عدم حضور المناوبة وأضيفت الدقائق إلى التأخر');setMinutes('');onSaved();
  };
  const input='w-full rounded-md border border-input bg-background px-3 py-2 text-sm';
  return <section className="space-y-4 border-y border-border py-5" aria-label="تسجيل عدم حضور المناوبة"><h2 className="flex items-center gap-2 text-lg font-bold"><AlertTriangle className="h-5 w-5 text-gold"/>عدم حضور المناوبة</h2><div className="grid gap-3 sm:grid-cols-3"><label className="space-y-2 text-sm">تاريخ المناوبة<input aria-label="تاريخ عدم حضور المناوبة" type="date" max={today} value={date} onChange={e=>setDate(e.target.value)} className={input}/></label><div className="space-y-2 text-sm"><span>المناوب المسند</span><p className="rounded-md bg-muted px-3 py-2 font-bold" aria-live="polite">{person??'جارٍ تحميل المناوب'}</p></div><label className="space-y-2 text-sm">الدقائق<input aria-label="دقائق عدم حضور المناوبة" type="number" min={1} max={1440} value={minutes} onChange={e=>setMinutes(e.target.value)} className={input}/></label></div><label className="block space-y-2 text-sm">ملاحظات<input aria-label="ملاحظات عدم حضور المناوبة" value={note} onChange={e=>setNote(e.target.value)} className={input}/></label><Button disabled={busy||!person||person==='لا توجد مناوبة مسندة'} onClick={()=>void save()}><Save/>حفظ عدم الحضور والدقائق</Button></section>;
}