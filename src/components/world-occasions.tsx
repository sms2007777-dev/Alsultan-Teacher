import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { occasionAlerts, riyadhDay, upcomingOccasions } from "@/lib/world-occasions";

export function WorldOccasions({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState("");
  const [category, setCategory] = useState("الكل");
  const [scope, setScope] = useState("الكل");
  useEffect(() => {
    const refresh = () => setToday(riyadhDay());
    refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  const events = useMemo(() => today ? upcomingOccasions(today) : [], [today]);
  const alerts = useMemo(() => today ? occasionAlerts(today) : [], [today]);
  useEffect(() => {
    for (const event of alerts) {
      const key = `sultan-world-occasion:${userId}:${event.id}:${today}`;
      try {
        if (localStorage.getItem(key)) continue;
        localStorage.setItem(key, "shown");
      } catch { /* Notification remains available without local storage. */ }
      toast(event.title, { description: event.days === 0 ? "المناسبة اليوم" : "متبقي أسبوع على المناسبة", duration: 10000, action: { label: "المناسبات", onClick: () => setOpen(true) } });
    }
  }, [alerts, today, userId]);
  return <>
    <Button variant="outline" size="sm" className="relative h-10 shrink-0 gap-1 px-2" title="المناسبات العالمية والسعودية" aria-label="المناسبات العالمية والسعودية" onClick={() => setOpen(true)}>
      <CalendarDays className="h-5 w-5 shrink-0" /><span className="hidden text-xs xl:inline">المناسبات</span>
      {alerts.length > 0 && <span className="absolute -end-1 -top-1 rounded-full bg-gold px-1 text-xs font-bold text-primary">{alerts.length}</span>}
    </Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[85dvh] max-w-lg overflow-y-auto" dir="rtl">
      <DialogTitle className="flex items-center gap-2 text-primary"><CalendarDays className="h-5 w-5 shrink-0 text-gold" />المناسبات العالمية والسعودية</DialogTitle>
      {alerts.length > 0 && <div className="space-y-2 border-b border-border pb-3">{alerts.map((e) => <div key={e.id} className="rounded-lg border border-gold/40 bg-gold/5 p-3"><b className="text-sm">{e.title}</b><p className="mt-1 text-xs text-primary">{e.days === 0 ? "اليوم" : "بعد أسبوع"}</p></div>)}</div>}
      <label className="flex items-center gap-2 text-sm font-bold">نوع المناسبة<select value={scope} onChange={(e) => setScope(e.target.value)} className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-2">{["الكل", "عالمية", "وطنية", "محلية سعودية"].map((s) => <option key={s}>{s}</option>)}</select></label>
      <label className="flex items-center gap-2 text-sm font-bold">المجال<select value={category} onChange={(e) => setCategory(e.target.value)} className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-2">{["الكل", "تعليم", "صحة", "مجتمع", "بيئة"].map((c) => <option key={c}>{c}</option>)}</select></label>
      <div className="divide-y divide-border">{events.filter((e) => (category === "الكل" || e.category === category) && (scope === "الكل" || e.scope === scope)).map((e) => <div key={e.id} className="flex items-start gap-3 py-3">
        <div className="min-w-0 flex-1"><b className="block text-sm leading-6">{e.title}</b><p className="text-xs text-muted-foreground">{new Intl.DateTimeFormat("ar-SA", { calendar: "gregory", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${e.date}T00:00:00Z`))} · {e.scope} · {e.category}</p><p className="mt-1 text-xs font-bold text-primary">{e.days === 0 ? "اليوم" : `بعد ${e.days.toLocaleString("ar-SA")} يومًا`}</p></div>
        <a href={e.source} target="_blank" rel="noopener noreferrer" aria-label={`المصدر الرسمي: ${e.title}`} title="المصدر الرسمي" className="p-2 text-muted-foreground hover:text-primary"><ExternalLink className="h-4 w-4" /></a>
      </div>)}</div>
    </DialogContent></Dialog>
  </>;
}