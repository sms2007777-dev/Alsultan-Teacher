import { useEffect, useState } from "react";
import { CalendarOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { dayOffMap, parseDate, type SchoolCalendar } from "@/lib/school-weeks";

let cache: Promise<Map<string, string>> | null = null;
const loadOffDays = () => (cache ??= (async () => {
  const { data } = await supabase.from("school_calendar").select("first_week_start,total_weeks,holidays,second_semester_start,week_overrides").eq("id", 1).maybeSingle();
  return data ? dayOffMap(data as unknown as SchoolCalendar) : new Map<string, string>();
})().catch(() => { cache = null; return new Map<string, string>(); }));

/** اسم الإجازة لهذا التاريخ حسب التقويم المدرسي المعتمد، أو «عطلة نهاية الأسبوع»، أو null ليوم دراسي. */
export function schoolDayOffLabel(offDays: Map<string, string>, date: string): string | null {
  if (!date) return null;
  const holiday = offDays.get(date);
  if (holiday) return holiday;
  const day = parseDate(date).getDay();
  return day === 5 || day === 6 ? "عطلة نهاية الأسبوع" : null;
}

export function useSchoolDayOff(date: string): string | null {
  const [map, setMap] = useState<Map<string, string>>(new Map());
  useEffect(() => { let on = true; void loadOffDays().then(m => { if (on) setMap(m); }); return () => { on = false; }; }, []);
  return schoolDayOffLabel(map, date);
}

export function DayOffBanner({ date, note }: { date: string; note?: string }) {
  const label = useSchoolDayOff(date);
  if (!label) return null;
  return (
    <div role="status" className="my-3 flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm">
      <CalendarOff className="h-5 w-5 shrink-0 text-primary" />
      <div><b>هذا اليوم إجازة: {label}</b><div className="text-xs text-muted-foreground">{note ?? "حسب التقويم المدرسي المعتمد في المنصة."}</div></div>
    </div>
  );
}
