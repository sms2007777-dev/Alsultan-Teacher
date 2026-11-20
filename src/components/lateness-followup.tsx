import { useState } from 'react';
import { CheckCircle2, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { ar } from '@/lib/schedule-utils';
import { LATENESS_STAGES, type LatenessFollowupRow } from '@/lib/lateness-followup';

export function LatenessActions({ rows, year, date, from, to, onYear, onComplete }: {
  rows: LatenessFollowupRow[]; year: number; date: string; from: string; to: string;
  onYear: (year: number) => void; onComplete: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const complete = async (row: LatenessFollowupRow) => {
    setSaving(true);
    try {
      const { error } = await supabase.rpc('complete_teacher_lateness_action', {
        _teacher: row.teacher_id, _year: year, _date: date, _stage: row.stage,
      });
      if (error) throw error;
      toast.success('تم تسجيل تنفيذ الإجراء');
      setSelected(null);
      await onComplete();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : (error as { message?: string })?.message ?? 'تعذّر حفظ تنفيذ الإجراء');
    } finally { setSaving(false); }
  };
  return <div>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground">التأخر بدون عذر · {from} — {to}</p>
      <label className="flex items-center gap-2 text-xs">العام الدراسي
        <select aria-label="عام متابعة التأخر" value={year} disabled={saving} onChange={e => { setSelected(null); onYear(Number(e.target.value)); }} className="rounded-md border border-input bg-card px-3 py-2">
          {[1447,1448,1449,1450].map(y => <option value={y} key={y}>{ar(y)}هـ</option>)}
        </select>
      </label>
    </div>
    <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
      {LATENESS_STAGES.map(stage => <div key={stage} className="border-b-2 border-gold bg-muted/40 p-3">
        <p className="text-xs font-medium">{ar(stage)} دقيقة</p>
        <p className="mt-1 text-lg font-bold text-primary">{ar(rows.filter(r => r.stage === stage).length)} <span className="text-xs font-normal text-muted-foreground">معلم</span></p>
      </div>)}
    </div>
    {!rows.length && <p className="py-3 text-muted-foreground">لا توجد إجراءات تأخر غير مستكملة.</p>}
    <ul className="divide-y divide-border">
      {rows.map(row => <li key={row.teacher_id} className="py-2">
        <Button variant="ghost" disabled={saving} aria-expanded={selected === row.teacher_id} onClick={() => setSelected(selected === row.teacher_id ? null : row.teacher_id)} className="h-auto w-full justify-between gap-3 whitespace-normal px-2 py-3 text-start">
          <span className="min-w-0 flex-1 font-bold">{row.name}</span>
          <span className="text-xs text-muted-foreground">{ar(row.minutes)} دقيقة <span className="block text-destructive">إجراء مرحلة {ar(row.stage)}</span></span>
          <ChevronDown className={`shrink-0 transition-transform ${selected === row.teacher_id ? 'rotate-180' : ''}`} />
        </Button>
        {selected === row.teacher_id && <div className="flex flex-wrap items-center justify-between gap-3 border-s-2 border-gold bg-muted/40 p-4">
          <div className="text-xs leading-6">
            <p>مرحلة الإجراء المستحق: <b>{ar(row.stage)} دقيقة</b></p>
            <p>آخر مرحلة منفذة: <b>{row.completed_stage ? `${ar(row.completed_stage)} دقيقة` : 'لم ينفذ إجراء سابق'}</b></p>
          </div>
          <Button onClick={() => void complete(row)} disabled={saving}><CheckCircle2 />{saving ? 'جارٍ الحفظ…' : 'تم تنفيذ الإجراء'}</Button>
        </div>}
      </li>)}
    </ul>
  </div>;
}