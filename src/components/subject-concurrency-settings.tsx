import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { readSharedDays, addSubjectCell, sharedDayCount, type SubjectCell, type SubjectConcurrencyRow } from '@/lib/subject-concurrency';
import { ar } from '@/lib/schedule-utils';

type Props = {
  yearId: string; subject: SubjectConcurrencyRow & { kind: string };
  days: { day_index: number; name: string; active: boolean }[];
  cards: { id: string; subject_id: string; section_id: string }[];
  slots: { card_id: string; day: number; period: number }[];
  run: (fn: () => Promise<unknown>, ok?: string) => Promise<void>;
};
const input = 'mt-1 h-10 w-full rounded-lg border border-border bg-background px-2 text-sm';
export function SubjectConcurrencySettings({ yearId, subject, days, cards, slots, run }: Props) {
  const [capacity, setCapacity] = useState(subject.concurrent_capacity?.toString() ?? '');
  const [daily, setDaily] = useState(subject.shared_daily_limit?.toString() ?? '');
  const [overrides, setOverrides] = useState<Record<string, string>>(Object.fromEntries(Object.entries(readSharedDays(subject.shared_day_limits)).map(([k,v]) => [k, String(v)])));
  const [busy, setBusy] = useState(false);
  const active = days.filter(d => d.active);
  const cells = new Map<string, SubjectCell>();
  const map = new Map(cards.map(c => [c.id, c]));
  for (const slot of slots) {
    const c = map.get(slot.card_id); if (c?.subject_id === subject.id) addSubjectCell(cells, c.subject_id, c.section_id, c.id, slot.day, slot.period);
  }
  const physical = subject.kind === 'physical';
  const validNumber = (v: string, min: number) => v === '' || (Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= 100);
  const valid = validNumber(capacity,1) && validNumber(daily,0) && Object.values(overrides).every(v => validNumber(v,0));
  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    try {
      await run(async () => {
        const limits = Object.fromEntries(Object.entries(overrides).filter(([,v]) => v !== '').map(([k,v]) => [k, Number(v)]));
        const result = await supabase.from('tt_subjects').update({ concurrent_capacity: capacity === '' ? null : Number(capacity), shared_daily_limit: daily === '' ? null : Number(daily), shared_day_limits: limits }).eq('id',subject.id).eq('year_id',yearId).select('id').single();
        if (result.error) throw new Error(result.error.message);
        const year = await supabase.from('tt_academic_years').update({ tested_at: null }).eq('id',yearId);
        if (year.error) throw new Error(year.error.message);
      }, 'حُفظت حدود المادة والحصص المشتركة');
    } finally { setBusy(false); }
  }
  return <section aria-label="حدود المادة والحصص المشتركة" className="min-w-0 space-y-3 rounded-lg border border-primary/20 bg-primary/5 p-3">
    <h3 className="font-semibold">{physical ? 'الملاعب والبدنية المشتركة' : 'حدود المادة والحصص المشتركة'}</h3>
    <p className="text-xs leading-6 text-muted-foreground">الحصة المشتركة: فصلان مختلفان أو أكثر في الوقت نفسه، وتُحسب مرة واحدة. الحدود إلزامية في التوزيع والتعديل والاعتماد، ولا تغيّر الجدول المعتمد السابق.</p>
    <label className="block text-sm">{physical ? 'عدد الملاعب / أقصى فصول بالبدنية في الحصة' : 'أقصى فصول بالمادة في الحصة'}<input aria-label="أقصى فصول بالمادة في الحصة" type="number" min={1} max={100} placeholder="مثال: 2" className={input} value={capacity} disabled={busy} onChange={e=>setCapacity(e.target.value)} /></label>
    <label className="block text-sm">أقصى حصص مشتركة في اليوم<input aria-label="أقصى حصص مشتركة في اليوم" type="number" min={0} max={100} placeholder="مثال: 2" className={input} value={daily} disabled={busy} onChange={e=>setDaily(e.target.value)} /></label>
    <p className="text-xs text-muted-foreground">فارغ = دون حد؛ صفر في الحد اليومي = منع الاشتراك. حدود القاعات الأخرى تبقى سارية.</p>
    <h4 className="text-sm font-medium">تخصيص الحد حسب اليوم</h4>
    <div className="grid grid-cols-2 gap-2">{active.map(day => {
      const savedLimit = readSharedDays(subject.shared_day_limits)[String(day.day_index)] ?? subject.shared_daily_limit;
      const count = sharedDayCount(cells,subject.id,day.day_index);
      return <label key={day.day_index} className="min-w-0 text-xs">{day.name}<input aria-label={`حد الحصص المشتركة ${day.name}`} type="number" min={0} max={100} placeholder="الحد العام" className={input} value={overrides[String(day.day_index)] ?? ''} disabled={busy} onChange={e=>setOverrides({...overrides,[String(day.day_index)]:e.target.value})}/><span className={`mt-1 block ${savedLimit != null && count > savedLimit ? 'text-destructive' : 'text-muted-foreground'}`}>المشترك الحالي: {ar(count)}{savedLimit != null ? ` / ${ar(savedLimit)}` : ''}</span></label>;
    })}</div>
    {!valid && <p role="alert" className="text-xs text-destructive">أدخل أعدادًا صحيحة بين ٠ و١٠٠، وعدد الملاعب لا يقل عن ١.</p>}
    <Button type="button" disabled={busy || !valid} onClick={()=>void save()} className="w-full">{busy ? 'جارٍ الحفظ…' : 'حفظ حدود الاشتراك'}</Button>
  </section>;
}
