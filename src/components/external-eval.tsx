import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./external-eval.css";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Archive, Bell, CalendarClock, Check, ChevronLeft, ChevronRight, Layers3, Link2, Users, CheckCircle2, ChevronDown, Eye, FileUp, History, Pencil, Plus, Printer, RefreshCw, Search, Trash2, Upload, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PrintHeader } from "@/components/print-header";
import { printPage, openPreparedUrl } from "@/lib/print";
import { reportPdfPages } from "@/lib/performance-reports";
import { compressImage } from "@/lib/compress-image";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { currentEvidenceCount, evalDisplayState, evalRates, evalStatusNote, EVAL_STATUS_LABELS, EVAL_STATUS_PATH, evalNodeLabel, evalPersonalScope, evalRequirementPage, evalVisibleTab, evalMyRequirementOrder, evalCanSubmit, evalLinkTargets, evalSharedRequirements, evalEvidenceRows, evalItemProgress, readEvidenceItems, splitEvidenceText, type EvalEvidenceItem } from "@/lib/eval-presentation";
import { extractEvalRequirements } from "@/lib/external-eval.functions";
import { SelfEvaluation } from "@/components/self-evaluation";
import { EvidenceThumbnail } from "@/components/evidence-thumbnail";
import { EvalBulkDueForm, EvalVisitBanner } from "@/components/eval-due-dates";
import { EvalReviewQueue } from "@/components/eval-review-queue";
import { evalReviewQueue } from "@/lib/eval-review-queue";
import { EvalBulkAssignmentForm } from "@/components/eval-bulk-assignment";
import { evalUnassigned } from "@/lib/eval-bulk-assignment";
import { EvalRequirementModel } from "@/components/eval-model";
import { EvalPhotoCapture } from "@/components/eval-photo-capture";
import { EvalTeam } from "@/components/eval-team";
import { EvalActionHeatmap } from "@/components/eval-action-heatmap";
import { EvalWeeklyReminder } from "@/components/eval-weekly-reminder";
import { EvalReadiness } from "@/components/eval-readiness";

type Role = { id: string; name: string; sort: number; can_review: boolean };
type Member = { id: string; role_id: string; user_id: string; name: string };
type Node = { id: string; parent_id: string | null; level: string; title: string; sort: number; archived: boolean };
type Req = { id: string; model_file?: unknown; node_id: string | null; role_id: string | null; title: string; description: string; instructions: string; accepted_evidence: string; evidence_items: unknown; review_notes: string; kind: string; source_name: string; source_url: string; source_date: string | null; verified_at: string | null; due_date: string | null; due_manual: boolean; priority: string; status: string; archived: boolean; created_at: string; updated_at: string };
type Asg = { id: string; req_id: string; user_id: string; name: string; is_primary: boolean };
type Ev = { id: string; req_id: string; user_id: string; uploader_name: string; path: string; file_name: string; mime: string; size: number; description: string; replaces_id: string | null; superseded: boolean; created_at: string; item_id: string | null };
type Person = { user_id: string; name: string; title: string };
type Notif = { id: string; title: string; body: string; is_read: boolean; created_at: string; req_id: string | null; dedupe: string | null };
type SchoolInfo = { school: string; principal: string; edu: string; students: string; schoolDep: string };

const STATUS = EVAL_STATUS_LABELS;
const STATUS_CLS: Record<string, string> = { not_started: "bg-muted text-muted-foreground", in_progress: "bg-primary/10 text-primary", submitted: "bg-gold/20 text-foreground", needs_completion: "bg-destructive/10 text-destructive", completed: "bg-primary text-primary-foreground", late: "bg-destructive text-destructive-foreground" };
const PRIORITY: Record<string, string> = { high: "عالية", medium: "متوسطة", low: "منخفضة" };
const LEVEL: Record<string, string> = { domain: "مجال", standard: "معيار", indicator: "مؤشر", section: "قسم فرعي" };
const CHILD: Record<string, string> = { domain: "standard", standard: "indicator", indicator: "section", section: "section" };
const today = () => new Date().toISOString().slice(0, 10);
/** الحالة الظاهرة: المتأخر يُشتق من الموعد ولا يُخزَّن. */
export const effStatus = (r: Pick<Req, "status" | "due_date">) => (r.status !== "completed" && r.due_date && r.due_date < today() ? "late" : r.status);
const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
const btn = "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-sm hover:border-gold";
const btnP = "inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50";

const itemsOf = (r: Pick<Req, "evidence_items">) => readEvidenceItems(r.evidence_items);
/** نص الشواهد المقبولة للعرض والطباعة: العناصر إن وُجدت وإلا النص الأصلي. */
const acceptedText = (r: Pick<Req, "evidence_items" | "accepted_evidence">) => { const items = itemsOf(r); return items.length ? items.map((i) => i.title).join("\n") : r.accepted_evidence; };
const arNum = (n: number) => n.toLocaleString("ar-SA");
const OTHER_ITEM = "__other__";
const displayState = (r: Req, evs: Ev[]) => evalDisplayState(r, currentEvidenceCount(evs, r.id));

function Badge({ s }: { s: string }) { return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_CLS[s]}`}>{STATUS[s]}</span>; }
function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-foreground/40 p-3 sm:p-8" onClick={onClose}>
      <div className={`w-full ${wide ? "max-w-4xl" : "max-w-2xl"} rounded-2xl border border-border bg-card p-5 shadow-xl`} onClick={(e) => e.stopPropagation()} dir="rtl">
        <div className="mb-4 flex items-center justify-between gap-3"><h3 className="font-display text-lg font-extrabold">{title}</h3><button onClick={onClose} aria-label="إغلاق" className="rounded-lg p-1.5 hover:bg-muted"><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}

export function ExternalEval({ isAdmin, userId }: { isAdmin: boolean; userId: string }) {
  const [roles, setRoles] = useState<Role[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [nodes, setNodes] = useState<Node[]>([]);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [asg, setAsg] = useState<Asg[]>([]);
  const [evs, setEvs] = useState<Ev[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const reviewer = isAdmin;
  const loading = useRef(false);
  const [canApprove, setCanApprove] = useState(false);
  const [tab, setTab] = useState<string>(isAdmin ? "dash" : "mine");
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<Req> | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [visitDate, setVisitDate] = useState<string | null>(null);
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo>({ school: "", principal: "", edu: "", students: "", schoolDep: "" });

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
    await supabase.rpc("eval_due_alerts");
    const [r1, r2, r3, r4, r5, r6, r7, rv, approval, settings] = await Promise.all([
      supabase.from("eval_roles").select("*").order("sort"),
      supabase.from("eval_role_members").select("*"),
      supabase.from("eval_nodes").select("*").order("sort").order("created_at"),
      supabase.from("eval_requirements").select("*").order("created_at"),
      supabase.from("eval_assignees").select("*"),
      supabase.from("eval_evidence").select("*").order("created_at", { ascending: false }),
      supabase.from("eval_notifications").select("*").order("created_at", { ascending: false }).limit(50),
      supabase.rpc("eval_is_reviewer"),
      supabase.rpc("eval_can_approve"),
      supabase.from("eval_settings").select("visit_date").maybeSingle(),
    ]);
    const failed = [r1, r2, r3, r4, r5, r6, r7, rv, approval].find((r) => r.error);
    if (failed?.error) throw failed.error;
    const scoped = evalPersonalScope((r4.data ?? []) as Req[], (r5.data ?? []) as Asg[], (r6.data ?? []) as Ev[], userId, isAdmin);
    setRoles((r1.data ?? []) as Role[]); setMembers((r2.data ?? []) as Member[]); setNodes((r3.data ?? []) as Node[]);
    setReqs(scoped.requirements); setAsg(scoped.assignments); setEvs(scoped.evidence); setNotifs((r7.data ?? []) as Notif[]);
    setCanApprove(!approval.error && approval.data === true);
    if (!settings.error) setVisitDate(settings.data?.visit_date ?? null);
    } catch { toast.error("تعذر تحديث التقويم؛ أبقينا العرض الحالي"); }
    finally { loading.current = false; }
  }, [isAdmin, userId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const interval = window.setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", refresh); };
  }, [load]);
  useEffect(() => { void supabase.from("school_profile").select("school_name,principal_name,deputy_education_name,deputy_students_name,deputy_school_name").eq("id", 1).maybeSingle().then(({ data }) => setSchoolInfo({ school: data?.school_name ?? "", principal: data?.principal_name ?? "", edu: data?.deputy_education_name ?? "", students: data?.deputy_students_name ?? "", schoolDep: data?.deputy_school_name ?? "" })); }, []);
  useEffect(() => {
    if (!isAdmin) return;
    void supabase.rpc("platform_people_directory", {}).then(({data,error}) => {
      if (error) { toast.error('تعذّر تحميل قائمة حسابات المنصة'); return; }
      setPeople((data ?? []).flatMap(p => p.user_id ? [{user_id:p.user_id,name:p.full_name,title:p.job_title}] : []));
    });
  }, [isAdmin]);

  const active = reqs.filter((r) => !r.archived);
  const mine = active.filter((r) => asg.some((a) => a.req_id === r.id && a.user_id === userId));
  const unread = notifs.filter((n) => !n.is_read).length;
  const readAll = async () => { const ids = notifs.filter((n) => !n.is_read).map((n) => n.id); if (ids.length) await supabase.from("eval_notifications").update({ is_read: true }).in("id", ids); setNotifs((x) => x.map((n) => ({ ...n, is_read: true }))); };

  const tabs = [
    ...(reviewer ? [["dash", "لوحة المتابعة"]] : []),
    ...(canApprove ? [["review", "بانتظار المراجعة"]] : []),
    ...(canApprove ? [["self", "التقويم الذاتي"]] : []),
    ["mine", "متطلباتي"],
    ...(reviewer ? [["library", "مكتبة المتطلبات"]] : []),
    ...(isAdmin ? [["roles", "الأدوار والمسؤوليات"]] : []),
    ...(reviewer ? [["reports", "التقارير"]] : []),
  ];
  const visibleTab = evalVisibleTab(tab, isAdmin);
  const pending = evalReviewQueue(active).length;
  const evidenceSaved = (e: Ev) => setEvs((rows) => [e, ...rows.filter((row) => row.id !== e.id)]);
  const ctx = { roles, members, nodes, reqs: active, allReqs: reqs, asg, evs, people, isAdmin, reviewer, canApprove, userId, schoolInfo, visitDate, reload: load, openReq: setOpen, editReq: setEdit, evidenceSaved };

  return (
    <div className="external-eval-shell">
      <Hero list={reviewer ? active : mine} mine={!reviewer} evs={evs} />
      <EvalVisitBanner visitDate={visitDate} isAdmin={isAdmin} onSaved={setVisitDate} />
      <div className="sticky top-16 z-20 -mx-1 mb-5 flex items-center gap-2 bg-background/85 px-1 py-2 backdrop-blur">
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-2xl border border-border bg-card p-1 shadow-sm [scrollbar-width:none]">
          {tabs.map(([k, l]) => <Button variant="ghost" key={k} onClick={() => setTab(k ?? "mine")} className={`shrink-0 rounded-xl px-4 py-2 text-sm font-bold transition-all ${tab === k ? "bg-primary text-primary-foreground shadow-md" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>{l}{k === "review" && pending > 0 && <span data-testid="review-badge" className={`ms-1.5 rounded-full px-1.5 text-[11px] ${tab === k ? "bg-gold text-foreground" : "bg-gold/25 text-foreground"}`}>{pending}</span>}{k === "mine" && mine.length > 0 && <span className={`ms-1.5 rounded-full px-1.5 text-[11px] ${tab === k ? "bg-gold text-foreground" : "bg-muted"}`}>{mine.length}</span>}</Button>)}
        </div>
        <div className="relative shrink-0">
          <button onClick={() => { setNotifOpen((o) => !o); }} className={btn} aria-label="الإشعارات"><Bell className="h-4 w-4" />{unread > 0 && <span className="rounded-full bg-destructive px-1.5 text-xs text-destructive-foreground">{unread}</span>}</button>
          {notifOpen && (
            <div className="absolute end-0 top-11 z-30 w-80 max-w-[90vw] rounded-xl border border-border bg-card p-3 shadow-xl">
              <div className="mb-2 flex justify-between text-sm font-bold"><span>الإشعارات</span><button onClick={readAll} className="text-xs text-primary">تعليم الكل كمقروء</button></div>
              <div className="max-h-80 space-y-2 overflow-auto">
                {notifs.length === 0 && <p className="text-xs text-muted-foreground">لا توجد إشعارات</p>}
                {notifs.map((n) => <button key={n.id} onClick={() => { if (n.req_id) setOpen(n.req_id); else if (n.dedupe?.startsWith("weekly-summary:") && isAdmin) setTab("roles"); else if (n.dedupe?.startsWith("weekly:")) setTab("mine"); setNotifOpen(false); }} className={`block w-full rounded-lg border p-2 text-start text-xs ${n.is_read ? "border-border" : "border-gold bg-gold/5"}`}><b>{n.title}</b><div className="text-muted-foreground">{n.body}</div><div className="mt-1 text-[10px] text-muted-foreground">{new Date(n.created_at).toLocaleString("ar-SA")}</div></button>)}
              </div>
            </div>
          )}
        </div>
      </div>
      {visibleTab === "dash" && <Dashboard {...ctx} />}
      {visibleTab === "mine" && <ReqList {...ctx} list={evalMyRequirementOrder(mine)} directUpload empty="لا توجد متطلبات مسندة إليك حاليًا." />}
      {visibleTab === "review" && canApprove && <EvalReviewQueue reqs={active} evs={evs} asg={asg} onOpen={setOpen} onDone={load} />}
      {visibleTab === "library" && <Library {...ctx} />}
      {visibleTab === "roles" && <Roles {...ctx} />}
      {visibleTab === "reports" && <Reports {...ctx} />}
      {visibleTab === "self" && canApprove && <SelfEvaluation nodes={nodes} requirements={active} evidence={evs} />}
      {open && <ReqDetail {...ctx} id={open} onClose={() => setOpen(null)} />}
      {edit && <ReqEditor {...ctx} init={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function Ring({ v, kind, size = 84 }: { v: number; kind: RateKind; size?: number }) {
  const r = (size - 12) / 2, c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" role="img" aria-label={`${RATE[kind]} ${v}٪`} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90"><circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="10" className="stroke-primary-foreground/15" /><circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="10" strokeLinecap="round" className={`ee-ring-${kind} transition-all duration-700`} strokeDasharray={c} strokeDashoffset={c - (c * v) / 100} /></svg>
      <div className="absolute inset-0 grid place-items-center font-display text-xl font-extrabold">{v}٪</div>
    </div>
  );
}
function Hero({ list, mine, evs }: { list: Req[]; mine: boolean; evs: Ev[] }) {
  const c = (s: string) => list.filter((r) => displayState(r, evs) === s).length;
  const done = c("completed"); const rates = evalRates(list, evs); const v = rates.approval;
  const stats = [["المتطلبات", list.length], ["معتمدة", done], ["بانتظار الاعتماد", c("submitted")], ["قيد التنفيذ", c("in_progress")], ["يحتاج إلى استكمال", c("needs_completion")], ["متأخرة", c("late")]] as const;
  return (
    <div className="relative mb-5 border-b-4 border-gold bg-primary p-5 text-primary-foreground sm:p-6">
      <div className="relative grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
        <div data-testid="hero-rates" className="flex gap-4">{(["coverage", "approval"] as const).map((k) => <div key={k} className="text-center"><Ring v={rates[k]} kind={k} /><div className="mt-1.5 text-[11px] font-bold text-primary-foreground/85">{RATE[k]}</div></div>)}</div>
        <div className="min-w-0">
          <div className="text-xs text-primary-foreground/70">{mine ? "إنجازي في التقويم" : "إنجاز المدرسة في التقويم"}</div>
          <div className="font-display text-xl font-extrabold">{v === 100 && list.length ? "أبدعت! اعتُمدت جميع المتطلبات 🎉" : v >= 60 ? "تقدّم رائع، واصل" : list.length ? "خطوة بخطوة نحو الجاهزية" : "لا توجد متطلبات بعد"}</div>
          <div className="mt-1 text-xs text-primary-foreground/70">{rates.covered} من {list.length} لها شواهد · {done} من {list.length} معتمد</div>
          <RateLegend onDark />
        </div>
      </div>
      <div className="relative mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {stats.map(([l, n]) => <div key={l} className="border-s border-primary-foreground/20 px-2 py-1 text-center"><div className="font-display text-lg font-extrabold">{n}</div><div className="text-[11px] text-primary-foreground/75">{l}</div></div>)}
      </div>
    </div>
  );
}
const STEPS: readonly string[] = EVAL_STATUS_PATH;
function StatusPath({ s }: { s: string }) {
  const side = s === "needs_completion";
  const i = side ? 1 : STEPS.indexOf(s);
  return (
    <div className="mb-3 rounded-lg border border-border p-3" data-testid="eval-status-path">
      <ol className="grid grid-cols-4 gap-1 text-center text-[11px] font-bold">
        {STEPS.map((k, j) => <li key={k} aria-current={j === i && !side ? "step" : undefined} className={j <= i ? "text-primary" : "text-muted-foreground"}><span className={`mb-1 block h-1.5 rounded-full ${j <= i ? (j === 3 ? "bg-gold" : "bg-primary") : "bg-muted"}`} />{STATUS[k]}</li>)}
      </ol>
      {side && <p className="mt-2 text-xs font-bold text-destructive">يحتاج إلى استكمال — أكمل ما ورد في ملاحظات المراجعة ثم اضغط «إرسال للمراجعة».</p>}
    </div>
  );
}
function Steps({ s }: { s: string }) {
  const i = s === "needs_completion" ? 1 : s === "late" ? 0 : STEPS.indexOf(s);
  return <div className="flex gap-1">{STEPS.map((k, j) => <span key={k} className={`h-1.5 flex-1 rounded-full ${j <= i ? (s === "needs_completion" || s === "late" ? "bg-destructive" : j === 3 ? "bg-gold" : "bg-primary") : "bg-muted"}`} />)}</div>;
}

type Ctx = { roles: Role[]; members: Member[]; nodes: Node[]; reqs: Req[]; allReqs: Req[]; asg: Asg[]; evs: Ev[]; people: Person[]; isAdmin: boolean; reviewer: boolean; canApprove: boolean; userId: string; schoolInfo: SchoolInfo; visitDate: string | null; reload: () => Promise<void>; openReq: (id: string) => void; editReq: (r: Partial<Req>) => void; evidenceSaved: (e: Ev) => void };

/** اسم صاحب الدور الوظيفي من بيانات المنصة (مدير المدرسة والوكلاء). */
function roleHolder(name: string, s: SchoolInfo): string {
  if (name.includes("مدير")) return s.principal || "";
  if (name.includes("وكيل")) {
    if (name.includes("التعليمية")) return s.edu || "";
    if (name.includes("الطلاب")) return s.students || "";
    if (name.includes("المدرسية")) return s.schoolDep || "";
    return [s.edu, s.students, s.schoolDep].filter(Boolean).join("، ");
  }
  return "";
}

/** مسار المتطلب في الشجرة: مجال › معيار › مؤشر */
/** يسند كل متطلب مرتبط بدور إلى موظفي ذلك الدور تلقائيًا (لا يحذف إسنادًا قائمًا). */
async function syncRoleAssignees(ctx: Ctx, roleIds?: string[]) {
  const { data: reqs } = await supabase.from("eval_requirements").select("id,role_id").not("role_id", "is", null);
  const { data: asg } = await supabase.from("eval_assignees").select("req_id,user_id,is_primary");
  const { data: mem } = await supabase.from("eval_role_members").select("role_id,user_id,name");
  const add: { req_id: string; user_id: string; name: string; is_primary: boolean }[] = [];
  for (const r of reqs ?? []) {
    if (roleIds && (!r.role_id || !roleIds.includes(r.role_id))) continue;
    const ms = (mem ?? []).filter((m) => m.role_id === r.role_id); const ex = (asg ?? []).filter((a) => a.req_id === r.id);
    let hasP = ex.some((a) => a.is_primary);
    for (const m of ms) if (!ex.some((a) => a.user_id === m.user_id)) { add.push({ req_id: r.id, user_id: m.user_id, name: m.name, is_primary: !hasP }); hasP = true; }
  }
  if (add.length) { const { error } = await supabase.from("eval_assignees").insert(add); if (error) toast.error(error.message); }
  return add.length;
}

function nodePath(nodes: Node[], id: string | null) {
  const out: Node[] = []; let cur = nodes.find((n) => n.id === id);
  while (cur) { out.unshift(cur); const parentId = cur.parent_id; cur = nodes.find((n) => n.id === parentId); }
  return out;
}
type RateKind = "coverage" | "approval";
const RATE: Record<RateKind, string> = { coverage: "التغطية بالشواهد", approval: "نسبة الاعتماد" };
const RATE_SHORT: Record<RateKind, string> = { coverage: "التغطية", approval: "الاعتماد" };
const RATE_HINT: Record<RateKind, string> = { coverage: "متطلبات لها شاهد واحد على الأقل", approval: "متطلبات اعتمدها المدير" };
const pct = (list: Req[]) => (list.length ? Math.round((list.filter((r) => r.status === "completed").length / list.length) * 100) : 0);

function Filters({ ctx, f, setF }: { ctx: Ctx; f: Record<string, string>; setF: (f: Record<string, string>) => void }) {
  const domains = ctx.nodes.filter((n) => !n.parent_id && !n.archived);
  const standards = ctx.nodes.filter((n) => n.level === "standard" && !n.archived && (!f["domain"] || n.parent_id === f["domain"]));
  const names = [...new Map(ctx.asg.map((a) => [a.user_id, a.name])).entries()].sort((a, b) => a[1].localeCompare(b[1], "ar"));
  const s = (k: string) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
      <div className="relative col-span-2 sm:col-span-4 lg:col-span-1"><Search className="absolute end-3 top-2.5 h-4 w-4 text-muted-foreground" /><input className={inp} placeholder="بحث" value={f["q"] ?? ""} onChange={s("q")} /></div>
      <select aria-label="الموظف" className={inp} value={f["user"] ?? ""} onChange={(e) => setF({ ...f, user: e.target.value, domain: "", standard: "", role: "" })}><option value="">كل الموظفين</option>{names.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
      <select className={inp} value={f["role"] ?? ""} onChange={s("role")}><option value="">كل الأدوار</option>{ctx.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
      <select className={inp} value={f["domain"] ?? ""} onChange={(e) => setF({ ...f, domain: e.target.value, standard: "" })}><option value="">كل المجالات</option>{domains.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select>
      <select className={inp} value={f["standard"] ?? ""} onChange={s("standard")}><option value="">كل المعايير</option>{standards.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select>
      <select className={inp} value={f["status"] ?? ""} onChange={s("status")}><option value="">كل الحالات</option>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <input type="date" className={inp} title="مستحق حتى" value={f["due"] ?? ""} onChange={s("due")} />
    </div>
  );
}
function applyFilters(ctx: Ctx, list: Req[], f: Record<string, string>) {
  return list.filter((r) => {
    const path = nodePath(ctx.nodes, r.node_id).map((n) => n.id);
    if (f["q"] && !`${r.title} ${r.description}`.includes(f["q"])) return false;
    if (f["user"] && !ctx.asg.some((a) => a.req_id === r.id && a.user_id === f["user"])) return false;
    if (f["role"] && r.role_id !== f["role"]) return false;
    if (f["domain"] && !path.includes(f["domain"])) return false;
    if (f["standard"] && !path.includes(f["standard"])) return false;
    if (f["status"] && displayState(r, ctx.evs) !== f["status"]) return false;
    if (f["due"] && (!r.due_date || r.due_date > f["due"])) return false;
    return true;
  });
}

function RateLegend({ onDark }: { onDark?: boolean }) {
  return <ul data-testid="rate-legend" className={`mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] ${onDark ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
    {(["coverage", "approval"] as const).map((k) => <li key={k} className="flex items-center gap-1.5"><i aria-hidden className={`size-2.5 shrink-0 rounded-full ee-dot-${k}`} /><span><b>{RATE[k]}:</b> {RATE_HINT[k]}</span></li>)}
  </ul>;
}
function DualRate({ rows, evs }: { rows: Req[]; evs: Ev[] }) {
  const rates = evalRates(rows, evs);
  return <div data-testid="dual-rate" className="grid gap-1.5">
    {(["coverage", "approval"] as const).map((k) => <div key={k} className="grid grid-cols-[4.75rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-xs" title={RATE_HINT[k]}>
      <span className="flex items-center gap-1.5 text-muted-foreground"><i aria-hidden className={`size-2 shrink-0 rounded-full ee-dot-${k}`} />{RATE_SHORT[k]}</span>
      <progress aria-label={RATE[k]} max={100} value={rates[k]} className={`ee-progress ee-progress-${k} h-2 w-full`} />
      <b data-rate={k} className="text-end tabular-nums">{rates[k]}٪</b>
    </div>)}
  </div>;
}

function Dashboard(ctx: Ctx) {
  const [f, setF] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState("");
  const [actionList, setActionList] = useState<{ ids: string[]; title: string } | null>(null);
  const [bulk, setBulk] = useState(false);
  const [assignmentOpen, setAssignmentOpen] = useState<"missing" | "all" | null>(null);
  const unassigned = evalUnassigned(ctx.reqs, ctx.asg);
  const list = applyFilters(ctx, ctx.reqs, f);
  const domains = ctx.nodes.filter((n) => !n.parent_id && !n.archived);
  const under = (id: string) => list.filter((r) => nodePath(ctx.nodes, r.node_id).some((n) => n.id === id));
  const nodeLabel = (n: Node) => evalNodeLabel(n.title, ctx.reqs.filter((r) => nodePath(ctx.nodes, r.node_id).some((p) => p.id === n.id)));
  const uncategorized = list.filter((r) => !nodePath(ctx.nodes, r.node_id).some((n) => domains.some((d) => d.id === n.id)));
  const choices = [...domains.map((d) => ({ id: d.id, title: nodeLabel(d), rows: under(d.id) })).filter((d) => !f["user"] || d.rows.length), ...(uncategorized.length ? [{ id: "unclassified", title: "غير مصنف", rows: uncategorized }] : [])];
  const current = choices.find((d) => d.id === (f["domain"] || selected)) ?? choices.find((d) => d.rows.length) ?? choices[0];
  const focused = current?.rows ?? [];
  const standards = ctx.nodes.filter((n) => n.parent_id === current?.id && !n.archived);
  const people = [...new Map(ctx.asg.map((a) => [a.user_id, a.name])).entries()].map(([id, name]) => ({ id, name, rows: list.filter((r) => ctx.asg.some((a) => a.req_id === r.id && a.user_id === id)) })).filter((p) => p.rows.length).sort((a, b) => pct(b.rows) - pct(a.rows) || evalRates(b.rows, ctx.evs).coverage - evalRates(a.rows, ctx.evs).coverage);
  const done = focused.filter((r) => r.status === "completed").length;
  const uploaded = focused.filter((r) => currentEvidenceCount(ctx.evs, r.id) > 0).length;
  const changeDomain = (id: string) => { setSelected(id); setF((v) => ({ ...v, domain: "", standard: "" })); };
  return (
    <div>
      {ctx.isAdmin && <EvalActionHeatmap isAdmin={ctx.isAdmin} onList={(ids, title) => setActionList({ ids, title })} />}
      {actionList && <Modal title={actionList.title} wide onClose={() => setActionList(null)}><p className="mb-3 text-sm text-muted-foreground">{actionList.ids.length.toLocaleString("ar-SA")} متطلب</p><ReqList {...ctx} openReq={(id) => { setActionList(null); ctx.openReq(id); }} list={ctx.reqs.filter(r => actionList.ids.includes(r.id))} allRows empty="لا توجد متطلبات في هذه المجموعة." /></Modal>}
      <Filters ctx={ctx} f={f} setF={setF} />
      {ctx.isAdmin && <EvalTeam isAdmin={ctx.isAdmin} onPerson={(id) => setF({ user: id })} />}
      {ctx.isAdmin && <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm">
        <span className="text-muted-foreground">{ctx.reqs.filter((r) => !r.due_date).length} متطلب بلا موعد استحقاق من {ctx.reqs.length}</span>
        <button className={btnP} onClick={() => setBulk(true)}><CalendarClock className="h-4 w-4" />تحديد المواعيد بالجملة</button>
      </div>}
      {ctx.isAdmin && <section aria-label="متطلبات غير مسندة" className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-destructive/30 bg-card p-3">
        <button className="min-w-0 text-start" onClick={() => setAssignmentOpen("missing")}><b className="block text-sm text-destructive">{unassigned.length.toLocaleString("ar-SA")} متطلبًا بلا مسؤول</b><span className="text-xs text-muted-foreground">عرض القائمة واقتراح المسؤول حسب الدور</span></button>
        <Button variant="outline" className="shrink-0" onClick={() => setAssignmentOpen("all")}><Users className="h-4 w-4" />إسناد بالجملة</Button>
      </section>}
      {assignmentOpen && <Modal title={assignmentOpen === "missing" ? "المتطلبات غير المسندة" : "إسناد المتطلبات بالجملة"} wide onClose={() => setAssignmentOpen(null)}><EvalBulkAssignmentForm reqs={ctx.reqs} asg={ctx.asg} roles={ctx.roles} members={ctx.members} people={ctx.people} onlyUnassigned={assignmentOpen === "missing"} onDone={(changed) => { setAssignmentOpen(null); if (changed) void ctx.reload(); }} /></Modal>}
      {bulk && <Modal title="تحديد المواعيد بالجملة" wide onClose={() => setBulk(false)}><EvalBulkDueForm nodes={ctx.nodes} reqs={ctx.reqs} visitDate={ctx.visitDate} onDone={(changed) => { setBulk(false); if (changed) void ctx.reload(); }} /></Modal>}
      {f["user"] ? <section aria-label="جميع سجلات الموظف" className="border-y border-border py-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h3 className="font-display font-bold">سجلات {ctx.people.find((p) => p.user_id === f["user"])?.name ?? ctx.asg.find((a) => a.user_id === f["user"])?.name}</h3><span className="text-sm text-muted-foreground">{list.length} متطلب</span></div>
        <div className="mb-4 max-w-xl"><DualRate rows={list} evs={ctx.evs} /><RateLegend /></div>
        <ReqList key={f["user"]} {...ctx} list={list} allRows empty="لا توجد متطلبات مسندة لهذا الموظف." />
      </section> : <section aria-label="الإنجاز حسب المجال والمعيار والمؤشر" className="border-y border-border py-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 font-display font-bold"><Layers3 className="h-5 w-5 text-primary" />الإنجاز حسب المجال والمعيار والمؤشر</h3>
          <span className="text-xs text-muted-foreground">{domains.length} مجال · {list.length} متطلب</span>
        </div>
        <div className="mb-4"><RateLegend /></div>
        <Tabs dir="rtl" value={current?.id ?? ""} onValueChange={changeDomain}>
          <div className="max-h-36 overflow-auto border-b border-border pb-3">
            <TabsList aria-label="المجالات" className="flex h-auto w-full flex-wrap justify-start gap-1.5 rounded-none bg-transparent p-0">
              {choices.map((d) => <TabsTrigger key={d.id} value={d.id} className="h-auto max-w-full gap-2 whitespace-normal border border-border px-3 py-2 text-start data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"><span className="min-w-0 break-words">{d.title}</span><span className="shrink-0 text-xs opacity-70">{d.rows.length} متطلب</span></TabsTrigger>)}
            </TabsList>
          </div>
        </Tabs>
        {current ? <div key={current.id} className="motion-safe:animate-in motion-safe:fade-in">
          <div className="grid gap-5 py-5 lg:grid-cols-[1fr_auto]">
            <div className="min-w-0"><div className="mb-1 text-xs text-muted-foreground">المجال المحدد</div><h4 className="font-display text-lg font-bold text-primary">{current.title}</h4><div className="mt-3 max-w-xl"><DualRate rows={focused} evs={ctx.evs} /></div></div>
            <div className="grid grid-cols-3 gap-4 text-center text-xs"><div><b className="mb-1 block text-xl">{focused.length}</b>متطلب</div><div><b className="mb-1 block text-xl text-success">{uploaded}</b>بشواهد</div><div><b className="mb-1 block text-xl text-primary">{done}</b>معتمد</div></div>
          </div>
          {standards.length > 0 && <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {standards.map((standard) => { const rows = under(standard.id); const indicators = ctx.nodes.filter((n) => n.parent_id === standard.id && !n.archived); return <details key={standard.id} className="group rounded-lg border border-border bg-card">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-3"><ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" /><div className="min-w-0 flex-1"><div className="text-[11px] text-muted-foreground">{LEVEL[standard.level] ?? "معيار"} · {rows.length} متطلب</div><b className="break-words text-sm">{nodeLabel(standard)}</b></div><div className="w-full"><DualRate rows={rows} evs={ctx.evs} /></div></summary>
              <div className="space-y-3 border-t border-border p-3">{indicators.map((indicator) => { const rows = under(indicator.id); return <div key={indicator.id}><div className="mb-1 flex flex-wrap justify-between gap-3 text-xs"><span className="min-w-0 break-words">{nodeLabel(indicator)}</span><b className="shrink-0">{rows.length} متطلب</b></div><DualRate rows={rows} evs={ctx.evs} /></div>; })}{!indicators.length && <p className="text-xs text-muted-foreground">لا توجد مؤشرات تحت هذا المعيار.</p>}</div>
            </details>; })}
          </div>}
          <div className="mb-3 mt-5 flex items-center justify-between gap-2"><h4 className="text-sm font-bold">متطلبات {current.title}</h4><span className="text-xs text-muted-foreground">{focused.length} متطلب</span></div>
          <ReqList key={current.id + JSON.stringify(f)} {...ctx} list={focused} empty="لا توجد متطلبات مطابقة في هذا المجال." />
        </div> : <p className="py-5 text-sm text-muted-foreground">لا توجد مجالات مسجلة.</p>}
      </section>}
      <section className="py-5">
        <h3 className="mb-2 flex items-center gap-2 font-bold"><Users className="h-5 w-5 text-primary" />الإنجاز لكل موظف</h3>
        <div className="mb-4"><RateLegend /></div>
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">{people.map((p) => <div key={p.id} data-testid="person-rates"><div className="mb-2 flex items-start justify-between gap-3 text-sm"><span className="min-w-0">{p.name}<span className="mt-1 block text-xs text-muted-foreground">{p.rows.length} متطلب</span></span></div><DualRate rows={p.rows} evs={ctx.evs} /></div>)}</div>
      </section>
      <details className="border-t border-border py-4"><summary className="flex cursor-pointer items-center gap-2 text-sm font-bold"><History className="h-4 w-4 text-primary" />أحدث الشواهد والملاحظات<ChevronDown className="ms-auto h-4 w-4" /></summary><div className="mt-3 grid gap-x-6 sm:grid-cols-2">{ctx.evs.filter((e) => !e.superseded && list.some((r) => r.id === e.req_id)).slice(0, 8).map((e) => <Button key={e.id} variant="ghost" onClick={() => ctx.openReq(e.req_id)} className="h-auto min-w-0 justify-start whitespace-normal border-b border-border py-3 text-start"><FileUp className="text-success" /><span className="min-w-0"><span className="block break-words text-sm">{ctx.reqs.find((r) => r.id === e.req_id)?.title}</span><span className="text-xs font-normal text-muted-foreground">{e.uploader_name} · {new Date(e.created_at).toLocaleDateString("ar-SA")}</span></span></Button>)}</div></details>
      <details className="border-t border-border py-4"><summary className="cursor-pointer text-sm font-bold">المواعيد القادمة</summary><div className="mt-3">{list.filter((r) => r.status !== "completed" && r.due_date && r.due_date >= today()).map((r) => <Button key={r.id} variant="ghost" onClick={() => ctx.openReq(r.id)} className="h-auto w-full justify-between whitespace-normal text-start"><span>{r.title}</span><span>{r.due_date}</span></Button>)}</div></details>
    </div>
  );
}

function ReqList(ctx: Ctx & { list: Req[]; empty: string; allRows?: boolean; directUpload?: boolean }) {
  const [st, setSt] = useState(""); const [q, setQ] = useState(""); const [page, setPage] = useState(0);
  if (!ctx.list.length) return <div className="rounded-3xl border-2 border-dashed border-gold/50 bg-card p-10 text-center"><div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-gold/15"><Check className="h-7 w-7 text-gold" /></div><p className="text-sm text-muted-foreground">{ctx.empty}</p></div>;
  const counts = (k: string) => ctx.list.filter((r) => displayState(r, ctx.evs) === k).length;
  const list = ctx.list.filter((r) => (!st || displayState(r, ctx.evs) === st) && (!q || r.title.includes(q)));
  const pages = ctx.allRows ? 1 : Math.ceil(list.length / 9);
  const safePage = Math.min(page, Math.max(0, pages - 1));
  return (
    <div>
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        {[["", "الكل", ctx.list.length] as const, ...Object.keys(STATUS).map((k) => [k, STATUS[k] ?? k, counts(k)] as const).filter(([, , n]) => n)].map(([k, l, n]) => <Button variant="ghost" key={k} onClick={() => { setSt(k); setPage(0); }} className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition ${st === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-gold"}`}>{l} <span className="opacity-70">{n}</span></Button>)}
      </div>
      {ctx.list.length > 6 && <div className="relative mb-3"><Search className="absolute end-3 top-2.5 h-4 w-4 text-muted-foreground" /><input className={`${inp} rounded-xl`} placeholder="ابحث في المتطلبات…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /></div>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {evalRequirementPage(list, safePage, ctx.allRows).map((r) => {
          const path = nodePath(ctx.nodes, r.node_id).map((n) => n.title).join(" › ");
          const a = ctx.asg.filter((x) => x.req_id === r.id);
          const n = ctx.evs.filter((e) => e.req_id === r.id && !e.superseded).length;
          const es = displayState(r, ctx.evs);
          const items = evalItemProgress(itemsOf(r), ctx.evs, r.id);
          const mine = a.some((x) => x.user_id === ctx.userId);
          return (
            <RequirementCard key={r.id} ctx={ctx} r={r} directUpload={!!ctx.directUpload}>
              <span className={`absolute inset-y-0 start-0 w-1 ${es === "completed" ? "bg-gold" : es === "late" || es === "needs_completion" ? "bg-destructive" : "bg-primary"}`} />
              <div className="flex flex-wrap items-start justify-between gap-2"><b className="min-w-0 flex-1 basis-40 break-words leading-7">{r.title}</b><span className="shrink-0"><Badge s={es} /></span></div>
              {path && <div className="mt-1 truncate text-xs text-muted-foreground">{path}</div>}
              {r.role_id && <div className="mt-1 text-xs font-bold text-primary">{ctx.roles.find((role) => role.id === r.role_id)?.name}</div>}
              <div className="mt-3"><Steps s={es} /></div>
              <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                <span className={`rounded-full px-2 py-0.5 ${r.kind === "official" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{r.kind === "official" ? "رسمي موثق" : "داخلي"}</span>
                {r.priority === "high" && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-destructive">أولوية عالية</span>}
                {r.due_date && <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">حتى {r.due_date}</span>}
                <span className={`rounded-full px-2 py-0.5 ${n ? "bg-gold/20 text-foreground" : "bg-muted text-muted-foreground"}`}>📎 {n} شاهد</span>
                {items.total > 0 && <span data-testid="items-progress" className={`rounded-full px-2 py-0.5 font-bold ${items.done === items.total ? "bg-success/15 text-success" : "bg-primary/10 text-primary"}`}>العناصر {arNum(items.done)} من {arNum(items.total)}</span>}
              </div>
              {a.length > 0 && <div className="mt-2 truncate text-xs text-muted-foreground">👤 {a.map((x) => x.name + (x.is_primary ? " (أساسي)" : "")).join("، ")}</div>}
              {r.review_notes && es === "needs_completion" && <div className="mt-2 line-clamp-2 rounded-lg bg-destructive/10 p-2 text-xs text-destructive">{r.review_notes}</div>}
              {!ctx.directUpload && (mine || ctx.isAdmin) && es !== "completed" && <div className="mt-auto pt-3"><span className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gold/15 py-2 text-xs font-bold text-foreground transition group-hover:bg-gold group-hover:text-foreground"><Upload className="h-3.5 w-3.5" />{n ? "إضافة شاهد / إرسال" : "ارفع شاهدك الآن"}</span></div>}
            </RequirementCard>
          );
        })}
      </div>
      {pages > 1 && <div className="mt-4 flex items-center justify-between border-t border-border pt-3"><span className="text-xs text-muted-foreground">{safePage * 9 + 1}–{Math.min((safePage + 1) * 9, list.length)} من {list.length}</span><div className="flex items-center gap-2"><Button variant="outline" size="icon" aria-label="الصفحة السابقة" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}><ChevronRight /></Button><span className="text-xs">{safePage + 1} / {pages}</span><Button variant="outline" size="icon" aria-label="الصفحة التالية" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)}><ChevronLeft /></Button></div></div>}
      {!list.length && <p className="p-6 text-center text-sm text-muted-foreground">لا نتائج مطابقة.</p>}
    </div>
  );
}

async function uploadRequirementEvidence(ctx: Ctx, r: Req, raw: File, description = "", replaces_id: string | null = null, linkIds: string[] = [], itemId: string | null = null) {
  const blob = await compressImage(raw);
  const f = blob === raw ? raw : new File([blob], raw.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  if (f.size > 200 * 1024 * 1024) throw new Error(`${raw.name}: الحد الأعلى ٢٠٠ ميجابايت`);
  const path = `${r.id}/${ctx.userId}/${crypto.randomUUID()}.${f.name.split(".").pop() || "bin"}`;
  const up = await supabase.storage.from("external-eval").upload(path, f, { contentType: f.type || "application/octet-stream" });
  if (up.error) throw new Error("تعذّر رفع الملف");
  const name = ctx.asg.find((a) => a.user_id === ctx.userId)?.name || ctx.people.find((p) => p.user_id === ctx.userId)?.name || "";
  const rows = evalEvidenceRows({ req_id: r.id, user_id: ctx.userId, uploader_name: name, path, file_name: f.name, mime: f.type, size: f.size, description: description.trim(), replaces_id, item_id: itemId }, linkIds);
  const { data, error } = await supabase.from("eval_evidence").insert(rows).select("*");
  if (error || !data?.length) {
    await supabase.storage.from("external-eval").remove([path]);
    throw new Error("تعذّر حفظ الشاهد؛ حاول مجددًا");
  }
  for (const row of [...(data as Ev[])].reverse()) ctx.evidenceSaved(row);
}

/** اختيار متطلبات أخرى مسندة للمستخدم نفسه ليظهر فيها الشاهد المرفوع دون رفعه مرة ثانية. */
function EvidenceLinkPicker({ ctx, r, value, onChange, disabled }: { ctx: Ctx; r: Req; value: string[]; onChange: (ids: string[]) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const targets = evalLinkTargets(ctx.allReqs, ctx.asg, ctx.userId, r.id);
  if (!targets.length) return null;
  const picked = value.filter((id) => targets.some((t) => t.id === id));
  return <div className="rounded-lg border border-border bg-background text-start">
    <button type="button" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2 text-xs font-bold disabled:opacity-60"><Link2 className="size-4 shrink-0 text-primary" /><span className="min-w-0 flex-1 text-start">ربطه بمتطلبات أخرى</span>{picked.length > 0 && <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-[11px] text-primary-foreground">{picked.length}</span>}<ChevronDown className={`size-4 shrink-0 transition ${open ? "rotate-180" : ""}`} /></button>
    {open && <div role="group" aria-label={`متطلبات أخرى لربط شاهد ${r.title}`} className="max-h-44 space-y-1 overflow-y-auto border-t border-border p-2">
      <p className="px-1 pb-1 text-[11px] text-muted-foreground">يُحفظ الملف مرة واحدة ويظهر في كل متطلب تختاره من متطلباتك.</p>
      {targets.map((t) => <label key={t.id} className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-1.5 text-xs hover:bg-muted"><input type="checkbox" className="mt-0.5 shrink-0" disabled={disabled} checked={picked.includes(t.id)} onChange={(e) => onChange(e.target.checked ? [...picked, t.id] : picked.filter((id) => id !== t.id))} /><span className="min-w-0 break-words">{t.title}</span></label>)}
    </div>}
  </div>;
}

/** اختيار عنصر «الشواهد المقبولة» الذي يغطيه الشاهد المرفوع؛ يُؤشَّر العنصر تلقائيًا بعد الحفظ. */
function EvidenceItemPicker({ ctx, r, value, onChange, disabled }: { ctx: Ctx; r: Req; value: string; onChange: (v: string) => void; disabled: boolean }) {
  const p = evalItemProgress(itemsOf(r), ctx.evs, r.id);
  if (!p.total) return null;
  return <label className="block text-start text-xs font-bold">العنصر الذي يغطيه الشاهد
    <select aria-label={`العنصر الذي يغطيه شاهد ${r.title}`} className={`${inp} mt-1 text-xs font-normal`} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">— اختر العنصر —</option>
      {p.rows.map((i) => <option key={i.id} value={i.id}>{i.count ? "✓ " : ""}{i.title}</option>)}
      <option value={OTHER_ITEM}>شاهد إضافي خارج القائمة</option>
    </select>
  </label>;
}
const needItem = (r: Req, item: string) => { if (itemsOf(r).length && !item) { toast.error("اختر العنصر الذي يغطيه الشاهد أولًا"); return true; } return false; };
const itemValue = (r: Req, item: string) => (itemsOf(r).some((i) => i.id === item) ? item : null);

function RequirementCard({ ctx, r, directUpload, children }: { ctx: Ctx; r: Req; directUpload: boolean; children: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [links, setLinks] = useState<string[]>([]);
  const [item, setItem] = useState("");
  const canUpload = directUpload && r.status !== "completed" && (ctx.isAdmin || ctx.asg.some((a) => a.req_id === r.id && a.user_id === ctx.userId));
  const upload = async (files: File[]) => {
    if (!canUpload || working.current || !files.length) return false;
    if (needItem(r, item)) { setDragging(false); return false; }
    working.current = true; setBusy(true); setDragging(false);
    let saved = 0;
    try {
      const linkIds = evalLinkTargets(ctx.allReqs, ctx.asg, ctx.userId, r.id).filter((t) => links.includes(t.id)).map((t) => t.id);
      for (const file of files) { await uploadRequirementEvidence(ctx, r, file, "", null, linkIds, itemValue(r, item)); saved++; }
      toast.success(linkIds.length ? `رُفع ${saved} شاهد وظهر في ${linkIds.length} متطلب آخر` : `رُفع ${saved} شاهد`);
      setLinks([]); setItem("");
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "تعذّر رفع الشاهد"); return false; }
    finally { if (saved) await ctx.reload(); working.current = false; setBusy(false); }
  };
  const submit = async () => {
    if (working.current || !canUpload || !evalCanSubmit(r.status)) return;
    working.current = true; setBusy(true);
    try {
      const { error } = await supabase.rpc("eval_set_status", { _id: r.id, _status: "submitted", _note: "" });
      if (error) throw error;
      toast.success("أُرسل المتطلب للمراجعة"); await ctx.reload();
    } catch { toast.error("تعذّر إرسال المتطلب للمراجعة"); }
    finally { working.current = false; setBusy(false); }
  };
  return <article aria-label={r.title} aria-busy={busy} onDragOver={(e) => { if (directUpload) { e.preventDefault(); if (canUpload && !busy) { e.dataTransfer.dropEffect = "copy"; setDragging(true); } } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) setDragging(false); }} onDrop={(e) => { if (directUpload) { e.preventDefault(); setDragging(false); void upload(Array.from(e.dataTransfer.files)); } }} className={`group relative flex min-w-0 flex-col overflow-hidden rounded-lg border bg-card p-4 text-start transition-all hover:border-gold hover:shadow-sm ${dragging ? "border-primary ring-2 ring-primary bg-primary/5" : "border-border"}`}>
    <div role="button" tabIndex={0} aria-label={`فتح المتطلب: ${r.title}`} onClick={() => ctx.openReq(r.id)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); ctx.openReq(r.id); } }} className="flex flex-1 cursor-pointer flex-col">{children}</div>
    {canUpload && <div className="mt-auto space-y-2 pt-3">
      <input ref={input} type="file" hidden multiple disabled={busy} aria-label={`شواهد ${r.title}`} accept=".pdf,.doc,.docx,.xls,.xlsx,image/*" onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; void upload(files); }} />
      <EvidenceItemPicker ctx={ctx} r={r} value={item} onChange={setItem} disabled={busy} />
      <EvidenceLinkPicker ctx={ctx} r={r} value={links} onChange={setLinks} disabled={busy} />
      <Button variant="outline" className="w-full" disabled={busy} onClick={() => { if (!needItem(r, item)) input.current?.click(); }}><Upload className="size-4" />{busy ? "جارٍ الحفظ…" : "رفع شاهد"}</Button>
      <EvalPhotoCapture disabled={busy} beforeCapture={() => !needItem(r, item)} onUpload={(file) => upload([file])} />
      <p className="text-center text-[11px] text-muted-foreground" aria-live="polite">{dragging ? "أفلت الملفات لرفعها" : "أو اسحب الملفات وأفلتها على البطاقة"}</p>
      {currentEvidenceCount(ctx.evs, r.id) > 0 && evalCanSubmit(r.status) && <Button className="w-full" disabled={busy} onClick={() => void submit()}>إرسال للمراجعة</Button>}
    </div>}
  </article>;
}

function ReqDetail(ctx: Ctx & { id: string; onClose: () => void }) {
  const r = ctx.allReqs.find((x) => x.id === ctx.id);
  const [events, setEvents] = useState<{ id: string; action: string; note: string; actor_email: string; created_at: string }[]>([]);
  const [desc, setDesc] = useState(""); const [busy, setBusy] = useState(false); const [note, setNote] = useState("");
  const [replace, setReplace] = useState<string | null>(null); const [showOld, setShowOld] = useState(false);
  const [links, setLinks] = useState<string[]>([]);
  const [item, setItem] = useState("");
  const loadEv = useCallback(() => { void supabase.from("eval_events").select("*").eq("req_id", ctx.id).order("created_at", { ascending: false }).then(({ data }) => setEvents((data ?? []) as never)); }, [ctx.id]);
  useEffect(loadEv, [loadEv]);
  if (!r) return <Modal title="المتطلب" onClose={ctx.onClose}><p className="text-sm text-muted-foreground">المتطلب غير متاح.</p></Modal>;
  const mine = ctx.asg.some((a) => a.req_id === r.id && a.user_id === ctx.userId);
  const canUpload = (mine || ctx.isAdmin) && r.status !== "completed";
  const files = ctx.evs.filter((e) => e.req_id === r.id && (showOld || !e.superseded));
  const after = async () => { await ctx.reload(); loadEv(); };

  const upload = async (list: FileList | File[] | null) => {
    if (!canUpload || busy || !list?.length) return false;
    const old = replace ? ctx.evs.find((e) => e.id === replace)?.item_id ?? null : null;
    if (!replace && needItem(r, item)) return false;
    const itemId = item ? itemValue(r, item) : old;
    setBusy(true);
    let saved = 0;
    try {
      const linkIds = replace ? [] : evalLinkTargets(ctx.allReqs, ctx.asg, ctx.userId, r.id).filter((t) => links.includes(t.id)).map((t) => t.id);
      for (const raw of Array.from(list)) {
        await uploadRequirementEvidence(ctx, r, raw, desc, replace, linkIds, itemId);
        saved++;
        setReplace(null);
      }
      setDesc(""); setLinks([]); setItem(""); toast.success(linkIds.length ? `رُفع الشاهد وظهر في ${linkIds.length} متطلب آخر` : "رُفع الشاهد");
      return true;
    } catch (e: any) { toast.error(e.message); return false; } finally { if (saved) await after(); setBusy(false); }
  };
  const view = (e: Ev, download = false) => openPreparedUrl(async () => {
    const { data, error } = await supabase.storage.from("external-eval").createSignedUrl(e.path, 600, download ? { download: e.file_name } : undefined);
    if (error || !data) { toast.error("تعذّر فتح الملف"); return null; }
    return data.signedUrl;
  });
  const setStatus = async (s: string) => {
    setBusy(true);
    const { error } = await supabase.rpc("eval_set_status", { _id: r.id, _status: s, _note: note });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    setNote(""); toast.success("تم تحديث الحالة"); await after();
  };
  const withdraw = async (e: Ev) => { const shared = evalSharedRequirements(ctx.evs, e).length; if (!confirm(shared ? `سحب هذا الشاهد من هذا المتطلب فقط؟ يبقى ظاهرًا في ${shared} متطلب آخر مرتبط به.` : "سحب هذا الشاهد؟ يبقى محفوظًا في السجل.")) return; const { error } = await supabase.from("eval_evidence").update({ superseded: true }).eq("id", e.id); if (error) toast.error(error.message); else await after(); };
  const progress = evalItemProgress(itemsOf(r), ctx.evs, r.id);
  const setEvidenceItem = async (e: Ev, value: string) => { setBusy(true); const { error } = await supabase.from("eval_evidence").update({ item_id: value || null }).eq("id", e.id); setBusy(false); if (error) toast.error("تعذّر تحديد عنصر الشاهد"); else await after(); };
  const path = nodePath(ctx.nodes, r.node_id).map((n) => `${LEVEL[n.level]}: ${n.title}`).join(" › ");

  return (
    <Modal title={r.title} onClose={ctx.onClose} wide>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs"><Badge s={displayState(r, ctx.evs)} /><span className="rounded bg-muted px-2 py-0.5">{r.kind === "official" ? "رسمي موثق" : "تنظيمي داخلي"}</span><span>الأولوية: {PRIORITY[r.priority]}</span>{r.due_date && <span>الاستحقاق: {r.due_date}</span>}
        {ctx.isAdmin && <button onClick={() => { ctx.editReq(r); ctx.onClose(); }} className={`${btn} ms-auto`}><Pencil className="h-4 w-4" />تعديل</button>}
      </div>
      {path && <p className="mb-2 text-xs text-muted-foreground">{path}</p>}
      <StatusPath s={r.status} />
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        {r.description && <div><b>الوصف</b><p className="whitespace-pre-wrap text-muted-foreground">{r.description}</p></div>}
        {r.instructions && <div><b>تعليمات التنفيذ</b><p className="whitespace-pre-wrap text-muted-foreground">{r.instructions}</p></div>}
        {progress.total > 0 ? <div className="sm:col-span-2"><div className="flex flex-wrap items-center gap-2"><b>الشواهد المقبولة</b><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${progress.done === progress.total ? "bg-success/15 text-success" : "bg-primary/10 text-primary"}`}>{arNum(progress.done)} من {arNum(progress.total)}</span></div>
          <ul aria-label="عناصر الشواهد المقبولة" className="mt-2 space-y-1.5">{progress.rows.map((i) => <li key={i.id} data-done={i.count > 0} className="flex items-start gap-2 rounded-lg border border-border px-3 py-2"><span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border ${i.count ? "border-success bg-success text-background" : "border-border text-transparent"}`}><Check className="size-3.5" /></span><span className={`min-w-0 flex-1 break-words ${i.count ? "" : "text-muted-foreground"}`}>{i.title}</span><span className="shrink-0 text-xs text-muted-foreground">{i.count ? `${arNum(i.count)} شاهد` : "لم يُرفع"}</span></li>)}</ul></div>
          : r.accepted_evidence && <div><b>الشواهد المقبولة</b><p className="whitespace-pre-wrap text-muted-foreground">{r.accepted_evidence}</p></div>}
        {r.kind === "official" && <div><b>المرجع الرسمي</b><p className="text-muted-foreground">{r.source_name}{r.source_date ? ` — إصدار ${r.source_date}` : ""}{r.verified_at ? ` — آخر تحقق ${r.verified_at}` : ""}</p>{r.source_url && <a className="text-primary underline" href={r.source_url} target="_blank" rel="noreferrer">فتح المرجع</a>}</div>}
        <div><b>المسؤولون</b><p className="text-muted-foreground">{ctx.asg.filter((a) => a.req_id === r.id).map((a) => a.name + (a.is_primary ? " (أساسي)" : " (مساعد)")).join("، ") || "—"}</p></div>
      </div>
      {r.review_notes && <div className={`mt-3 rounded-lg p-3 text-sm ${r.status === "needs_completion" ? "bg-destructive/10" : "bg-muted"}`}><b>ملاحظات المراجعة: </b>{r.review_notes}</div>}
      <EvalRequirementModel requirement={r} isAdmin={ctx.isAdmin} onSaved={after} />

      <h4 className="mb-2 mt-5 flex items-center gap-2 font-bold">الشواهد <label className="ms-auto flex items-center gap-1 text-xs font-normal"><input type="checkbox" checked={showOld} onChange={(e) => setShowOld(e.target.checked)} />عرض النسخ السابقة</label></h4>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {files.length === 0 && <p className="text-sm text-muted-foreground">لا توجد شواهد مرفوعة.</p>}
        {files.map((e) => (
          <div key={e.id} className={`flex min-w-0 flex-col gap-2 rounded-lg border border-border p-2 text-sm ${e.superseded ? "opacity-50" : ""}`}>
            <EvidenceThumbnail bucket="external-eval" path={e.path} mime={e.mime} name={e.file_name} onOpen={() => void view(e)} />
            <div className="min-w-0 flex-1"><b className="line-clamp-2 break-all" title={e.file_name}>{e.file_name}</b>{e.superseded && <span className="text-xs">(نسخة سابقة/مسحوبة)</span>}<div className="mt-1 line-clamp-3 break-words text-xs text-muted-foreground">{e.uploader_name} · {new Date(e.created_at).toLocaleString("ar-SA")} · {(e.size / 1024 / 1024).toFixed(2)} م.ب{e.description ? ` · ${e.description}` : ""}</div>{(() => { const ids = evalSharedRequirements(ctx.evs, e); return ids.length ? <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary" title={ids.map((id) => ctx.allReqs.find((x) => x.id === id)?.title ?? "").filter(Boolean).join("، ")}><Link2 className="size-3" />مرتبط بـ {ids.length} متطلب آخر</div> : null; })()}
              {progress.total > 0 && !e.superseded && (canUpload && (e.user_id === ctx.userId || ctx.isAdmin)
                ? <select aria-label={`عنصر الشاهد ${e.file_name}`} className={`${inp} mt-1.5 px-2 py-1 text-xs`} disabled={busy} value={progress.rows.some((i) => i.id === e.item_id) ? e.item_id ?? "" : ""} onChange={(ev) => void setEvidenceItem(e, ev.target.value)}><option value="">بدون عنصر محدد</option>{progress.rows.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}</select>
                : (() => { const t = progress.rows.find((i) => i.id === e.item_id)?.title; return t ? <div className="mt-1 break-words text-[11px] font-bold text-success">✓ {t}</div> : null; })())}</div>
            <div className="flex flex-wrap items-center gap-1 border-t border-border pt-2">
              <Button size="icon" variant="ghost" onClick={() => void view(e)} title="معاينة" aria-label="معاينة"><Eye className="size-4" /></Button>
              <Button size="sm" variant="ghost" onClick={() => void view(e, true)}>تنزيل</Button>
              {!e.superseded && canUpload && (e.user_id === ctx.userId || ctx.isAdmin) && <><Button size="icon" variant="ghost" disabled={busy} onClick={() => setReplace(e.id)} title="استبدال" aria-label="استبدال"><RefreshCw className="size-4" /></Button><Button size="icon" variant="ghost" disabled={busy} onClick={() => void withdraw(e)} title="سحب الشاهد" aria-label="سحب الشاهد" className="text-destructive"><Trash2 className="size-4" /></Button></>}
            </div>
          </div>
        ))}
      </div>
      {canUpload && (
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void upload(e.dataTransfer.files); }} className="mt-3 rounded-2xl border-2 border-dashed border-gold/60 bg-gold/5 p-4 text-center">
          {replace && <div className="mb-2 flex items-center justify-center gap-2 text-xs">استبدال: <b>{ctx.evs.find((e) => e.id === replace)?.file_name}</b><button onClick={() => setReplace(null)} className="text-destructive">إلغاء</button></div>}
          {!replace && <div className="mb-3"><EvidenceItemPicker ctx={ctx} r={r} value={item} onChange={setItem} disabled={busy} /></div>}
          <label onClick={(e) => { if (!replace && needItem(r, item)) e.preventDefault(); }} className="flex cursor-pointer flex-col items-center gap-2">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gold text-foreground shadow-md"><Upload className="h-6 w-6" /></span>
            <b className="text-sm">{busy ? "جارٍ الرفع…" : replace ? "اختر الملف البديل" : "اضغط لاختيار الشواهد أو اسحبها هنا"}</b>
            <span className="text-xs text-muted-foreground">PDF، Word، Excel، صور — حتى ٢٠٠ ميجابايت، والصور تُضغط تلقائيًا</span>
            <input type="file" hidden multiple={!replace} disabled={busy} accept=".pdf,.doc,.docx,.xls,.xlsx,image/*" onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
          </label>
          <div className="mt-3"><EvalPhotoCapture disabled={busy} beforeCapture={() => !!replace || !needItem(r, item)} onUpload={(file) => upload([file])} /></div>
          <input className={`${inp} mt-3 rounded-xl`} placeholder="وصف مختصر للشاهد (اختياري)" value={desc} onChange={(e) => setDesc(e.target.value)} />
          {!replace && <div className="mt-3"><EvidenceLinkPicker ctx={ctx} r={r} value={links} onChange={setLinks} disabled={busy} /></div>}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {(mine || ctx.reviewer) && r.status === "not_started" && <button disabled={busy} onClick={() => setStatus("in_progress")} className={btn}>بدء التنفيذ</button>}
        {(mine || ctx.reviewer) && ["not_started", "in_progress", "needs_completion"].includes(r.status) && <button disabled={busy} onClick={() => setStatus("submitted")} className={btnP}>إرسال للمراجعة</button>}
        {ctx.reviewer && (
          <div className="flex w-full flex-wrap gap-2 rounded-xl bg-muted/50 p-3">
            <input className={`${inp} flex-1`} placeholder="ملاحظة المراجعة (إلزامية عند الإعادة)" value={note} onChange={(e) => setNote(e.target.value)} />
            {ctx.canApprove && <Button disabled={busy || r.status === "completed"} onClick={() => setStatus("completed")}><Check className="h-4 w-4" />اعتماد</Button>}
            <button disabled={busy} onClick={() => setStatus("needs_completion")} className={btn}>إعادة للاستكمال</button>
          </div>
        )}
      </div>

      <h4 className="mb-2 mt-5 flex items-center gap-2 font-bold"><History className="h-4 w-4" />السجل الزمني</h4>
      <ol className="max-h-60 space-y-1 overflow-auto border-s-2 border-gold ps-3 text-xs">
        {events.map((e) => <li key={e.id}><b>{e.action}</b>{e.note ? ` — ${e.action === "تغيير الحالة" ? evalStatusNote(e.note) : e.note}` : ""}<span className="text-muted-foreground"> · {e.actor_email} · {new Date(e.created_at).toLocaleString("ar-SA")}</span></li>)}
      </ol>
    </Modal>
  );
}

function ReqEditor(ctx: Ctx & { init: Partial<Req>; onClose: () => void }) {
  const [r, setR] = useState<Partial<Req>>({ kind: "internal", priority: "medium", ...ctx.init });
  const cur = ctx.init.id ? ctx.asg.filter((a) => a.req_id === ctx.init.id) : [];
  const [primary, setPrimary] = useState(cur.find((a) => a.is_primary)?.user_id ?? "");
  const [helpers, setHelpers] = useState<string[]>(cur.filter((a) => !a.is_primary).map((a) => a.user_id));
  const [q, setQ] = useState(""); const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<EvalEvidenceItem[]>(() => readEvidenceItems(ctx.init.evidence_items));
  const s = (k: keyof Req) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setR({ ...r, [k]: e.target.value || (["due_date", "source_date", "verified_at", "node_id", "role_id"].includes(k) ? null : "") });
  const pname = (id: string) => ctx.people.find((p) => p.user_id === id)?.name || cur.find((a) => a.user_id === id)?.name || "";
  const people = ctx.people.length ? ctx.people : cur.map((a) => ({ user_id: a.user_id, name: a.name, title: "" }));
  const nodeOpts = ctx.nodes.filter((n) => !n.archived).map((n) => ({ id: n.id, label: nodePath(ctx.nodes, n.id).map((x) => x.title).join(" › ") })).sort((a, b) => a.label.localeCompare(b.label, "ar"));
  const fromRole = () => { const ids = ctx.members.filter((m) => m.role_id === r.role_id).map((m) => m.user_id); if (!ids.length) { toast.info("لا يوجد موظفون مرتبطون بهذا الدور"); return; } if (!primary) setPrimary(ids[0]!); setHelpers((h) => [...new Set([...h, ...ids.filter((i) => i !== (primary || ids[0]))])]); };

  const save = async () => {
    if (!r.title?.trim()) { toast.error("اكتب عنوان المتطلب"); return; }
    if (r.kind === "official" && (!r.source_name?.trim() || !/^https?:\/\//.test(r.source_url ?? ""))) { toast.error("المتطلب الرسمي يحتاج اسم المصدر ورابطه"); return; }
    const cleanItems = items.map((i) => ({ id: i.id, title: i.title.trim() })).filter((i) => i.title);
    setBusy(true);
    const row = { node_id: r.node_id ?? null, role_id: r.role_id ?? null, title: r.title.trim(), description: r.description ?? "", instructions: r.instructions ?? "", accepted_evidence: r.accepted_evidence || cleanItems.map((i) => i.title).join("\n"), evidence_items: cleanItems, kind: r.kind!, source_name: r.source_name ?? "", source_url: r.source_url ?? "", source_date: r.source_date ?? null, verified_at: r.verified_at ?? null, due_date: r.due_date ?? null, priority: r.priority! };
    const res = r.id ? await supabase.from("eval_requirements").update(row).eq("id", r.id).select("id").single() : await supabase.from("eval_requirements").insert({ ...row, created_by: ctx.userId }).select("id").single();
    if (res.error || !res.data) { setBusy(false); toast.error(res.error?.message ?? "تعذّر الحفظ"); return; }
    const id = res.data.id;
    const want = new Map<string, boolean>(); helpers.forEach((h) => want.set(h, false)); if (primary) want.set(primary, true);
    const drop = cur.filter((a) => !want.has(a.user_id) || want.get(a.user_id) !== a.is_primary).map((a) => a.id);
    if (drop.length) await supabase.from("eval_assignees").delete().in("id", drop);
    const add = [...want.entries()].filter(([u, p]) => !cur.some((a) => a.user_id === u && a.is_primary === p)).map(([u, p]) => ({ req_id: id, user_id: u, name: pname(u), is_primary: p }));
    if (add.length) { const { error } = await supabase.from("eval_assignees").insert(add); if (error) toast.error(error.message); }
    if (!want.size && r.role_id) await syncRoleAssignees(ctx as Ctx, [r.role_id]);
    setBusy(false); toast.success("حُفظ المتطلب"); await ctx.reload(); ctx.onClose();
  };
  const archive = async () => { if (!r.id || !confirm("أرشفة هذا المتطلب؟ تبقى شواهده وسجلاته محفوظة.")) return; await supabase.from("eval_requirements").update({ archived: true }).eq("id", r.id); await ctx.reload(); ctx.onClose(); };

  return (
    <Modal title={r.id ? "تعديل متطلب" : "متطلب جديد"} onClose={ctx.onClose} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2 text-sm">عنوان المتطلب<input className={inp} value={r.title ?? ""} onChange={s("title")} /></label>
        <label className="text-sm">الموقع في المكتبة<select className={inp} value={r.node_id ?? ""} onChange={s("node_id")}><option value="">— بدون —</option>{nodeOpts.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}</select></label>
        <label className="text-sm">الدور الوظيفي المسؤول<select className={inp} value={r.role_id ?? ""} onChange={s("role_id")}><option value="">— بدون —</option>{ctx.roles.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label className="text-sm">الوصف<textarea rows={3} className={inp} value={r.description ?? ""} onChange={s("description")} /></label>
        <label className="text-sm">تعليمات التنفيذ<textarea rows={3} className={inp} value={r.instructions ?? ""} onChange={s("instructions")} /></label>
        <fieldset className="sm:col-span-2 text-sm"><legend className="mb-1">الشواهد المقبولة <span className="text-xs text-muted-foreground">— عنصر لكل شاهد مطلوب</span></legend>
          <div className="space-y-2">{items.map((it, n) => <div key={it.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><input aria-label={`عنصر الشاهد ${n + 1}`} className={inp} value={it.title} placeholder="مثال: سجل الاجتماعات" onChange={(e) => setItems(items.map((x) => x.id === it.id ? { ...x, title: e.target.value } : x))} /><Button type="button" size="icon" variant="ghost" className="shrink-0 text-destructive" aria-label={`حذف عنصر الشاهد ${n + 1}`} onClick={() => { if (!ctx.evs.some((e) => e.item_id === it.id && !e.superseded) || confirm("لهذا العنصر شواهد مرفوعة؛ حذفه يبقي الشواهد في المتطلب دون عنصر. متابعة؟")) setItems(items.filter((x) => x.id !== it.id)); }}><Trash2 className="size-4" /></Button></div>)}</div>
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setItems([...items, { id: crypto.randomUUID(), title: "" }])}><Plus className="size-4" />إضافة عنصر</Button>
          {r.accepted_evidence && r.accepted_evidence !== items.map((i) => i.title).join("\n") && <p className="mt-2 whitespace-pre-wrap rounded-lg bg-muted p-2 text-xs text-muted-foreground"><b>النص الأصلي المحفوظ: </b>{r.accepted_evidence}</p>}
        </fieldset>
        <label className="text-sm">تاريخ الاستحقاق<input type="date" className={inp} value={r.due_date ?? ""} onChange={s("due_date")} /></label>
        <label className="text-sm">الأولوية<select className={inp} value={r.priority} onChange={s("priority")}>{Object.entries(PRIORITY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-sm">نوع المتطلب<select className={inp} value={r.kind} onChange={s("kind")}><option value="internal">تنظيمي داخلي (مقترح من المدرسة)</option><option value="official">رسمي موثق بمرجع</option></select></label>
        {r.kind === "official" && <>
          <label className="text-sm">اسم المصدر الرسمي<input className={inp} value={r.source_name ?? ""} onChange={s("source_name")} placeholder="مثال: دليل التقويم المدرسي — هيئة تقويم التعليم والتدريب" /></label>
          <label className="text-sm">رابط المرجع<input dir="ltr" className={inp} value={r.source_url ?? ""} onChange={s("source_url")} placeholder="https://" /></label>
          <label className="text-sm">تاريخ الإصدار<input type="date" className={inp} value={r.source_date ?? ""} onChange={s("source_date")} /></label>
          <label className="text-sm">آخر تاريخ تحقق<input type="date" className={inp} value={r.verified_at ?? ""} onChange={s("verified_at")} /></label>
        </>}
      </div>
      {ctx.init.id ? (() => { const saved = ctx.allReqs.find((x) => x.id === ctx.init.id); return saved ? <EvalRequirementModel requirement={saved} isAdmin={ctx.isAdmin} onSaved={ctx.reload} /> : null; })() : <p className="mt-4 text-xs text-muted-foreground">احفظ المتطلب أولًا، ثم افتحه لإرفاق نموذج أو مثال شاهد.</p>}
      <div className="mt-4 rounded-xl border border-border p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2"><b className="text-sm">الإسناد</b>{r.role_id && <button onClick={fromRole} className={`${btn} text-xs`}>إسناد لموظفي الدور</button>}</div>
        <label className="text-sm">المسؤول الأساسي<select className={inp} value={primary} onChange={(e) => { setPrimary(e.target.value); setHelpers((h) => h.filter((x) => x !== e.target.value)); }}><option value="">— اختر —</option>{people.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}{p.title ? ` — ${p.title}` : ""}</option>)}</select></label>
        <div className="mt-2 text-sm">المسؤولون المساعدون</div>
        <input className={`${inp} mt-1`} placeholder="بحث بالاسم" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-2 grid max-h-44 grid-cols-1 gap-1 overflow-auto sm:grid-cols-2">
          {people.filter((p) => p.user_id !== primary && p.name.includes(q)).map((p) => <label key={p.user_id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={helpers.includes(p.user_id)} onChange={(e) => setHelpers((h) => (e.target.checked ? [...h, p.user_id] : h.filter((x) => x !== p.user_id)))} />{p.name}<span className="text-xs text-muted-foreground">{p.title}</span></label>)}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2"><button disabled={busy} onClick={save} className={btnP}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button><button onClick={ctx.onClose} className={btn}>إلغاء</button>{r.id && <button onClick={archive} className={`${btn} ms-auto text-destructive`}><Archive className="h-4 w-4" />أرشفة</button>}</div>
    </Modal>
  );
}

function Library(ctx: Ctx) {
  const [showArch, setShowArch] = useState(false); const [imp, setImp] = useState(false);
  const roots = ctx.nodes.filter((n) => !n.parent_id && (showArch || !n.archived));
  const addNode = async (parent: Node | null) => {
    const level = parent ? CHILD[parent.level]! : "domain";
    const title = prompt(`اسم ${LEVEL[level]} الجديد`)?.trim(); if (!title) return;
    const { error } = await supabase.from("eval_nodes").insert({ parent_id: parent?.id ?? null, level, title, sort: ctx.nodes.filter((n) => n.parent_id === (parent?.id ?? null)).length });
    if (error) toast.error(error.message); else await ctx.reload();
  };
  const rename = async (n: Node) => { const t = prompt("الاسم", n.title)?.trim(); if (!t) return; await supabase.from("eval_nodes").update({ title: t }).eq("id", n.id); await ctx.reload(); };
  const archive = async (n: Node) => { if (!confirm(n.archived ? "استعادة؟" : "أرشفة هذا البند؟ لا تُحذف متطلباته ولا شواهده.")) return; await supabase.from("eval_nodes").update({ archived: !n.archived }).eq("id", n.id); await ctx.reload(); };
  const delNode = async (n: Node) => {
    const ids = new Set([n.id]); let grow = true;
    while (grow) { grow = false; for (const k of ctx.nodes) if (k.parent_id && ids.has(k.parent_id) && !ids.has(k.id)) { ids.add(k.id); grow = true; } }
    const rq = ctx.allReqs.filter((r) => r.node_id && ids.has(r.node_id));
    if (!confirm(`حذف «${n.title}» نهائيًا مع ما تحته (${rq.length} متطلب وشواهدها)؟ لا يمكن التراجع.`)) return;
    if (rq.length) { const { error } = await supabase.from("eval_requirements").delete().in("id", rq.map((r) => r.id)); if (error) { toast.error(error.message); return; } }
    const { error } = await supabase.from("eval_nodes").delete().eq("id", n.id); if (error) toast.error(error.message); else { toast.success("تم الحذف"); await ctx.reload(); }
  };
  const delReq = async (r: Req) => { if (!confirm(`حذف «${r.title}» نهائيًا مع شواهده؟`)) return; const { error } = await supabase.from("eval_requirements").delete().eq("id", r.id); if (error) toast.error(error.message); else { toast.success("تم الحذف"); await ctx.reload(); } };
  const delNoRole = async (ids: string[]) => { if (!ids.length || !confirm(`حذف ${ids.length} متطلب بلا دور محدد نهائيًا مع شواهدها؟`)) return; const { error } = await supabase.from("eval_requirements").delete().in("id", ids); if (error) toast.error(error.message); else { toast.success("تم الحذف"); await ctx.reload(); } };
  const addRole = async () => { const name = prompt("اسم الدور الجديد")?.trim(); if (!name) return; const { error } = await supabase.from("eval_roles").insert({ name, sort: ctx.roles.length + 1 }); if (error) toast.error(error.message); else { toast.success("أُضيف الدور"); await ctx.reload(); } };
  const [view, setView] = useState<"roles" | "tree">("roles");
  const indOf = (r: Req) => { const p: Node[] = []; let c = ctx.nodes.find((n) => n.id === r.node_id); while (c) { p.unshift(c); c = ctx.nodes.find((n) => n.id === c!.parent_id); } return { ind: p.find((x) => x.level === "indicator")?.title ?? p[p.length - 1]?.title ?? "—", path: p.filter((x) => x.level !== "indicator").map((x) => x.title).join(" › ") }; };
  const ByRole = () => {
    const groups = [...ctx.roles.map((ro) => ({ id: ro.id, name: ro.name })), { id: "", name: "متطلبات بلا دور محدد" }];
    return <div className="space-y-4">{ctx.isAdmin && <button onClick={addRole} className={btn}><Plus className="h-4 w-4" />إضافة دور</button>}{groups.map((g) => {
      const rq = ctx.allReqs.filter((r) => (r.role_id ?? "") === g.id && (showArch || !r.archived)).map((r) => ({ r, ...indOf(r) })).sort((a, b) => a.ind.localeCompare(b.ind, "ar", { numeric: true }));
      if (!rq.length && !g.id) return null;
      const holder = roleHolder(g.name, ctx.schoolInfo) || ctx.members.filter((m) => m.role_id === g.id).map((m) => m.name).join("، ");
      return <details key={g.id || "none"} open className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <summary className="flex cursor-pointer flex-wrap items-center gap-2"><ChevronDown className="h-4 w-4" /><b className="text-primary">{g.name}</b>{holder && <span className="text-sm text-muted-foreground">/ {holder}</span>}<span className="text-xs text-muted-foreground">({rq.length})</span>
          {ctx.isAdmin && g.id && <button onClick={(e) => { e.preventDefault(); ctx.editReq({ role_id: g.id }); }} className="ms-auto rounded border border-border px-2 text-xs">+ وثيقة</button>}
          {ctx.isAdmin && !g.id && <button onClick={(e) => { e.preventDefault(); void delNoRole(rq.map((x) => x.r.id)); }} className="ms-auto inline-flex items-center gap-1 rounded border border-destructive/40 px-2 text-xs text-destructive"><Trash2 className="h-3 w-3" />حذف الكل</button>}</summary>
        {rq.length === 0 ? <p className="mt-2 text-xs text-muted-foreground">لا توجد وثائق مطلوبة بعد.</p> :
        <><div className="mt-3 space-y-2 sm:hidden">{rq.map(({ r, ind, path }) => <div key={r.id} className={`rounded-xl border border-border bg-background p-3 ${r.archived ? "opacity-50" : ""}`}>
          <div className="flex items-start justify-between gap-2"><button onClick={() => ctx.openReq(r.id)} className="min-w-0 text-start text-sm font-bold leading-6">{r.title}</button><span className="shrink-0"><Badge s={displayState(r, ctx.evs)} /></span></div>
          {path && <div className="mt-0.5 text-[11px] text-muted-foreground">{path}</div>}
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">{ind !== "—" && <span className="rounded-full bg-primary/10 px-2 py-0.5 font-bold text-primary">المؤشر {ind}</span>}{acceptedText(r) && <span className="whitespace-pre-line rounded-lg bg-muted px-2 py-0.5 text-muted-foreground">{acceptedText(r)}</span>}</div>
          {ctx.isAdmin && <div className="mt-2 flex justify-end gap-1"><button onClick={() => ctx.editReq(r)} aria-label="تعديل" className="rounded-lg border border-border p-1.5"><Pencil className="h-3.5 w-3.5" /></button><button onClick={() => delReq(r)} aria-label="حذف" className="rounded-lg border border-destructive/40 p-1.5 text-destructive"><Trash2 className="h-3.5 w-3.5" /></button></div>}
        </div>)}</div>
        <div className="mt-2 hidden overflow-x-auto sm:block"><table className="w-full border-collapse text-sm">
          <thead><tr className="bg-primary/10 text-primary"><th className="border border-border p-2 text-start">الوثيقة المطلوبة</th><th className="border border-border p-2 text-start">رقم المؤشر</th><th className="border border-border p-2 text-start">الشواهد المطلوبة</th><th className="border border-border p-2">الحالة</th>{ctx.isAdmin && <th className="border border-border p-2" />}</tr></thead>
          <tbody>{rq.map(({ r, ind, path }) => <tr key={r.id} className={r.archived ? "opacity-50" : ""}>
            <td className="border border-border p-2"><button onClick={() => ctx.openReq(r.id)} className="text-start font-medium hover:text-primary">{r.title}</button>{path && <div className="text-[11px] text-muted-foreground">{path}</div>}</td>
            <td className="border border-border p-2 whitespace-nowrap font-bold">{ind}</td>
            <td className="border border-border p-2 whitespace-pre-line text-xs">{acceptedText(r) || "—"}</td>
            <td className="border border-border p-2 text-center"><Badge s={displayState(r, ctx.evs)} /></td>
            {ctx.isAdmin && <td className="border border-border p-2"><span className="flex gap-1"><button onClick={() => ctx.editReq(r)} aria-label="تعديل" className="rounded border border-border p-1"><Pencil className="h-3 w-3" /></button><button onClick={() => delReq(r)} aria-label="حذف" className="rounded border border-destructive/40 p-1 text-destructive"><Trash2 className="h-3 w-3" /></button></span></td>}
          </tr>)}</tbody></table></div></>}
      </details>;
    })}</div>;
  };
  const Tree = ({ n, depth }: { n: Node; depth: number }) => {
    const kids = ctx.nodes.filter((k) => k.parent_id === n.id && (showArch || !k.archived));
    const rq = ctx.allReqs.filter((r) => r.node_id === n.id && (showArch || !r.archived));
    return (
      <details open={depth < 1} className={`rounded-lg border border-border ${depth ? "mt-2" : "bg-card"} ${n.archived ? "opacity-50" : ""} p-2`}>
        <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm"><ChevronDown className="h-4 w-4" /><span className="rounded bg-primary/10 px-1.5 text-xs text-primary">{LEVEL[n.level]}</span><b>{n.title}</b><span className="text-xs text-muted-foreground">({rq.length})</span>
          {ctx.isAdmin && <span className="ms-auto flex gap-1">
            <button onClick={(e) => { e.preventDefault(); void addNode(n); }} className="rounded border border-border px-2 text-xs">+ {LEVEL[CHILD[n.level]!]}</button>
            <button onClick={(e) => { e.preventDefault(); ctx.editReq({ node_id: n.id }); }} className="rounded border border-border px-2 text-xs">+ متطلب</button>
            <button onClick={(e) => { e.preventDefault(); void rename(n); }} aria-label="تعديل" className="rounded border border-border px-1.5"><Pencil className="h-3 w-3" /></button>
            <button onClick={(e) => { e.preventDefault(); void archive(n); }} aria-label="أرشفة" className="rounded border border-border px-1.5"><Archive className="h-3 w-3" /></button>
            <button onClick={(e) => { e.preventDefault(); void delNode(n); }} aria-label="حذف" className="rounded border border-destructive/40 px-1.5 text-destructive"><Trash2 className="h-3 w-3" /></button>
          </span>}
        </summary>
        <div className="ps-3">
          {rq.map((r) => <div key={r.id} className={`mt-1 flex items-center gap-1 ${r.archived ? "opacity-50" : ""}`}><button onClick={() => ctx.openReq(r.id)} className="flex flex-1 items-center justify-between gap-2 rounded-md bg-muted/40 px-2 py-1.5 text-start text-sm"><span>{r.title} <span className="text-xs text-muted-foreground">· {r.kind === "official" ? "رسمي" : "داخلي"}</span></span><Badge s={displayState(r, ctx.evs)} /></button>{ctx.isAdmin && <button onClick={() => delReq(r)} aria-label="حذف" className="rounded border border-destructive/40 p-1.5 text-destructive"><Trash2 className="h-3 w-3" /></button>}</div>)}
          {kids.map((k) => <Tree key={k.id} n={k} depth={depth + 1} />)}
        </div>
      </details>
    );
  };
  const orphan = ctx.reqs.filter((r) => !r.node_id);
  return (
    <div>
      <div className="mb-3 rounded-xl border border-gold/40 bg-gold/5 p-3 text-xs leading-6">المكتبة تُبنى يدويًا أو من ملف PDF لدليل رسمي. لا يتصل النظام بمصادر الهيئة تلقائيًا، ولا يُعتمد متطلب «رسمي» إلا باسم مصدر ورابط.</div>
      {ctx.isAdmin && <div className="mb-4 flex flex-wrap gap-2"><button onClick={() => addNode(null)} className={btnP}><Plus className="h-4 w-4" />مجال جديد</button><button onClick={() => ctx.editReq({})} className={btn}><Plus className="h-4 w-4" />متطلب</button><button onClick={() => setImp(true)} className={btn}><FileUp className="h-4 w-4" />استيراد من PDF</button><label className="ms-auto flex items-center gap-1 text-xs"><input type="checkbox" checked={showArch} onChange={(e) => setShowArch(e.target.checked)} />عرض المؤرشف</label></div>}
      <div className="mb-3 flex gap-2">{([["roles", "حسب الأدوار"], ["tree", "حسب المجالات والمعايير"]] as const).map(([k, l]) => <button key={k} onClick={() => setView(k)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${view === k ? "bg-primary text-primary-foreground" : "border border-border"}`}>{l}</button>)}</div>
      {view === "roles" ? <ByRole /> : <div className="space-y-3">{roots.map((n) => <Tree key={n.id} n={n} depth={0} />)}</div>}
      {view === "tree" && roots.length === 0 && <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">المكتبة فارغة. ابدأ بإضافة مجال أو استيراد دليل PDF.</p>}
      {view === "tree" && orphan.length > 0 && <><h3 className="mb-2 mt-5 font-bold">متطلبات غير مصنفة</h3><ReqList {...ctx} list={orphan} empty="" /></>}
      {imp && <ImportPdf {...ctx} onClose={() => setImp(false)} />}
    </div>
  );
}

type ImpRow = { domain: string; standard: string; indicator: string; role: string; role_id: string; title: string; evidence: string; on: boolean; exists: boolean };
function ImportPdf(ctx: Ctx & { onClose: () => void }) {
  const extract = useServerFn(extractEvalRequirements);
  const [rows, setRows] = useState<ImpRow[]>([]); const [busy, setBusy] = useState(""); const [src, setSrc] = useState({ kind: "internal", name: "", url: "", date: "" });
  const norm = (t: string) => t.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
  const matchRole = (t: string) => { const n = norm(t); if (!n) return ""; return ctx.roles.find((r) => norm(r.name) === n)?.id ?? ctx.roles.find((r) => n.includes(norm(r.name)) || norm(r.name).includes(n))?.id ?? ""; };
  const read = async (f: File | undefined) => {
    if (!f) return; if (f.type !== "application/pdf") { toast.error("ارفع ملف PDF"); return; }
    try {
      setBusy("جارٍ تجهيز الصفحات…"); const pages = await reportPdfPages(f, 1.4); const out: ImpRow[] = [];
      for (let i = 0; i < pages.length; i += 4) {
        setBusy(`قراءة الصفحات ${i + 1}–${Math.min(i + 4, pages.length)} من ${pages.length}…`);
        const r = await extract({ data: { images: pages.slice(i, i + 4) } });
        if (r.error) toast.error(r.error);
        if (r.source && !src.name) setSrc((s) => ({ ...s, name: r.source }));
        for (const x of r.items as any[]) { const exists = ctx.allReqs.some((q) => q.title.trim() === x.title.trim()); out.push({ ...x, role_id: matchRole(x.role ?? ""), on: !exists, exists }); }
      }
      setRows(out); if (!out.length) toast.info("لم يُعثر على بنود");
    } catch (e: any) { toast.error(e.message ?? "تعذّر قراءة الملف"); } finally { setBusy(""); }
  };
  const approve = async () => {
    const pick = rows.filter((r) => r.on && r.title.trim()); if (!pick.length) return;
    if (src.kind === "official" && (!src.name.trim() || !/^https?:\/\//.test(src.url))) { toast.error("أدخل اسم المصدر ورابطه لاعتماد البنود رسمية"); return; }
    setBusy("جارٍ الاعتماد…");
    const nodes = [...ctx.nodes];
    const ensure = async (parent: string | null, level: string, title: string) => {
      if (!title.trim()) return parent;
      const f = nodes.find((n) => n.parent_id === parent && n.title.trim() === title.trim()); if (f) return f.id;
      const { data } = await supabase.from("eval_nodes").insert({ parent_id: parent, level, title: title.trim(), sort: nodes.length }).select("*").single();
      if (data) nodes.push(data as Node); return data?.id ?? parent;
    };
    let n = 0;
    for (const r of pick) {
      const d = await ensure(null, "domain", r.domain); const s = await ensure(d, d ? "standard" : "domain", r.standard); const i = await ensure(s, s ? "indicator" : "domain", r.indicator);
      const { error } = await supabase.from("eval_requirements").insert({ node_id: i, title: r.title.trim(), role_id: r.role_id || null, accepted_evidence: r.evidence, evidence_items: splitEvidenceText(r.evidence).map((title) => ({ id: crypto.randomUUID(), title })), kind: src.kind, source_name: src.name, source_url: src.url, source_date: src.date || null, verified_at: src.kind === "official" ? today() : null, created_by: ctx.userId });
      if (!error) n++;
    }
    await syncRoleAssignees(ctx);
    setBusy(""); toast.success(`اعتُمد ${n} متطلبًا جديدًا`); await ctx.reload(); ctx.onClose();
  };
  const set = (i: number, k: keyof ImpRow, v: string | boolean) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <Modal title="استيراد متطلبات من PDF" onClose={ctx.onClose} wide>
      <p className="mb-3 text-xs text-muted-foreground">يُقرأ الملف (بما فيه الممسوح ضوئيًا) وتُعرض البنود للمراجعة. لا يُستبدل أي متطلب معتمد؛ البنود الموجودة مسبقًا تُعلَّم ولا تُضاف إلا باختيارك.</p>
      <label className={`${btnP} cursor-pointer`}><FileUp className="h-4 w-4" />{busy || "اختر ملف PDF"}<input hidden type="file" accept="application/pdf" disabled={!!busy} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} /></label>
      {rows.length > 0 && <>
        <div className="mt-3 grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-4">
          <select className={inp} value={src.kind} onChange={(e) => setSrc({ ...src, kind: e.target.value })}><option value="internal">اعتمادها داخلية</option><option value="official">اعتمادها رسمية موثقة</option></select>
          <input className={inp} placeholder="اسم المصدر" value={src.name} onChange={(e) => setSrc({ ...src, name: e.target.value })} />
          <input dir="ltr" className={inp} placeholder="https:// رابط المرجع" value={src.url} onChange={(e) => setSrc({ ...src, url: e.target.value })} />
          <input type="date" className={inp} title="تاريخ الإصدار" value={src.date} onChange={(e) => setSrc({ ...src, date: e.target.value })} />
        </div>
        <div className="mt-3 max-h-[50vh] space-y-2 overflow-auto">
          {rows.map((r, i) => (
            <div key={i} className={`grid gap-1 rounded-lg border p-2 text-xs sm:grid-cols-[auto_1fr_1fr_1fr] ${r.exists ? "border-gold bg-gold/5" : "border-border"}`}>
              <input type="checkbox" checked={r.on} onChange={(e) => set(i, "on", e.target.checked)} className="mt-2" />
              <input className={inp} value={r.domain} onChange={(e) => set(i, "domain", e.target.value)} placeholder="المجال" />
              <input className={inp} value={r.standard} onChange={(e) => set(i, "standard", e.target.value)} placeholder="المعيار" />
              <input className={inp} value={r.indicator} onChange={(e) => set(i, "indicator", e.target.value)} placeholder="المؤشر" />
              <select className={inp} value={r.role_id} onChange={(e) => set(i, "role_id", e.target.value)}><option value="">الدور{r.role ? `: ${r.role}` : ""}</option>{ctx.roles.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <textarea rows={2} className={`${inp} sm:col-span-2`} value={r.title} onChange={(e) => set(i, "title", e.target.value)} />
              <textarea rows={2} className={inp} value={r.evidence} onChange={(e) => set(i, "evidence", e.target.value)} placeholder="الشواهد" />
              {r.exists && <span className="sm:col-span-4 text-gold">موجود مسبقًا في المكتبة — لن يُعدَّل المعتمد</span>}
            </div>
          ))}
        </div>
        <button disabled={!!busy} onClick={approve} className={`${btnP} mt-3`}>اعتماد البنود المختارة ({rows.filter((r) => r.on).length})</button>
      </>}
    </Modal>
  );
}

function Roles(ctx: Ctx) {
  const [pick, setPick] = useState<Record<string, string>>({});
  const add = async () => { const name = prompt("اسم الدور الوظيفي")?.trim(); if (!name) return; await supabase.from("eval_roles").insert({ name, sort: ctx.roles.length + 1 }); await ctx.reload(); };
  const rename = async (r: Role) => { const name = prompt("اسم الدور", r.name)?.trim(); if (!name) return; await supabase.from("eval_roles").update({ name }).eq("id", r.id); await ctx.reload(); };
  const del = async (r: Role) => { if (!confirm(`حذف دور «${r.name}»؟ تبقى المتطلبات والإسنادات كما هي.`)) return; await supabase.from("eval_roles").delete().eq("id", r.id); await ctx.reload(); };
  const addM = async (r: Role) => { const u = pick[r.id]; if (!u) return; const p = ctx.people.find((x) => x.user_id === u); const { error } = await supabase.from("eval_role_members").insert({ role_id: r.id, user_id: u, name: p?.name ?? "" }); if (error) toast.error(error.code === "23505" ? "مرتبط مسبقًا" : error.message); else { const n = await syncRoleAssignees(ctx, [r.id]); if (n) toast.success(`أُسند ${n} متطلب إلى ${p?.name ?? "الموظف"}`); } setPick({ ...pick, [r.id]: "" }); await ctx.reload(); };
  const [order, setOrder] = useState<Role[] | null>(null); const [drag, setDrag] = useState<number | null>(null);
  const list = order ?? ctx.roles;
  const move = (from: number, to: number) => { if (to < 0 || to >= list.length || from === to) return; const a = [...list]; const [x] = a.splice(from, 1); a.splice(to, 0, x!); setOrder(a); };
  const saveOrder = async () => { if (!order) return; await Promise.all(order.map((r, i) => supabase.from("eval_roles").update({ sort: i + 1 }).eq("id", r.id))); setOrder(null); toast.success("ثُبّت الترتيب"); await ctx.reload(); };
  const sync = async () => { const n = await syncRoleAssignees(ctx); toast.success(n ? `أُسند ${n} متطلب لموظفي الأدوار` : "كل المتطلبات مسندة لموظفي أدوارها"); await ctx.reload(); };
  const delM = async (m: Member) => {
    const { data, error } = await supabase.from("eval_role_members").delete().eq("id", m.id).select("id");
    if (error || !data?.length) { toast.error(error?.message ?? "تعذرت إزالة الشخص؛ أعد تحديث الصفحة"); return; }
    toast.success("أُزيل الشخص وإسناد متطلبات هذا الدور عنه، مع الاحتفاظ بالشواهد");
    await ctx.reload();
  };
  return (
    <div>
      <EvalWeeklyReminder openReq={ctx.openReq} />
      <section className="mb-4 rounded-xl border border-gold/40 bg-gold/5 p-4">
        <h3 className="mb-2 font-bold">فريق القيادة — من بيانات المنصة</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {([["مدير المدرسة", ctx.schoolInfo.principal], ["وكيل الشؤون التعليمية", ctx.schoolInfo.edu], ["وكيل شؤون الطلاب", ctx.schoolInfo.students], ["وكيل الشؤون المدرسية", ctx.schoolInfo.schoolDep]] as const).map(([t, n]) => (
            <div key={t} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm"><span className="text-muted-foreground">{t}</span><b>{n || "—"}</b></div>
          ))}
        </div>
      </section>
      <div className="mb-4 flex flex-wrap items-center gap-2"><button onClick={add} className={btnP}><Plus className="h-4 w-4" />دور جديد</button><button onClick={sync} className={btn}>إسناد المتطلبات لموظفي الأدوار</button>{order && <><button onClick={saveOrder} className={btnP}>تثبيت الترتيب</button><button onClick={() => setOrder(null)} className={btn}>إلغاء</button></>}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map((r, idx) => {
          const ms = ctx.members.filter((m) => m.role_id === r.id); const n = ctx.reqs.filter((q) => q.role_id === r.id).length;
          const holder = roleHolder(r.name, ctx.schoolInfo);
          return (
            <div key={r.id} draggable onDragStart={() => setDrag(idx)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag !== null) move(drag, idx); setDrag(null); }} className={`rounded-xl border bg-card p-4 ${drag === idx ? "border-gold opacity-60" : "border-border"}`}>
              <div className="flex items-center gap-2"><span className="cursor-grab select-none text-muted-foreground" title="اسحب لإعادة الترتيب">⋮⋮</span><button onClick={() => move(idx, idx - 1)} aria-label="أعلى" className="text-xs">▲</button><button onClick={() => move(idx, idx + 1)} aria-label="أسفل" className="text-xs">▼</button><b className="flex-1">{r.name}</b><span className="text-xs text-muted-foreground">{n} متطلب</span><button onClick={() => rename(r)} aria-label="تعديل"><Pencil className="h-4 w-4" /></button><button onClick={() => del(r)} aria-label="حذف" className="text-destructive"><Trash2 className="h-4 w-4" /></button></div>
              {holder && <div className="mt-1 text-xs text-primary">المسؤول من بيانات المنصة: {holder}</div>}
              <div className="mt-2 flex flex-wrap gap-1">{ms.map((m) => <span key={m.id} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs">{m.name}<button onClick={() => delM(m)} aria-label="إزالة"><X className="h-3 w-3" /></button></span>)}</div>
              <div className="mt-2 flex gap-2"><select className={inp} value={pick[r.id] ?? ""} onChange={(e) => setPick({ ...pick, [r.id]: e.target.value })}><option value="">ربط موظف…</option>{ctx.people.filter((p) => !ms.some((m) => m.user_id === p.user_id)).map((p) => <option key={p.user_id} value={p.user_id}>{p.name} — {p.title}</option>)}</select><button onClick={() => addM(r)} className={btn}>إضافة</button></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const REPORTS = [
  ["general", "تقرير الاستعداد العام للتقويم الخارجي"],
  ["domains", "تقرير الإنجاز حسب المجالات والمعايير والمؤشرات"],
  ["employee", "تقرير موظف"],
  ["leaders", "تقرير متطلبات المدير والوكيل"],
  ["counsel", "تقرير متطلبات الموجه الطلابي ورائد النشاط"],
  ["health", "تقرير الموجه الصحي"],
  ["safety", "تقرير مسؤول الأمن والسلامة المدرسية"],
  ["late", "تقرير المتطلبات المتأخرة والناقصة"],
  ["needs", "تقرير الشواهد التي تحتاج إلى استكمال"],
] as const;
const ROLE_KEYS: Record<string, string[]> = { leaders: ["مدير", "وكيل"], counsel: ["موجه الطلاب", "الموجه الطلابي", "رائد"], health: ["صحي"], safety: ["أمن", "سلامة"] };

function Reports(ctx: Ctx) {
  const [kind, setKind] = useState<string>("general"); const [emp, setEmp] = useState(""); const [show, setShow] = useState(false);
  const [school, setSchool] = useState("");
  useEffect(() => { void supabase.from("school_profile").select("school_name").eq("id", 1).maybeSingle().then(({ data }) => setSchool(data?.school_name ?? "")); }, []);
  useEffect(() => { const f = () => setShow(false); window.addEventListener("afterprint", f); return () => window.removeEventListener("afterprint", f); }, []);
  const emps = [...new Map(ctx.asg.map((a) => [a.user_id, a.name])).entries()].sort((a, b) => a[1].localeCompare(b[1], "ar"));
  const list = useMemo(() => {
    const roleIds = (keys: string[]) => ctx.roles.filter((r) => keys.some((k) => r.name.includes(k))).map((r) => r.id);
    const byRole = (keys: string[]) => { const ids = roleIds(keys); const us = ctx.members.filter((m) => ids.includes(m.role_id)).map((m) => m.user_id); return ctx.reqs.filter((r) => (r.role_id && ids.includes(r.role_id)) || ctx.asg.some((a) => a.req_id === r.id && us.includes(a.user_id))); };
    if (ROLE_KEYS[kind]) return byRole(ROLE_KEYS[kind]!);
    if (kind === "employee") return ctx.reqs.filter((r) => ctx.asg.some((a) => a.req_id === r.id && a.user_id === emp));
    if (kind === "late") return ctx.reqs.filter((r) => r.status !== "completed" && (effStatus(r) === "late" || ctx.evs.filter((e) => e.req_id === r.id && !e.superseded).length === 0));
    if (kind === "needs") return ctx.reqs.filter((r) => r.status === "needs_completion");
    return ctx.reqs;
  }, [kind, emp, ctx]);
  const title = REPORTS.find((r) => r[0] === kind)![1] + (kind === "employee" && emp ? ` — ${emps.find((e) => e[0] === emp)?.[1]}` : "");
  const groups = useMemo(() => {
    const m = new Map<string, Req[]>();
    for (const r of list) { const k = nodePath(ctx.nodes, r.node_id).map((n) => n.title).join(" › ") || "غير مصنف"; m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "ar"));
  }, [list, ctx.nodes]);
  const c = (s: string) => list.filter((r) => displayState(r, ctx.evs) === s).length;

  if (show) return (
    <div className="ee-host ee-print fixed inset-0 z-[100] overflow-auto bg-print-paper p-6 text-print-ink" dir="rtl">
      <style>{`@media print{@page{size:A4 portrait;margin:14mm 12mm 16mm;@bottom-left{content:"صفحة " counter(page) " من " counter(pages);font-size:9pt}}html,body{background:var(--print-paper)!important}body>*:not(.ee-host){display:none!important}.no-print{display:none!important}.ee-print{position:static!important;padding:0!important;overflow:visible!important;inset:auto!important}}
      .ee-print table{width:100%;border-collapse:collapse;font-size:11px}.ee-print th,.ee-print td{border:1px solid var(--print-rule);padding:4px 6px;text-align:right;vertical-align:top}.ee-print th{background:var(--royal-100)}.ee-print tr{break-inside:avoid}.ee-print .pg{break-after:page}.ee-print h2{font-size:15px;font-weight:800;margin:14px 0 6px;color:var(--royal-700)}`}</style>
      <div className="no-print mb-4 flex gap-2"><button onClick={() => setShow(false)} className="rounded-lg border px-4 py-2 text-sm">رجوع</button><button onClick={() => printPage()} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground"><Printer className="inline h-4 w-4" /> طباعة / حفظ PDF</button></div>
      <div className="pg flex min-h-[250mm] flex-col">
        <PrintHeader />
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <div className="text-sm text-[var(--accent-gold)]">التقويم المدرسي الخارجي</div>
          <h1 className="mt-3 text-3xl font-extrabold text-[var(--royal-700)]">{title}</h1>
          <div className="mt-6 text-lg">{school}</div>
          <div className="mt-2 text-sm">العام الدراسي 1448هـ — تاريخ الإصدار {new Date().toLocaleDateString("ar-SA-u-ca-islamic")}</div>
          <div className="mt-8 grid grid-cols-4 gap-4 text-sm"><div>الإجمالي<br /><b className="text-2xl">{list.length}</b></div><div>المعتمد<br /><b className="text-2xl">{c("completed")}</b></div><div>التغطية بالشواهد<br /><b className="text-2xl">{evalRates(list, ctx.evs).coverage}٪</b></div><div>نسبة الاعتماد<br /><b className="text-2xl">{pct(list)}٪</b></div></div>
        </div>
      </div>
      <div className="pg">
        <h2>الفهرس</h2>
        <table><thead><tr><th style={{ width: 40 }}>م</th><th>القسم</th><th style={{ width: 80 }}>المتطلبات</th><th style={{ width: 80 }}>التغطية بالشواهد</th><th style={{ width: 80 }}>الاعتماد</th></tr></thead>
          <tbody><tr><td>١</td><td>ملخص الحالة</td><td>{list.length}</td><td>{evalRates(list, ctx.evs).coverage}٪</td><td>{pct(list)}٪</td></tr>{groups.map(([g, l], i) => <tr key={g}><td>{i + 2}</td><td>{g}</td><td>{l.length}</td><td>{evalRates(l, ctx.evs).coverage}٪</td><td>{pct(l)}٪</td></tr>)}</tbody></table>
        <h2>ملخص الحالة</h2>
        <table><thead><tr>{Object.values(STATUS).map((s) => <th key={s}>{s}</th>)}</tr></thead><tbody><tr>{Object.keys(STATUS).map((k) => <td key={k}>{c(k)}</td>)}</tr></tbody></table>
      </div>
      {groups.map(([g, l]) => (
        <section key={g} style={{ breakInside: "auto" }}>
          <h2>{g} — التغطية بالشواهد {evalRates(l, ctx.evs).coverage}٪ · الاعتماد {pct(l)}٪</h2>
          <table><thead><tr><th style={{ width: 28 }}>م</th><th>المتطلب</th><th>النوع</th><th>المسؤول</th><th>الاستحقاق</th><th>الشواهد</th><th>الحالة</th><th>ملاحظات</th></tr></thead>
            <tbody>{l.map((r, i) => <tr key={r.id}><td>{i + 1}</td><td>{r.title}</td><td>{r.kind === "official" ? `رسمي${r.source_name ? ` (${r.source_name})` : ""}` : "داخلي"}</td><td>{ctx.asg.filter((a) => a.req_id === r.id).map((a) => a.name).join("، ")}</td><td>{r.due_date ?? "—"}</td><td>{ctx.evs.filter((e) => e.req_id === r.id && !e.superseded).length}</td><td>{STATUS[displayState(r, ctx.evs)]}</td><td>{r.review_notes}</td></tr>)}</tbody></table>
        </section>
      ))}
      {list.length === 0 && <p>لا توجد متطلبات ضمن هذا التقرير.</p>}
      <div className="mt-10 flex justify-between text-sm" style={{ breakInside: "avoid" }}><div>مسؤول المتابعة<br /><br />التوقيع: ..................</div><div>مدير المدرسة<br />{ctx.schoolInfo.principal}<br />التوقيع: ..................</div></div>
    </div>
  );
  return (<>
    {ctx.isAdmin && <EvalReadiness nodes={ctx.nodes} reqs={ctx.reqs} asg={ctx.asg} evs={ctx.evs} principal={ctx.schoolInfo.principal} />}
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_auto]">
        <select className={inp} value={kind} onChange={(e) => setKind(e.target.value)}>{REPORTS.map(([k, l], i) => <option key={k} value={k}>{i + 1}. {l}</option>)}</select>
        {kind === "employee" ? <select className={inp} value={emp} onChange={(e) => setEmp(e.target.value)}><option value="">اختر الموظف</option>{emps.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select> : <span />}
        <button disabled={kind === "employee" && !emp} onClick={() => setShow(true)} className={btnP}><Printer className="h-4 w-4" />معاينة وطباعة</button>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">يشمل التقرير {list.length} متطلبًا · التغطية بالشواهد {evalRates(list, ctx.evs).coverage}٪ · نسبة الاعتماد {pct(list)}٪. يُطبع بغلاف وفهرس وترقيم صفحات على A4 عمودي، ويمكن حفظه PDF من نافذة الطباعة.</p>
    </div>
  </>);
}
