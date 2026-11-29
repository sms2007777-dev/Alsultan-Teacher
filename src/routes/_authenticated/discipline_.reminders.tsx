import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { whatsAppLink, preferWhatsAppWeb } from "@/lib/communication";
import { buildReminders, dayName, holidayOn, reminderMessage, REMINDER_TITLES, type Holiday, type Person, type Reminder } from "@/lib/duty-reminders";

export const Route = createFileRoute("/_authenticated/discipline_/reminders")({
  beforeLoad: ({ context }) => { if (!context.isAdmin) throw redirect({ to: "/discipline" }); },
  head: () => ({ meta: [{ title: "تذكير المناوبة والإشراف والانتظار | منصة السلطان المدرسية" }, { name: "description", content: "رسائل واتساب جاهزة لتذكير المكلفين بالمناوبة والإشراف والانتظار." }] }),
  component: RemindersPage,
});

const riyadhToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());

function RemindersPage() {
  const [date, setDate] = useState(riyadhToday());
  const [loading, setLoading] = useState(true);
  const [holiday, setHoliday] = useState<string | null>(null);
  const [rows, setRows] = useState<Reminder[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [opened, setOpened] = useState<Set<string>>(new Set());

  useEffect(() => {
    let live = true;
    setLoading(true); setOpened(new Set());
    void (async () => {
      const [cal, duty, sup, subs, ta, sa, t, s] = await Promise.all([
        supabase.from("school_calendar").select("holidays").limit(1).maybeSingle(),
        supabase.from("duty_roster").select("person_id,person_name,status").eq("duty_date", date),
        supabase.from("recess_supervision").select("day,person_id,person_name,location"),
        supabase.from("substitutions").select("period,substitute_teacher_id,substitute_staff_id,grade,section,subject").eq("sub_date", date).order("period"),
        supabase.from("teacher_absences").select("teacher_id").eq("absence_date", date),
        supabase.from("staff_absences").select("teacher_id").eq("absence_date", date),
        supabase.from("teachers").select("id,full_name,phone"),
        supabase.from("staff").select("id,full_name,phone"),
      ]);
      if (!live) return;
      if ([cal, duty, sup, subs, ta, sa, t, s].some((r) => r.error)) toast.error("تعذّر تحميل بعض البيانات");
      const holidays = ((cal.data?.holidays as unknown as Holiday[]) ?? []);
      const people = new Map<string, Person>();
      for (const p of t.data ?? []) people.set(p.id, { id: p.id, name: p.full_name, phone: p.phone, isStaff: false });
      for (const p of s.data ?? []) people.set(p.id, { id: p.id, name: p.full_name, phone: p.phone, isStaff: true });
      const absentIds = new Set([...(ta.data ?? []), ...(sa.data ?? [])].map((a) => a.teacher_id));
      const input = { date, holidays, absentIds, people, duty: duty.data ?? [], supervision: (sup.data ?? []).map((r) => ({ ...r, day: Number(r.day) })), substitutions: subs.data ?? [] };
      const list = buildReminders(input);
      const all = buildReminders({ ...input, absentIds: new Set() });
      setHoliday(holidayOn(date, holidays)); setRows(list); setSkipped(all.length - list.length); setLoading(false);
    })();
    return () => { live = false; };
  }, [date]);

  const open = (r: Reminder) => {
    try { window.open(whatsAppLink(r.phone ?? "", reminderMessage(r, date), "966", preferWhatsAppWeb()), "_blank", "noopener"); setOpened((o) => new Set(o).add(r.key)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "تعذّر فتح واتساب"); }
  };

  return (
    <div dir="rtl" className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex min-w-0 items-center gap-3">
        <Link to="/discipline" className="rounded-lg border border-border p-2 hover:border-primary" aria-label="رجوع"><ArrowRight className="h-4 w-4" /></Link>
        <h1 className="min-w-0 flex-1 truncate text-xl font-extrabold">تذكير المناوبة والإشراف والانتظار</h1>
      </div>
      <label className="mb-4 block text-sm">اليوم
        <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="mt-1 block rounded-md border border-border bg-background px-3 py-2" />
      </label>
      {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>
        : holiday ? <p className="rounded-xl border border-border p-6 text-center">يوم {dayName(date)} إجازة ({holiday}) — لا توجد رسائل.</p>
        : <>
          <p className="mb-3 text-sm text-muted-foreground">{rows.length} رسالة · فُتح {opened.size}{skipped ? ` · استُبعد ${skipped} لتسجيل غياب` : ""}</p>
          {!rows.length && <p className="rounded-xl border border-border p-6 text-center">لا يوجد مكلفون محفوظون لهذا اليوم.</p>}
          <ul className="space-y-2">
            {rows.map((r) => <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border p-3">
              <div className="min-w-0">
                <div className="truncate font-bold">{r.name || "غير محدد"} <span className="text-xs font-normal text-primary">· {REMINDER_TITLES[r.kind]}</span></div>
                <div className="text-xs text-muted-foreground">{r.details}{!r.phone && " · لا يوجد رقم جوال"}</div>
              </div>
              <Button size="sm" variant={opened.has(r.key) ? "outline" : "default"} disabled={!r.phone} onClick={() => open(r)} className="shrink-0">
                <MessageCircle className="h-4 w-4" />{opened.has(r.key) ? "فُتح" : "واتساب"}
              </Button>
            </li>)}
          </ul>
        </>}
    </div>
  );
}
