import { CalendarDays } from 'lucide-react';
import { arSA } from 'date-fns/locale';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover,PopoverContent,PopoverTrigger } from '@/components/ui/popover';
import { iso } from '@/lib/school-agenda';
export function AgendaDate({value,onChange,label='موعد التنفيذ'}:{value:string;onChange:(value:string)=>void;label?:string}) { return <Popover><PopoverTrigger asChild><Button variant="outline" className="w-full justify-start" aria-label={label}><CalendarDays />{value}</Button></PopoverTrigger><PopoverContent className="w-auto p-0 pointer-events-auto" align="start"><Calendar dir="rtl" locale={arSA} mode="single" selected={new Date(value+'T12:00:00')} onSelect={d=>{if(d)onChange(iso(d));}} /></PopoverContent></Popover>; }