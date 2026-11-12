import { useState } from 'react';
import { CalendarMinus, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AbsenceDeductions } from './absence-deductions';
import { LatenessDeductions } from './lateness-deductions';

export function AttendanceDeductions() {
  const [tab,setTab]=useState<'absence'|'lateness'>('absence');
  return <div className="space-y-6"><div className="flex flex-wrap gap-2" role="group" aria-label="نوع قرار الحسم"><Button variant={tab==='absence'?'default':'outline'} onClick={()=>setTab('absence')}><CalendarMinus/>حسم الغياب</Button><Button variant={tab==='lateness'?'default':'outline'} onClick={()=>setTab('lateness')}><Clock/>حسم التأخر والخروج المبكر</Button></div>{tab==='absence'?<AbsenceDeductions/>:<LatenessDeductions/>}</div>;
}