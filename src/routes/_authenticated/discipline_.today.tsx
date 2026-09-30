import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Moon, ShieldCheck, Send, MapPin, ChevronRight, ChevronLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/discipline_/today")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin && !context.isTeacher) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "أعمالي اليوم | منصة السلطان الذكية" },
      { name: "description", content: "مناوب اليوم ومشرفو الفسحة مع إرسالها عبر واتساب." },
      { property: "og:title", content: "أعمالي اليوم | منصة السلطان الذكية" },
      { property: "og:description", content: "مناوبة وإشراف اليوم في رسالة واحدة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TodayPage,
});

type Sup = { person_name: string; location: string };
const WD = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const hFmt = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" });
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function TodayPage() {
  const [date, setDate] = useState(() => new Date());
  const [duty, setDuty] = useState<string | null>(null);
  const [sups, setSups] = useState<Sup[]>([]);
  const [loading, setLoading] = useState(true);
  const wd = date.getDay();
  const dayIdx = wd <= 4 ? wd : -1;

  useEffect(() => {
    let off = false;
    setLoading(true);
    (async () => {
      const [d, s] = await Promise.all([
        supabase.from("duty_roster").select("person_name").eq("duty_date", iso(date)).maybeSingle(),
        dayIdx >= 0 ? supabase.from("recess_supervision").select("person_name,location").eq("day", dayIdx).order("created_at") : Promise.resolve({ data: [] as Sup[] }),
      ]);
      if (off) return;
      setDuty((d.data as any)?.person_name ?? null);
      setSups(((s as any).data ?? []) as Sup[]);
      setLoading(false);
    })();
    return () => { off = true; };
  }, [date, dayIdx]);

  const message = useMemo(() => {
    const lines = [
      `🌙 *المناوبة والإشراف*`,
      `📅 ${WD[wd]} ${hFmt.format(date)}`,
      ``,
      `🔔 *مناوبة نهاية الدوام:*`,
      duty ? `▫️ ${duty}` : `▫️ لا يوجد مناوب`,
      ``,
      `🛡️ *الإشراف على الفسحة:*`,
      ...(sups.length ? sups.map((s, i) => `${i + 1}. ${s.person_name}${s.location ? ` — 📍 ${s.location}` : ""}`) : ["▫️ لا يوجد مشرفون"]),
      ``,
      `شاكرين تعاونكم 🌹`,
    ];
    return lines.join("\n");
  }, [duty, sups, date, wd]);

  const send = () => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank");
  const shift = (n: number) => setDate((d) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; });

  return (
    <div dir="rtl" className="min-h-screen bg-background">
      <main className="mx-auto max-w-3xl px-4 py-8">
        <div className="mb-6 flex items-center gap-3">
          <Link to="/discipline" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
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
            <div className="flex items-center gap-2 text-primary"><Moon className="h-5 w-5" /><h2 className="font-display">مناوب اليوم</h2></div>
            <p className="text-lg font-semibold">{loading ? "…" : duty ?? "لا يوجد مناوب"}</p>
          </section>
          <section className="ds-card flex-col items-start gap-3 p-5">
            <div className="flex items-center gap-2 text-primary"><ShieldCheck className="h-5 w-5" /><h2 className="font-display">مشرفو الفسحة</h2></div>
            {loading ? <p>…</p> : sups.length ? (
              <ul className="w-full space-y-2">
                {sups.map((s, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                    <span className="font-semibold">{s.person_name}</span>
                    {s.location && <span className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3 text-gold" />{s.location}</span>}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">{dayIdx < 0 ? "عطلة نهاية الأسبوع" : "لا يوجد مشرفون"}</p>}
          </section>
        </div>

        <section className="ds-card mt-5 flex-col items-stretch gap-3 p-5">
          <h2 className="font-display">معاينة الرسالة</h2>
          <pre className="whitespace-pre-wrap rounded-lg bg-muted/50 p-4 font-sans text-sm leading-7">{message}</pre>
          <button onClick={send} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50">
            <Send className="h-4 w-4" />توليد وإرسال عبر واتساب
          </button>
        </section>
      </main>
    </div>
  );
}
