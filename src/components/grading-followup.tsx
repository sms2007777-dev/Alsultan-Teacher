import { useEffect, useState } from "react";
import { ImageIcon, TrendingDown, TrendingUp, Minus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { GRADING_RESULTS, GRADING_TYPES, commitmentPct, trend, type GradingVisit } from "@/lib/grading-followup";

export const hijri = (s: string) => new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${s}T12:00:00`));

export async function loadGradingVisits(teacherId?: string): Promise<GradingVisit[]> {
  let q = supabase.from("grading_followups").select("id, teacher_id, visit_date, follow_type, result, notes, feedback, photos, observer_name, created_at").order("visit_date", { ascending: false }).order("created_at", { ascending: false });
  if (teacherId) q = q.eq("teacher_id", teacherId);
  const { data } = await q.limit(2000);
  return (data ?? []).map((r) => ({ ...r, photos: Array.isArray(r.photos) ? (r.photos as string[]) : [] })) as GradingVisit[];
}

export function GradingPhotos({ paths }: { paths: string[] }) {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    if (!paths.length) return;
    void supabase.storage.from("grading-followups").createSignedUrls(paths, 3600).then(({ data }) => setUrls((data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[]));
  }, [paths.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!paths.length) return null;
  return <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">{urls.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-lg border border-border bg-muted"><img src={u} alt="شاهد تصحيح" className="h-full w-full object-cover" loading="lazy" /></a>)}
    {!urls.length && <span className="flex items-center gap-1 text-xs text-muted-foreground"><ImageIcon className="h-4 w-4" />{paths.length} صورة</span>}</div>;
}

export function ResultBadge({ r }: { r: GradingVisit["result"] }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${GRADING_RESULTS[r].cls}`}>{GRADING_RESULTS[r].label}</span>;
}

/** Visit history for one teacher; used in the follow-up page, performance evaluation and the teacher's own view. */
export function GradingHistory({ visits, photos = true }: { visits: GradingVisit[]; photos?: boolean }) {
  if (!visits.length) return <p className="text-sm text-muted-foreground">لا توجد زيارات متابعة تصحيح مسجلة.</p>;
  const pct = commitmentPct(visits); const t = trend(visits);
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="rounded-lg bg-muted px-3 py-1">عدد الزيارات: <b>{visits.length.toLocaleString("ar-SA")}</b></span>
      <span className="rounded-lg bg-muted px-3 py-1">نسبة الالتزام: <b className="text-primary">{pct?.toLocaleString("ar-SA")}٪</b></span>
      {t !== null && <span className="inline-flex items-center gap-1 rounded-lg bg-muted px-3 py-1">{t > 0 ? <><TrendingUp className="h-4 w-4 text-status" />تحسّن عن الزيارة السابقة</> : t < 0 ? <><TrendingDown className="h-4 w-4 text-destructive" />تراجع عن الزيارة السابقة</> : <><Minus className="h-4 w-4" />مستوى ثابت</>}</span>}
    </div>
    <ul className="space-y-2">{visits.map((v) => <li key={v.id} className="rounded-xl border border-border bg-card p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><div className="min-w-0 text-sm"><b>{hijri(v.visit_date)}</b> <span className="text-xs text-muted-foreground">· {GRADING_TYPES[v.follow_type]} · {v.observer_name || "—"}</span></div><ResultBadge r={v.result} /></div>
      {v.notes && <p className="mt-2 whitespace-pre-line text-sm"><b>ملاحظات التصحيح:</b> {v.notes}</p>}
      {v.feedback && <p className="mt-1 whitespace-pre-line text-sm"><b>التغذية الراجعة للطلاب:</b> {v.feedback}</p>}
      {photos && <GradingPhotos paths={v.photos} />}
    </li>)}</ul>
  </div>;
}

export function GradingTeacherSummary({ teacherId, title = "متابعة تصحيح الكتب والواجبات" }: { teacherId: string; title?: string }) {
  const [visits, setVisits] = useState<GradingVisit[] | null>(null);
  useEffect(() => { setVisits(null); if (teacherId) void loadGradingVisits(teacherId).then(setVisits); }, [teacherId]);
  if (!teacherId) return null;
  return <section className="ds-card p-4"><h3 className="mb-3 font-display text-lg font-bold">{title}</h3>{visits === null ? <p className="text-sm text-muted-foreground">جارٍ التحميل…</p> : <GradingHistory visits={visits} photos={false} />}</section>;
}
