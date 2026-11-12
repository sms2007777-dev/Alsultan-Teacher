import { useEffect, useState } from "react";
import { Laptop, School } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { attendanceDayMode, type AttendanceDayMode } from "@/lib/attendance-day-mode";

export function AttendanceDayModeControl({ date, onModeChange }: { date: string; onModeChange: (mode: AttendanceDayMode) => void }) {
  const [mode, setMode] = useState<AttendanceDayMode>("onsite");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setBusy(true); setError("");
    void supabase.from("attendance_day_modes").select("mode").eq("work_date", date).maybeSingle().then(({ data, error: failure }) => {
      if (!active) return;
      if (failure) setError("تعذّر تحميل نوع الدوام");
      const value = attendanceDayMode(data?.mode);
      setMode(value); onModeChange(value); setBusy(false);
    });
    return () => { active = false; };
  }, [date, onModeChange]);
  async function change(value: AttendanceDayMode) {
    setBusy(true); setError("");
    const { error: failure } = await supabase.from("attendance_day_modes").upsert({ work_date: date, mode: value });
    if (failure) setError("تعذّر حفظ نوع الدوام");
    else { setMode(value); onModeChange(value); }
    setBusy(false);
  }
  return <div className="space-y-1">
    <div className="text-xs text-muted-foreground">دوام اليوم</div>
    <div role="group" aria-label="دوام اليوم" className="flex gap-1">
      <Button size="sm" variant={mode === "onsite" ? "default" : "outline"} aria-pressed={mode === "onsite"} disabled={busy} onClick={() => void change("onsite")}><School />حضوري</Button>
      <Button size="sm" variant={mode === "remote" ? "default" : "outline"} aria-pressed={mode === "remote"} disabled={busy} onClick={() => void change("remote")}><Laptop />عن بُعد</Button>
    </div>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;
}