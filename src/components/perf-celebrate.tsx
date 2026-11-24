import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Award, Crown, Download, Sparkles, Trophy, X } from "lucide-react";
import { toPng } from "html-to-image";
import { supabase } from "@/integrations/supabase/client";
import sultanLogo from "@/assets/sultan-school-light.png.asset.json";
import { rankRows } from "@/lib/leaderboard-rank";
import { type CelebrationKind, computeProgress, detectPerfCat, LEVELS, levelFor, lineFor, type PerfCat } from "@/lib/perf-progress";

const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });

export function GoldRing({ pct, size = 132, label }: { pct: number; size?: number; label?: string }) {
  const r = 52, c = 2 * Math.PI * r;
  const [shown, setShown] = useState(0);
  useEffect(() => { const t = setTimeout(() => setShown(pct), 60); return () => clearTimeout(t); }, [pct]);
  const lvl = levelFor(pct);
  return (
    <div className={`perf-ring relative shrink-0 ${pct >= 100 ? "perf-ring-full" : ""}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <defs>
          <linearGradient id="perfGold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--gold)" />
            <stop offset="100%" stopColor="var(--primary)" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--muted)" strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke="url(#perfGold)" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (c * Math.min(shown, 100)) / 100} style={{ transition: "stroke-dashoffset 1.2s cubic-bezier(.2,.8,.2,1)" }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="font-display text-2xl font-extrabold text-primary">{ar(pct)}٪</div>
          <div className="text-[10px] font-bold text-gold">{label ?? `المستوى ${lvl.name}`}</div>
        </div>
      </div>
    </div>
  );
}

const COLORS = ["var(--gold)", "var(--primary)", "var(--gold)", "var(--accent)"];

export function Celebration({ kind, text, onDone }: { kind: CelebrationKind; text: string; onDone: () => void }) {
  const big = kind === "all" || kind === "level";
  useEffect(() => { const t = setTimeout(onDone, big ? 4200 : 2200); return () => clearTimeout(t); }, [big, onDone]);
  const n = kind === "evidence" ? 18 : kind === "item" ? 40 : 90;
  return (
    <div className={`pointer-events-none fixed inset-0 z-[150] ${big ? "perf-dim" : ""}`} aria-live="polite">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={kind === "evidence" ? "perf-spark" : "perf-confetti"}
          style={{ "--x": `${(i * 37) % 100}vw`, "--dx": `${((i * 53) % 60) - 30}vw`, "--d": `${(i % 7) * 0.08}s`, "--c": COLORS[i % COLORS.length], "--r": `${(i * 47) % 360}deg` } as React.CSSProperties} />
      ))}
      <div className="absolute inset-x-0 top-1/3 grid place-items-center px-4">
        <div className={`perf-pop flex items-center gap-3 rounded-2xl border border-gold/60 bg-card px-6 py-4 shadow-2xl ${big ? "scale-110" : ""}`}>
          {kind === "all" ? <Trophy className="h-8 w-8 text-gold" /> : kind === "evidence" ? <Sparkles className="h-6 w-6 text-gold" /> : <Award className="h-7 w-7 text-gold" />}
          <b className="font-display text-lg text-primary">{text}</b>
        </div>
      </div>
    </div>
  );
}

export function LevelCard({ pct, name, role, onClose }: { pct: number; name: string; role: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const lvl = levelFor(pct);
  const save = async () => {
    if (!ref.current) return;
    const url = await toPng(ref.current, { pixelRatio: 2, cacheBust: true });
    const a = document.createElement("a"); a.href = url; a.download = `بطاقة-إنجاز-${name}.png`; a.click();
  };
  return (
    <div className="fixed inset-0 z-[140] grid place-items-center overflow-auto bg-foreground/50 p-4" onClick={onClose}>
      <div className="grid w-full max-w-md gap-3" onClick={(e) => e.stopPropagation()}>
        <div ref={ref} dir="rtl" className={`perf-card perf-card-${lvl.key} relative overflow-hidden rounded-3xl p-7 text-center`}>
          <div className="perf-card-shine" aria-hidden="true" />
          <img src={sultanLogo.url} alt="منصة السلطان" className="mx-auto h-12 w-auto rounded-lg bg-card p-1" crossOrigin="anonymous" />
          <Crown className="mx-auto mt-4 h-10 w-10 text-gold" />
          <div className="mt-1 text-xs font-bold tracking-wide text-gold">وسام المستوى {lvl.name}</div>
          <h3 className="mt-3 font-display text-2xl font-extrabold">{lvl.title}</h3>
          <div className="mt-4 text-sm opacity-80">يسعدنا أن نهنئ</div>
          <div className="font-display text-xl font-extrabold text-gold">{name || "—"}</div>
          <div className="text-xs opacity-80">{role}</div>
          <div className="mx-auto mt-4 w-fit rounded-full border border-gold/60 px-4 py-1 font-display text-lg font-extrabold">{ar(pct)}٪ إنجاز</div>
          <p className="mt-4 text-sm leading-7">{lvl.message}</p>
          <div className="mt-4 flex justify-center gap-1.5">{LEVELS.slice(1).map((l) => <span key={l.key} className={`h-2 w-8 rounded-full ${pct >= l.min ? "bg-gold" : "bg-muted/40"}`} />)}</div>
        </div>
        <div className="flex gap-2">
          <button onClick={onClose} className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-border bg-card px-3 py-2 text-sm"><X className="h-4 w-4" />إغلاق</button>
          <button onClick={() => void save()} className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground"><Download className="h-4 w-4" />تنزيل البطاقة</button>
        </div>
      </div>
    </div>
  );
}

export type BoardRow = { uid: string; name: string; role: string; pct: number; count?: number; last?: string | undefined };
export function Leaderboard({ rows, onOpen }: { rows: BoardRow[]; onOpen: (uid: string) => void }) {
  const ranked = rankRows(rows);
  if (!ranked.length) return null;
  const full = ranked.filter((r) => r.pct >= 100);
  const allDone = rows.length > 0 && full.length === rows.length;
  const top = ranked.slice(0, 10);
  const podium = top.slice(0, 3);
  const rest = top.slice(3);
  // ترتيب المنصة: الثاني — الأول — الثالث
  const order = [podium[1], podium[0], podium[2]].filter(Boolean) as BoardRow[];
  const rankOf = (r: BoardRow) => top.find((x) => x.uid === r.uid)!.rank;
  const rl = (r: BoardRow) => { const x = top.find((y) => y.uid === r.uid)!; return x.tied ? `${ar(x.rank)} مكرر` : ar(x.rank); };
  const tone: Record<number, string> = {
    1: "h-28 bg-gradient-to-b from-gold to-gold/60 text-primary",
    2: "h-20 bg-gradient-to-b from-muted-foreground/40 to-muted text-foreground",
    3: "h-14 bg-gradient-to-b from-gold/40 to-gold/10 text-foreground",
  };
  const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join(" ");
  return (
    <section className="mt-10 w-full max-w-full overflow-hidden rounded-3xl border border-gold/40 bg-card shadow-sm">
      <div className="relative overflow-hidden bg-primary px-5 py-5 text-primary-foreground">
        <div className="absolute -left-10 -top-10 h-32 w-32 rounded-full bg-gold/20 blur-2xl" aria-hidden="true" />
        <div className="relative flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gold/20"><Trophy className="h-6 w-6 text-gold" /></span>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-extrabold leading-tight sm:text-xl">لوحة المتميزين في الإنجاز</h2>
            <p className="text-[11px] opacity-80">أعلى {ar(top.length)} منسوبين في شواهد الأداء · تظهر للمشرف فقط</p>
          </div>
        </div>
      </div>

      {allDone && (
        <div className="mx-3 mt-4 rounded-2xl border border-gold bg-gold/10 p-4 text-center">
          <Sparkles className="mx-auto h-6 w-6 text-gold" />
          <b className="mt-1 block font-display text-lg text-primary">اكتمل إنجاز المدرسة ١٠٠٪ 🎉</b>
          <p className="text-xs text-muted-foreground">شكرًا لجميع المنسوبين على هذا الإنجاز</p>
        </div>
      )}
      <div className="flex items-end justify-center gap-2 px-3 pt-6 sm:gap-4">
        {order.map((r) => {
          const k = rankOf(r);
          return (
            <button key={r.uid} onClick={() => onOpen(r.uid)} className="group flex min-w-0 flex-1 basis-0 flex-col items-center text-center" style={{ maxWidth: 170 }}>
              {k === 1 && <Crown className="mb-1 h-6 w-6 text-gold" />}
              <span className={`grid shrink-0 place-items-center rounded-full border-2 font-display font-extrabold transition group-hover:scale-105 ${k === 1 ? "h-16 w-16 border-gold bg-gold/15 text-lg text-primary" : "h-12 w-12 border-border bg-muted text-sm text-foreground"}`}>{initials(r.name)}</span>
              <span className="mt-2 line-clamp-2 w-full text-xs font-bold leading-5 sm:text-sm">{r.name}</span>
              <span className="text-[10px] text-gold">المستوى {levelFor(r.pct).name}</span>
              <span className={`mt-2 flex w-full flex-col items-center justify-start rounded-t-2xl pt-2 ${tone[Math.min(k, 3)]}`}>
                <b className="font-display text-lg">{rl(r)}</b>
                <span className="text-xs font-bold">{ar(r.pct)}٪</span>
              </span>
            </button>
          );
        })}
      </div>

      {rest.length > 0 && (
        <ol className="grid gap-2 border-t border-border p-3 sm:p-4">
          {rest.map((r, i) => (
            <li key={r.uid}>
              <button onClick={() => onOpen(r.uid)} className="ds-rise grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-background px-3 py-2.5 text-right transition hover:border-gold" style={{ animationDelay: `${i * 50}ms` }}>
                <span className="grid h-8 min-w-8 place-items-center rounded-full bg-muted px-2 font-display text-xs font-bold text-primary">{rl(r)}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold">{r.name}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{r.role} · المستوى {levelFor(r.pct).name}</span>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-gold" style={{ width: `${Math.min(r.pct, 100)}%` }} /></span>
                </span>
                <b className="font-display text-base text-primary">{ar(r.pct)}٪</b>
              </button>
            </li>
          ))}
        </ol>
      )}

      {full.length > 0 && (
        <div className="border-t border-border p-3 sm:p-4">
          <h3 className="flex items-center gap-2 font-display text-base font-extrabold text-primary"><Award className="h-5 w-5 text-gold" />جدار الإنجاز الكامل <span className="rounded-full bg-gold/15 px-2 text-xs text-gold">{ar(full.length)}</span></h3>
          <p className="text-[11px] text-muted-foreground">كل من أكمل ١٠٠٪ — مرتبون حسب أسبقية الإكمال</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {full.map((r) => (
              <button key={r.uid} onClick={() => onOpen(r.uid)} className="flex max-w-full items-center gap-1.5 rounded-full border border-gold/60 bg-gold/10 px-3 py-1 text-xs font-bold transition hover:bg-gold/20">
                <Crown className="h-3.5 w-3.5 shrink-0 text-gold" /><span className="truncate">{r.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** بطاقة الرئيسية: حلقة الإنجاز لملف المستخدم. */
export function DashboardPerfWidget({ uid }: { uid: string }) {
  const [state, setState] = useState<{ pct: number; done: number; total: number } | null>(null);
  useEffect(() => {
    void (async () => {
      const [t, s, p] = await Promise.all([
        supabase.from("teachers").select("id").eq("user_id", uid).maybeSingle(),
        supabase.from("staff").select("position").eq("user_id", uid).maybeSingle(),
        supabase.from("profiles").select("job_title").eq("user_id", uid).maybeSingle(),
      ]);
      const cat: PerfCat | null = (s.data ? detectPerfCat(s.data.position ?? "") : null) ?? (t.data ? "teacher" : detectPerfCat(p.data?.job_title ?? ""));
      if (!cat) return;
      const [tpl, ev] = await Promise.all([
        supabase.from("perf_templates").select("items").eq("category", cat).maybeSingle(),
        supabase.from("perf_evidence").select("item_no").eq("user_id", uid).eq("category", cat),
      ]);
      const items = ((tpl.data?.items as { no: string }[] | null) ?? []).map((i) => i.no);
      if (!items.length) return;
      setState(computeProgress(items, (ev.data ?? []).map((e) => e.item_no)));
    })();
  }, [uid]);
  if (!state) return null;
  const lvl = levelFor(state.pct);
  return (
    <Link to="/performance" className={`ds-rise mt-6 flex items-center gap-5 rounded-2xl border border-gold/40 bg-card p-5 transition hover:border-gold ${state.pct >= 100 ? "achievement-complete" : ""}`}>
      <GoldRing pct={state.pct} size={104} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-xs font-bold text-gold">{state.pct >= 100 && <Sparkles aria-label="هدف مكتمل" />}مؤشر إنجاز شواهد الأداء</div>
        <div className="mt-1 font-display text-lg font-extrabold">{lvl.title}</div>
        <div className="text-sm text-muted-foreground">{ar(state.done)} من {ar(state.total)} بنود مكتملة — {lvl.message}</div>
      </div>
    </Link>
  );
}
