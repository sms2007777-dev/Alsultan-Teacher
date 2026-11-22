import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { AlertTriangle, CalendarDays, Loader2, Printer, RefreshCw, Save, Search, WandSparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { PrintHeader } from './print-header';
import { printPage } from '@/lib/print';
import { dutySemesterQuery, type DutySemesterData } from '@/lib/duty-semester-data';
import { saveDutySemester } from '@/lib/duty-semester.functions';
import { allocateSemesterDuty, dutyCounts, dutyEligibility, dutyPersonKey, dutyRowKey, type DutyTargets, type SemesterDuty } from '@/lib/duty-allocation';
import { ar, DAYS } from '@/lib/schedule-utils';
import { parseDate } from '@/lib/school-weeks';

const input='w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm';
const dateLabel=(d:string)=>new Date(d+'T12:00:00').toLocaleDateString('ar-SA-u-ca-islamic-umalqura',{day:'numeric',month:'long',year:'numeric'});
export function DutySemester({userId,onSaved}:{userId:string;onSaved:()=>void}) {
  const {data}=useSuspenseQuery(dutySemesterQuery(userId));
  return <SemesterEditor key={`${data.settings?.updated_at??'new'}-${JSON.stringify(data.rows)}`} data={data} userId={userId} onSaved={onSaved} />;
}
function SemesterEditor({data,userId,onSaved}:{data:DutySemesterData;userId:string;onSaved:()=>void}) {
  const queryClient=useQueryClient();
  const save=useServerFn(saveDutySemester);
  const days=data.days;
  const daySet=useMemo(()=>new Set(days),[days]);
  const savedRows=data.rows.filter(r=>daySet.has(r.duty_date));
  const [rows,setRows]=useState<SemesterDuty[]>(savedRows);
  const savedTargets=data.settings?.targets as DutyTargets|null|undefined;
  const [targets,setTargets]=useState<DutyTargets>(()=>({...dutyCounts(savedRows,days),...(savedTargets??{})}));
  const [query,setQuery]=useState('');
  const [month,setMonth]=useState('all');
  const [common,setCommon]=useState(1);
  const [busy,setBusy]=useState(false);
  const [dirty,setDirty]=useState(false);
  const [printing,setPrinting]=useState(false);
  useEffect(()=>{
    const guard=(event:BeforeUnloadEvent)=>{if(dirty){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);
  },[dirty]);
  const actual=dutyCounts(rows,days);
  const manual=dutyCounts(rows.filter(r=>r.assignment_mode==='manual'),days);
  const totalTarget=data.people.reduce((sum,p)=>sum+(targets[dutyPersonKey(p)]??0),0);
  const missing=days.length-rows.length;
  const months=[...new Set(days.map(d=>d.slice(0,7)))];
  const shownDays=month==='all'?days:days.filter(d=>d.startsWith(month));
  const filtered=data.people.filter(p=>`${p.full_name} ${p.role}`.includes(query));
  const excess=data.people.filter(p=>(actual[dutyPersonKey(p)]??0)>(targets[dutyPersonKey(p)]??0));
  const changeTarget=(key:string,value:number)=>{setTargets({...targets,[key]:Math.min(300,Math.max(0,Math.floor(value||0)))});setDirty(true);};
  const assign=(date:string,key:string)=>{
    const next=rows.filter(r=>r.duty_date!==date);
    const person=data.people.find(p=>dutyPersonKey(p)===key);
    if(person) {
      next.push({duty_date:date,person_id:person.id,person_name:person.full_name,is_staff:person.staff,status:'done',assignment_mode:'manual'});
      const count=next.filter(r=>dutyRowKey(r)===key).length;
      // Manual entries are always included in the visible assigned count, not silently added to the requested quota.
      if(count>(targets[key]??0))toast.warning('الإسناد اليدوي تجاوز العدد المطلوب؛ عدّل العدد قبل الحفظ');
    }
    next.sort((a,b)=>a.duty_date.localeCompare(b.duty_date));setRows(next);setDirty(true);
  };
  const distribute=()=>{
    const result=allocateSemesterDuty(days,data.people,data.schedule,targets,rows);
    setRows(result.rows);setDirty(true);
    if(result.excess.length)toast.warning('الإسنادات اليدوية تتجاوز أعداد بعض المنسوبين؛ راجع الأعداد');
    else if(result.gaps.length||result.unmet.length)toast.warning(`تم توزيع المتاح؛ ${ar(result.gaps.length)} يومًا غير مسند، و${ar(result.unmet.length)} منسوبًا لم يكتمل عدده وفق الأيام المتاحة`);
    else toast.success('اكتمل التوزيع وفق الأعداد مع الحفاظ على الإسنادات اليدوية');
  };
  const store=async()=>{
    setBusy(true);
    try {
      await save({data:{rows,targets,expectedRows:savedRows,expectedSettings:data.settings?.updated_at??null}});
      setDirty(false);await queryClient.invalidateQueries({queryKey:dutySemesterQuery(userId).queryKey});onSaved();toast.success('حُفظت مناوبة الفصل الثاني والأعداد');
    }catch(error){toast.error(error instanceof Error?error.message:'تعذر حفظ المناوبة');}finally{setBusy(false);}
  };
  const print=()=>{setPrinting(true);setTimeout(()=>{printPage();},150);};
  useEffect(()=>{const done=()=>setPrinting(false);window.addEventListener('afterprint',done);return()=>window.removeEventListener('afterprint',done);},[]);
  return <section className="space-y-6" aria-label="مناوبة الفصل الدراسي الثاني">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4"><div><h2 className="flex items-center gap-2 font-display text-2xl"><CalendarDays className="h-6 w-6 text-gold"/>مناوبة الفصل الدراسي الثاني</h2><p className="mt-2 text-xs leading-6 text-muted-foreground">العام ١٤٤٨هـ · من {dateLabel(days[0]??data.calendar.second_semester_start??'2027-01-17')} إلى {dateLabel(days.at(-1)??'2027-01-17')} · حسب التقويم المعتمد</p></div><Button variant="outline" size="icon" title="إعادة التحميل" aria-label="إعادة تحميل مناوبة الفصل" onClick={()=>{if(!dirty||confirm('تجاهل التغييرات غير المحفوظة وإعادة التحميل؟'))void queryClient.invalidateQueries({queryKey:dutySemesterQuery(userId).queryKey});}}><RefreshCw/></Button></div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[[days.length,'أيام الدراسة'],[totalTarget,'مجموع الأعداد المطلوبة'],[rows.length,'المناوبات المسندة'],[missing,'أيام غير مسندة']].map(([value,label])=><div key={String(label)} className="rounded-lg border border-border bg-card p-4"><strong className="block text-2xl text-primary">{ar(Number(value))}</strong><span className="mt-1 block text-xs text-muted-foreground">{label}</span></div>)}</div>
    <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={distribute}><WandSparkles/>توزيع الباقي تلقائيًا</Button><Button variant="outline" disabled={busy||!dirty||excess.length>0} onClick={()=>void store()}>{busy?<Loader2 className="animate-spin"/>:<Save/>}حفظ الفصل والأعداد</Button><Button variant="outline" onClick={print}><Printer/>طباعة الجدول</Button>{dirty&&<span className="self-center text-xs text-gold">تغييرات غير محفوظة</span>}</div>
    {(totalTarget!==days.length||excess.length>0)&&<div className="flex items-start gap-2 border-s-4 border-gold bg-muted p-3 text-sm leading-7"><AlertTriangle className="mt-1 h-4 w-4 shrink-0 text-gold"/><div>{totalTarget<days.length?`الأعداد المطلوبة أقل من أيام الدراسة بـ${ar(days.length-totalTarget)}؛ ستبقى أيام دون إسناد.`:totalTarget>days.length?`الأعداد المطلوبة تتجاوز الأيام بـ${ar(totalTarget-days.length)}؛ لن تُستكمل جميع الأعداد.`:''}{excess.length>0&&<p className="text-destructive">تجاوز العدد المحدد: {excess.map(p=>p.full_name).join('، ')}.</p>}</div></div>}
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-display text-lg font-bold">الأعداد لكل منسوب</h3><div className="flex items-center gap-2"><label className="text-xs" htmlFor="common-duty-count">عدد موحد</label><input id="common-duty-count" aria-label="عدد موحد للمناوبات" type="number" min={0} max={300} value={common} onChange={e=>setCommon(Number(e.target.value))} className={`${input} w-20`}/><Button variant="outline" onClick={()=>{setTargets(Object.fromEntries(data.people.map(p=>[dutyPersonKey(p),Math.max(0,Math.min(300,Math.floor(common)))])));setDirty(true);}}>تطبيق للجميع</Button></div></div>
      <div className="relative"><Search className="absolute end-3 top-3 h-4 w-4 text-muted-foreground"/><input aria-label="بحث المنسوبين" value={query} onChange={e=>setQuery(e.target.value)} placeholder="بحث بالاسم أو الوظيفة" className={`${input} pe-10`}/></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{filtered.map(p=>{
        const key=dutyPersonKey(p),eligibility=dutyEligibility(p,data.schedule),count=actual[key]??0,target=targets[key]??0;
        return <div key={key} className={`rounded-lg border bg-card p-4 ${count>target?'border-destructive':'border-border'}`}>
          <div className="text-sm font-bold leading-7">{p.full_name}</div><div className="text-xs text-muted-foreground">{p.role}</div>
          <div className="mt-2 text-xs leading-6 text-primary">{eligibility.count===0?'لا يوجد جدول · أي يوم':eligibility.anyDay?`${ar(eligibility.count)} حصص · أي يوم`:`${ar(eligibility.count)} حصة · السادسة: ${[...eligibility.sixthDays].map(d=>DAYS[d]).filter(Boolean).join('، ')||'لا توجد'}`}</div>
          <div className="mt-3 flex items-center justify-between gap-2"><label className="text-xs" htmlFor={`target-${key}`}>العدد المطلوب<input id={`target-${key}`} aria-label={`عدد مناوبات ${p.full_name}`} type="number" min={0} max={300} value={target} onChange={e=>changeTarget(key,Number(e.target.value))} className={`${input} mt-1 w-20`}/></label><div className="text-end text-xs leading-6"><span className="block font-bold">المسند {ar(count)} / {ar(target)}</span><span className="text-muted-foreground">يدوي {ar(manual[key]??0)} · تلقائي {ar(count-(manual[key]??0))}</span><span className="block text-primary">المتبقي {ar(Math.max(0,target-count))}</span></div></div>
        </div>;
      })}</div>
    </div>
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-display text-lg font-bold">جدول المناوبة</h3><select aria-label="شهر جدول الفصل الثاني" value={month} onChange={e=>setMonth(e.target.value)} className={`${input} w-auto`}><option value="all">جميع الفصل</option>{months.map(m=><option key={m} value={m}>{new Date(m+'-01T12:00:00').toLocaleDateString('ar-SA-u-ca-gregory',{month:'long',year:'numeric'})}</option>)}</select></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{shownDays.map(date=>{
        const row=rows.find(r=>r.duty_date===date);
        return <div key={date} className="rounded-lg border border-border bg-card p-4"><div className="flex items-center justify-between gap-2"><strong className="text-sm">{DAYS[parseDate(date).getDay()]}</strong>{row&&<span className={`text-xs ${row.assignment_mode==='manual'?'text-gold':'text-primary'}`}>{row.assignment_mode==='manual'?'يدوي ثابت':'تلقائي'}</span>}</div><div className="my-2 text-xs leading-6 text-muted-foreground">{dateLabel(date)} · {date}</div><select aria-label={`مناوب ${date}`} value={row?dutyRowKey(row):''} onChange={e=>assign(date,e.target.value)} className={input}><option value="">غير مسند</option>{data.people.map(p=><option key={dutyPersonKey(p)} value={dutyPersonKey(p)}>{p.full_name} · {p.role}</option>)}</select>{row?.status!=='done'&&row&&<span className="mt-2 block text-xs text-destructive">{row.status==='absent'?'غائب':'غير فعال'}</span>}</div>;
      })}</div>
    </div>
    {printing&&typeof document!=='undefined'&&createPortal(<div className="duty-doc" dir="rtl"><PrintHeader/><h2 className="my-3 text-center text-lg font-bold">مناوبة الفصل الدراسي الثاني — ١٤٤٨هـ</h2><table className="w-full border-collapse text-sm"><thead><tr>{['م','اليوم','التاريخ','اسم المناوب','الصفة','التوقيع'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{shownDays.map((date,i)=>{const row=rows.find(r=>r.duty_date===date),person=data.people.find(p=>row&&dutyPersonKey(p)===dutyRowKey(row));return <tr key={date}><td>{ar(i+1)}</td><td>{DAYS[parseDate(date).getDay()]}</td><td>{dateLabel(date)}<br/>{date}</td><td>{row?.person_name??''}</td><td>{person?.role??''}</td><td></td></tr>;})}</tbody></table><p className="mt-5 text-end">مدير المدرسة: ................................</p></div>,document.body)}
  </section>;
}