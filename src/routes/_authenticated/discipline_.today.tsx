import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Moon, ShieldCheck, Send, MapPin, ChevronRight, ChevronLeft, CalendarClock, Printer, MessageCircle, UserX } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { classLabel } from "@/lib/schedule-utils";

export const Route = createFileRoute("/_authenticated/discipline_/today")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher && !context.isStaff) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "أعمالي اليوم | منصة السلطان المدرسية" },
      { name: "description", content: "مناوب اليوم ومشرفو الفسحة وجدول الانتظار مع الإرسال عبر واتساب والطباعة." },
      { property: "og:title", content: "أعمالي اليوم | منصة السلطان المدرسية" },
      { property: "og:description", content: "مناوبة وإشراف وانتظار اليوم في رسالة واحدة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TodayPage,
});

type Sup = { person_name: string; location: string };
type Substitution = {
  id: string;
  period: number;
  subject: string;
  grade: string;
  section: string;
  absent_teacher_id: string;
  substitute_teacher_id: string | null;
  substitute_staff_id: string | null;
};
type Person = { full_name: string; phone: string };
type WaitingRow = Substitution & { absentName: string; substituteName: string; phone: string };
type AssemblyAbsent = { id: string; name: string; phone: string; kind: "معلم" | "إداري" };
const WD = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const hFmt = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" });
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const waLink = (phone: string, text: string) => {
  let value = phone.replace(/\D/g, "");
  if (value.startsWith("05")) value = `966${value.slice(1)}`;
  else if (value.startsWith("5") && value.length === 9) value = `966${value}`;
  return `https://wa.me/${value}?text=${encodeURIComponent(text)}`;
};

function TodayPage() {
  const { isAdmin } = Route.useRouteContext();
  const [date, setDate] = useState(() => new Date());
  const [duty, setDuty] = useState<string | null>(null);
  const [sups, setSups] = useState<Sup[]>([]);
  const [waiting, setWaiting] = useState<WaitingRow[]>([]);
  const [assemblyAbsences, setAssemblyAbsences] = useState<AssemblyAbsent[]>([]);
  const [absenceCount, setAbsenceCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const wd = date.getDay();
  const dayIdx = wd <= 4 ? wd : -1;

  useEffect(() => {
    let off = false;
    setLoading(true);
    setAbsenceCount(null);
    (async () => {
      const dateKey = iso(date);
      const [d, s, subs, teachers, staff, teacherAssembly, staffAssembly, me, teacherAbsences, staffAbsences] = await Promise.all([
        supabase.from("duty_roster").select("person_name").eq("duty_date", dateKey).maybeSingle(),
        dayIdx >= 0 ? supabase.from("recess_supervision").select("person_name,location").eq("day", dayIdx).order("created_at") : Promise.resolve({ data: [] as Sup[] }),
        supabase.from("substitutions").select("id,period,subject,grade,section,absent_teacher_id,substitute_teacher_id,substitute_staff_id").eq("sub_date", dateKey).order("period"),
        supabase.from("teachers").select("id,full_name,phone"),
        supabase.from("staff").select("id,full_name,phone").eq("is_active", true),
        supabase.from("morning_assembly").select("teacher_id").eq("assembly_date", dateKey).eq("absent", true),
        supabase.from("staff_assembly").select("teacher_id").eq("assembly_date", dateKey).eq("absent", true),
        isAdmin ? Promise.resolve({ data: null }) : supabase.rpc("my_person_names"),
        supabase.from("teacher_absences").select("teacher_id").eq("absence_date", dateKey),
        supabase.from("staff_absences").select("teacher_id").eq("absence_date", dateKey),
      ]);
      if (off) return;
      setAbsenceCount(teacherAbsences.error || staffAbsences.error ? null : new Set([
        ...(teacherAbsences.data ?? []).map((row) => `teacher:${row.teacher_id}`),
        ...(staffAbsences.data ?? []).map((row) => `staff:${row.teacher_id}`),
      ]).size);
      const mine = new Set(((me.data as string[] | null) ?? []).map((n) => n.trim()));
      const own = (n: string | null | undefined) => isAdmin || (!!n && mine.has(n.trim()));
      const dutyName = (d.data as any)?.person_name ?? null;
      setDuty(own(dutyName) ? dutyName : null);
      setSups((((s as any).data ?? []) as Sup[]).filter((x) => own(x.person_name)));
      const teacherMap = new Map((teachers.data ?? []).map((person) => [person.id, person as Person]));
      const staffMap = new Map((staff.data ?? []).map((person) => [person.id, person as Person]));
      setWaiting(((subs.data ?? []) as Substitution[]).filter((row) => row.substitute_teacher_id || row.substitute_staff_id).map((row) => {
        const substitute = row.substitute_teacher_id ? teacherMap.get(row.substitute_teacher_id) : row.substitute_staff_id ? staffMap.get(row.substitute_staff_id) : undefined;
        return { ...row, absentName: teacherMap.get(row.absent_teacher_id)?.full_name ?? "—", substituteName: substitute?.full_name ?? "—", phone: substitute?.phone ?? "" };
      }));
      setAssemblyAbsences([
        ...(teacherAssembly.data ?? []).map((row) => { const person = teacherMap.get(row.teacher_id); return { id: row.teacher_id, name: person?.full_name ?? "—", phone: person?.phone ?? "", kind: "معلم" as const }; }),
        ...(staffAssembly.data ?? []).map((row) => { const person = staffMap.get(row.teacher_id); return { id: row.teacher_id, name: person?.full_name ?? "—", phone: person?.phone ?? "", kind: "إداري" as const }; }),
      ].sort((a, b) => a.name.localeCompare(b.name, "ar-SA")));
      setLoading(false);
    })();
    return () => { off = true; };
  }, [date, dayIdx, isAdmin]);

  const message = useMemo(() => {
    const supervisionByLocation = new Map<string, string[]>();
    sups.forEach((supervisor) => {
      const location = supervisor.location.trim() || "موقع غير محدد";
      const names = supervisionByLocation.get(location) ?? [];
      names.push(supervisor.person_name);
      supervisionByLocation.set(location, names);
    });
    const supervisionLines = sups.length
      ? Array.from(supervisionByLocation.entries()).flatMap(([location, names], index) => [
          ...(index > 0 ? [""] : []),
          `📍 ${location}`,
          "",
          ...names.map((name) => `- ${name}`),
        ])
      : ["▫️ لا يوجد مشرفون"];
    const lines = [
      `🌙 *المناوبة والإشراف*`,
      ``,
      `📅 ${WD[wd]} ${hFmt.format(date)}`,
      ``,
      `🔔 *مناوبة نهاية الدوام:*`,
      ``,
      duty ? `▫️ ${duty}` : `▫️ لا يوجد مناوب`,
      ``,
      `🛡️ *الإشراف على الفسحة:*`,
      ``,
      ...supervisionLines,
      ``,
      absenceCount === null ? (loading ? "جارٍ تحميل عدد الغياب…" : "تعذّر تحميل عدد الغياب") : `عدد الغياب ${ar(absenceCount)}`,
      ``,
      `⏱️ *انتظار اليوم:*`,
      ``,
      ...(waiting.length ? waiting.map((row) => `▫️ الحصة ${ar(row.period)} : ${row.substituteName} ${classLabel(row.grade, row.section)}`) : ["▫️ لا توجد حصص انتظار"]),
      ``,
      `شاكرين تعاونكم 🌹`,
    ];
    return lines.join("\n");
  }, [duty, sups, waiting, absenceCount, loading, date, wd]);

  const individualMessage = (row: WaitingRow) => [
    `السلام عليكم أ. ${row.substituteName} 🌷`,
    `لديك حصة انتظار اليوم *${WD[wd]}* ${hFmt.format(date)}:`,
    `📌 الحصة ${ar(row.period)} — الصف ${classLabel(row.grade, row.section)} — ${row.subject}`,
    `المعلم الغائب: ${row.absentName}`,
    ``,
    `شاكرين تعاونكم 🌹`,
  ].join("\n");

  const assemblyMessage = (person: AssemblyAbsent) => [
    `${person.kind === "معلم" ? "المعلم" : "الإداري"} الفاضل: ${person.name}`,
    `لم يتم حضوركم الطابور الصباحي هذا اليوم ${WD[wd]}، الموافق ${hFmt.format(date)}.`,
    ``,
    `نرجو الالتزام بالحضور في قادم الأيام.`,
  ].join("\n");

  const send = () => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank");
  const shift = (n: number) => setDate((d) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; });

  return (
    <div dir="rtl" className="min-h-screen bg-background">
      <style>{`.today-print{display:none}@media print{@page{size:A4 portrait;margin:12mm}html,body{height:auto!important;background:var(--print-paper)!important}.today-screen{display:none!important}.today-print{display:block!important;color:var(--print-ink);background:var(--print-paper);font-size:10pt}.today-print-header{text-align:center;border-bottom:1.5px solid var(--print-ink);padding-bottom:3mm;margin-bottom:5mm}.today-print-header img{width:30mm;height:19mm;object-fit:contain}.today-print table{width:100%;table-layout:fixed;border-collapse:collapse}.today-print th,.today-print td{border:1px solid var(--print-rule);padding:2.3mm 2mm;text-align:right;vertical-align:middle;overflow-wrap:anywhere}.today-print th{background:var(--royal-100)!important;text-align:center}.today-print th:nth-child(1){width:10%}.today-print th:nth-child(2){width:22%}.today-print th:nth-child(3){width:18%}.today-print th:nth-child(4){width:16%}.today-print th:nth-child(5){width:20%}.today-print th:nth-child(6){width:14%}.today-print tr{break-inside:avoid}.today-print-sign{height:12mm}}`}</style>
      <main className="today-screen mx-auto max-w-3xl px-4 py-8">
        <div className="mb-6 flex items-center gap-3">
          <Link to={isAdmin ? "/discipline" : "/dashboard"} className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <h1 className="font-display text-2xl">أعمالي اليوم</h1>
        </div>

        <div className="ds-card mb-5 flex items-center justify-between p-4">
          <button onClick={() => shift(1)} className="grid h-9 w-9 place-items-center rounded-lg border border-border hover:border-gold" aria-label="اليوم التالي"><ChevronRight className="h-4 w-4" /></button>
          <div className="text-center">
            <div className="font-display text-lg">{WD[wd]}</div>
            <div className="text-xs text-muted-foreground">{hFmt.format(date)}</div>
          </div>
          <button onClick={() => shift(-1)} className="grid h-9 w-9 place-items-center rounded-lg border border-border hover:border-gold" aria-label="اليوم السابق"><ChevronLeft className="h-4 w-4" /></button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <section className="ds-card flex-col items-start gap-3 p-5">
            <div className="flex items-center gap-2 text-primary"><Moon className="h-5 w-5" /><h2 className="font-display">{isAdmin ? "مناوب اليوم" : "مناوبتي اليوم"}</h2></div>
            <p className="text-lg font-semibold">{loading ? "…" : duty ?? (isAdmin ? "لا يوجد مناوب" : "ليس لديك مناوبة اليوم")}</p>
          </section>
          <section className="ds-card flex-col items-start gap-3 p-5">
            <div className="flex items-center gap-2 text-primary"><ShieldCheck className="h-5 w-5" /><h2 className="font-display">{isAdmin ? "مشرفو الفسحة" : "إشرافي على الفسحة"}</h2></div>
            {loading ? <p>…</p> : sups.length ? (
              <ul className="w-full space-y-2">
                {sups.map((s, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                    <span className="font-semibold">{s.person_name}</span>
                    {s.location && <span className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3 text-gold" />{s.location}</span>}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">{dayIdx < 0 ? "عطلة نهاية الأسبوع" : isAdmin ? "لا يوجد مشرفون" : "ليس لديك إشراف اليوم"}</p>}
          </section>
        </div>

        <section className="ds-card mt-5 flex-col items-stretch gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-primary"><CalendarClock className="h-5 w-5" /><h2 className="font-display">{isAdmin ? "انتظار اليوم" : "حصص انتظاري"}</h2><span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold">{ar(waiting.length)}</span></div>
            {isAdmin && <button onClick={() => printPage()} disabled={!waiting.length} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm font-semibold text-primary hover:border-gold disabled:opacity-40"><Printer className="h-4 w-4" />طباعة للتوقيع</button>}
          </div>
          {loading ? <p>…</p> : waiting.length ? (
            <div className="space-y-2">
              {waiting.map((row) => (
                <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-3 text-sm">
                  <div className="min-w-0"><p className="font-bold">{row.substituteName}</p><p className="mt-1 text-xs text-muted-foreground">الحصة {ar(row.period)} · {classLabel(row.grade, row.section)} · {row.subject}</p></div>
                  {!isAdmin ? null : row.phone ? <a href={waLink(row.phone, individualMessage(row))} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground"><MessageCircle className="h-4 w-4" />إرسال</a> : <span className="text-xs text-destructive">لا يوجد رقم جوال</span>}
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">لا توجد حصص انتظار محفوظة لهذا اليوم.</p>}
        </section>

        {isAdmin && <><section className="ds-card mt-5 flex-col items-stretch gap-4 p-5">
          <div className="flex items-center gap-2 text-primary"><UserX className="h-5 w-5" /><h2 className="font-display">لم يحضروا الطابور الصباحي</h2><span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-bold text-destructive">{ar(assemblyAbsences.length)}</span></div>
          {loading ? <p>…</p> : assemblyAbsences.length ? (
            <div className="space-y-2">
              {assemblyAbsences.map((person) => (
                <div key={`${person.kind}-${person.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-3 text-sm">
                  <div><p className="font-bold">{person.name}</p><p className="mt-1 text-xs text-muted-foreground">{person.kind} · لم يحضر طابور {WD[wd]}</p></div>
                  {person.phone ? <a href={waLink(person.phone, assemblyMessage(person))} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground"><MessageCircle className="h-4 w-4" />توليد واتساب</a> : <span className="text-xs text-destructive">لا يوجد رقم جوال</span>}
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">لا يوجد مسجلون كغير حاضرين في طابور هذا اليوم.</p>}
        </section>

        <section className="ds-card mt-5 flex-col items-stretch gap-3 p-5">
          <h2 className="font-display">معاينة الرسالة</h2>
          <pre className="whitespace-pre-wrap rounded-lg bg-muted/50 p-4 font-sans text-sm leading-7">{message}</pre>
          <button onClick={send} disabled={loading || absenceCount === null} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50">
            <Send className="h-4 w-4" />توليد وإرسال عبر واتساب
          </button>
        </section></>}
      </main>
      <section className="today-print" aria-hidden="true">
        <PrintHeader title="جدول انتظار اليوم" sub={WD[wd]} />
        <table>
          <thead><tr><th>الحصة</th><th>المعلم الغائب</th><th>الفصل</th><th>المادة</th><th>المكلّف بالانتظار</th><th>التوقيع</th></tr></thead>
          <tbody>{waiting.map((row) => <tr key={row.id}><td>{ar(row.period)}</td><td>{row.absentName}</td><td>{classLabel(row.grade, row.section)}</td><td>{row.subject}</td><td><b>{row.substituteName}</b></td><td className="today-print-sign" /></tr>)}</tbody>
        </table>
      </section>
    </div>
  );
}
