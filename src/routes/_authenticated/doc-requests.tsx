import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import QRCode from "qrcode";
import { ArrowRight, BellRing, CalendarPlus, Check, Copy, Download, FileSpreadsheet, FileText, FolderUp, Link2, Lock, MessageCircle, Power, Plus, Printer, RotateCcw, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { printHtmlDocument, reservePrintWindow, openPreparedUrl } from "@/lib/print";
import { safeSpreadsheetRows } from '@/lib/spreadsheet-security';
import { supabase } from "@/integrations/supabase/client";
import { docRequestDirectory, docRequestLink, type DocPerson } from "@/lib/doc-requests.functions";
import { whatsappShare, linkState, type DocLinkScope } from "@/lib/doc-requests";
import { AUDIENCES, acceptedMime, canSubmit, fileIssue, isPublicAudience, requestState, requestStats, STATUS_LABEL, todayISO, type DocAudience, type DocFile, type DocRequest, type DocSubmission } from "@/lib/doc-requests";

export const Route = createFileRoute("/_authenticated/doc-requests")({
  head: () => ({ meta: [
    { title: "طلبات المستندات والملفات | منصة السلطان المدرسية" },
    { name: "description", content: "إنشاء طلبات رفع المستندات ومتابعة الاستجابات واعتمادها." },
    { property: "og:title", content: "طلبات المستندات والملفات – منصة السلطان" },
    { property: "og:description", content: "طلبات رفع مستندات موجهة مع لوحة متابعة لكل طلب." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Page,
});

const field = "mt-1 w-full rounded-lg border border-input bg-background p-2.5 text-sm";
const stateLabel = { open: "مفتوح", scheduled: "لم يبدأ", closed: "مغلق" } as const;
const statusTone: Record<string, string> = { none: "bg-muted text-muted-foreground", submitted: "bg-primary/10 text-primary", approved: "bg-gold/20 text-foreground", returned: "bg-destructive/10 text-destructive" };
const fmt = (iso: string) => new Date(iso).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh", dateStyle: "medium", timeStyle: "short" });

function Page() {
  const { isAdmin } = Route.useRouteContext();
  return <main dir="rtl" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
    <Link to="/participation" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowRight className="size-4" />الصندوق والطلبات</Link>
    <header className="mb-6 flex items-center gap-3"><span className="grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground"><FolderUp className="size-6" /></span>
      <div><h1 className="text-2xl font-bold">طلبات المستندات والملفات</h1><p className="text-sm text-muted-foreground">{isAdmin ? "أنشئ طلبًا وتابع الاستجابات واعتمدها" : "الطلبات الموجهة إليك"}</p></div></header>
    {isAdmin ? <AdminView /> : <MyRequests />}
  </main>;
}

/* ---------------- المستفيد ---------------- */
function MyRequests() {
  const { user } = Route.useRouteContext();
  const [reqs, setReqs] = useState<DocRequest[]>([]), [subs, setSubs] = useState<DocSubmission[]>([]), [loading, setLoading] = useState(true);
  async function load() {
    const [r, s] = await Promise.all([supabase.from("doc_requests").select("*").order("due_date"), supabase.from("doc_submissions").select("*").eq("user_id", user.id)]);
    setReqs((r.data ?? []) as never); setSubs((s.data ?? []) as never); setLoading(false);
  }
  useEffect(() => { void load(); }, []);
  if (loading) return <p className="text-muted-foreground">جارٍ التحميل…</p>;
  if (!reqs.length) return <p className="rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">لا توجد طلبات موجهة إليك حاليًا.</p>;
  return <div className="grid gap-4 md:grid-cols-2">{reqs.map((r) => <MyRequestCard key={r.id} req={r} sub={subs.find((s) => s.request_id === r.id) ?? null} userId={user.id} onSaved={load} />)}</div>;
}

function MyRequestCard({ req, sub, userId, onSaved }: { req: DocRequest; sub: DocSubmission | null; userId: string; onSaved: () => void }) {
  const [name, setName] = useState(""), [confirmed, setConfirmed] = useState(false), [files, setFiles] = useState<File[]>([]), [busy, setBusy] = useState(false);
  useEffect(() => { if (sub) setName(sub.submitter_name); else supabase.from("profiles").select("display_name").eq("user_id", userId).maybeSingle().then(({ data }) => setName(data?.display_name ?? "")); }, [sub?.id]);
  const state = requestState(req), allowed = canSubmit(req, sub), status = sub?.status ?? "none";
  const reminded = !sub && req.reminder_at && req.reminder_targets.includes(userId);
  async function upload() {
    const issue = fileIssue(req, files); if (issue) { toast.error(issue); return; }
    if (!confirmed || name.trim().length < 3) { toast.error("تحقق من اسمك وأكّده"); return; }
    setBusy(true);
    try {
      const out: DocFile[] = [];
      for (const [i, f] of files.entries()) {
        const ext = f.name.split(".").pop()?.replace(/[^a-z0-9]/gi, "").slice(0, 5) || "bin";
        const path = `${req.id}/${userId}/${Date.now()}-${i + 1}.${ext}`;
        const { error } = await supabase.storage.from("doc-requests").upload(path, f, { contentType: f.type });
        if (error) throw error;
        out.push({ path, name: f.name, mime: f.type, size: f.size });
      }
      const row = { request_id: req.id, user_id: userId, submitter_name: name.trim(), files: out as never };
      const { error } = sub ? await supabase.from("doc_submissions").update(row).eq("id", sub.id) : await supabase.from("doc_submissions").insert(row);
      if (error) throw error;
      toast.success("تم رفع المستند"); setFiles([]); onSaved();
    } catch (e) { toast.error(e instanceof Error && e.message ? e.message : "تعذر الرفع"); } finally { setBusy(false); }
  }
  return <article className="rounded-2xl border border-border bg-card p-5 shadow-sm">
    <div className="flex items-start justify-between gap-3"><h2 className="text-lg font-bold">{req.title}</h2><span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${statusTone[status]}`}>{STATUS_LABEL[status]}</span></div>
    <p className="mt-1 text-xs text-muted-foreground">آخر موعد {req.due_date} · {stateLabel[state]}</p>
    {reminded && <p className="mt-3 flex items-center gap-2 rounded-lg bg-gold/15 p-2 text-sm font-bold"><BellRing className="size-4" />تذكير: لم ترفع المستند بعد</p>}
    {req.description && <p className="mt-3 whitespace-pre-line text-sm leading-7">{req.description}</p>}
    {sub?.status === "returned" && sub.review_note && <p className="mt-3 rounded-lg bg-destructive/10 p-3 text-sm"><b>ملاحظة المراجعة:</b> {sub.review_note}</p>}
    {sub && <p className="mt-3 text-xs text-muted-foreground">آخر رفع: {fmt(sub.submitted_at)} · {sub.files.length} ملف</p>}
    {allowed ? <div className="mt-4 space-y-3 border-t border-border pt-4">
      <label className="block text-sm font-bold">الاسم<Input value={name} onChange={(e) => { setName(e.target.value); setConfirmed(false); }} className="mt-1" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />أؤكد صحة الاسم</label>
      <label className="block cursor-pointer rounded-xl border-2 border-dashed border-primary/40 p-4 text-center text-sm hover:bg-muted">
        <Upload className="mx-auto mb-1 size-6 text-primary" />{files.length ? files.map((f) => f.name).join("، ") : `اختر ${req.allow_multiple ? "الملفات" : "الملف"} (${[req.allow_image && "صورة", req.allow_pdf && "PDF"].filter(Boolean).join(" أو ")})`}
        <input type="file" className="sr-only" multiple={req.allow_multiple} accept={acceptedMime(req).join(",")} onChange={(e) => setFiles([...(e.target.files ?? [])])} /></label>
      <Button className="w-full" disabled={busy} onClick={upload}><Upload className="size-4" />{busy ? "جارٍ الرفع…" : sub ? "تحديث الرفع" : "رفع المستند"}</Button>
    </div> : state !== "open" && !sub ? <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><Lock className="size-4" />{state === "scheduled" ? `يبدأ في ${req.start_date}` : "انتهت المهلة"}</p> : null}
  </article>;
}

/* ---------------- المدير ---------------- */
function AdminView() {
  const dirFn = useServerFn(docRequestDirectory);
  const [reqs, setReqs] = useState<DocRequest[]>([]), [subs, setSubs] = useState<DocSubmission[]>([]), [people, setPeople] = useState<DocPerson[]>([]);
  const [creating, setCreating] = useState(false), [openId, setOpenId] = useState<string | null>(null);
  async function load() {
    const [r, s] = await Promise.all([supabase.from("doc_requests").select("*").order("created_at", { ascending: false }), supabase.from("doc_submissions").select("*").limit(10000)]);
    setReqs((r.data ?? []) as never); setSubs((s.data ?? []) as never);
  }
  useEffect(() => { void load(); dirFn().then(setPeople).catch(() => toast.error("تعذر تحميل قائمة المنسوبين")); }, []);
  const open = reqs.find((r) => r.id === openId);
  if (open) return <RequestBoard req={open} subs={subs.filter((s) => s.request_id === open.id)} people={people} onBack={() => setOpenId(null)} reload={load} />;
  return <>
    <div className="mb-5 flex justify-end"><Button onClick={() => setCreating(true)}><Plus className="size-4" />طلب جديد</Button></div>
    {creating && <CreateForm people={people} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); void load(); }} />}
    {!reqs.length ? <p className="rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">لا توجد طلبات بعد.</p> :
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{reqs.map((r) => { const st = requestStats(r, subs.filter((s) => s.request_id === r.id)), state = requestState(r);
      return <button key={r.id} onClick={() => setOpenId(r.id)} className="group rounded-2xl border border-border bg-card p-5 text-start shadow-sm transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md">
        <div className="flex items-center justify-between text-xs"><span className="rounded-full bg-muted px-2 py-0.5">{AUDIENCES[r.audience]}</span><span className={state === "open" ? "font-bold text-primary" : "text-muted-foreground"}>{stateLabel[state]}</span></div>
        <h3 className="mt-3 line-clamp-2 font-bold">{r.title}</h3>
        <div className="mt-4 flex items-center gap-4"><Ring rate={st.rate} size={64} /><div className="text-xs leading-6 text-muted-foreground"><div>رفع {st.done} من {st.total || "—"}</div><div>معتمد {st.approved} · للتعديل {st.returned}</div><div>آخر موعد {r.due_date}</div></div></div>
      </button>; })}</div>}
  </>;
}

function Ring({ rate, size = 110 }: { rate: number; size?: number }) {
  const r = 42, c = 2 * Math.PI * r;
  return <svg width={size} height={size} viewBox="0 0 100 100" className="shrink-0 -rotate-90"><circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" className="stroke-muted" /><circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" strokeLinecap="round" className="stroke-primary transition-all duration-700" strokeDasharray={c} strokeDashoffset={c - (c * rate) / 100} /><text x="50" y="50" dominantBaseline="central" textAnchor="middle" transform="rotate(90 50 50)" className="fill-foreground text-[20px] font-bold">{rate}%</text></svg>;
}

function CreateForm({ people, onClose, onSaved }: { people: DocPerson[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ title: "", description: "", audience: "teachers" as DocAudience, target_all: true, start_date: todayISO(), due_date: "", allow_image: true, allow_pdf: true, allow_multiple: false, allow_update: false, expected_count: "", scope: "targets" as DocLinkScope });
  const linkFn = useServerFn(docRequestLink);
  const [selected, setSelected] = useState<string[]>([]), [q, setQ] = useState(""), [busy, setBusy] = useState(false);
  const group = people.filter((p) => p.group === f.audience);
  async function save() {
    if (f.title.trim().length < 3) { toast.error("اكتب عنوان الطلب"); return; }
    if (!f.due_date || f.due_date < f.start_date) { toast.error("حدد آخر موعد بعد تاريخ البداية"); return; }
    if (!f.allow_image && !f.allow_pdf) { toast.error("اسمح بصورة أو PDF"); return; }
    const targets = isPublicAudience(f.audience) ? [] : [...new Set(f.target_all ? group.map((p) => p.user_id) : selected)];
    if (!isPublicAudience(f.audience) && !targets.length) { toast.error("اختر المستهدفين"); return; }
    setBusy(true);
    const { scope, ...rest } = f;
    const { data: made, error } = await supabase.from("doc_requests").insert({ ...rest, title: f.title.trim(), targets, expected_count: f.expected_count ? Number(f.expected_count) : null, target_all: isPublicAudience(f.audience) || f.target_all }).select("id").single();
    if (!error && made) { try { await linkFn({ data: { id: made.id, scope } }); } catch { toast.error("أُنشئ الطلب وتعذر إنشاء الرابط، أنشئه من لوحة الطلب"); } }
    setBusy(false);
    if (error) { toast.error("تعذر حفظ الطلب"); return; }
    toast.success("أُنشئ الطلب"); onSaved();
  }
  return <section className="mb-6 rounded-2xl border border-primary/40 bg-card p-5 shadow-sm">
    <h2 className="mb-4 font-bold">طلب جديد</h2>
    <div className="grid gap-4 md:grid-cols-2">
      <label className="text-sm font-bold md:col-span-2">عنوان الطلب<input className={field} placeholder="مثال: صورة الرخصة المهنية" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <label className="text-sm font-bold md:col-span-2">الوصف وتعليمات الرفع<textarea rows={3} className={field} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
      <label className="text-sm font-bold">الفئة المستهدفة<select className={field} value={f.audience} onChange={(e) => { setF({ ...f, audience: e.target.value as DocAudience }); setSelected([]); }}>{Object.entries(AUDIENCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      {!isPublicAudience(f.audience) && <label className="text-sm font-bold">الرابط المستقل متاح لـ<select className={field} value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value as DocLinkScope })}><option value="targets">المستهدفين المحددين فقط</option><option value="all">جميع {AUDIENCES[f.audience]}</option></select></label>}
      {isPublicAudience(f.audience) ? <label className="text-sm font-bold">العدد المستهدف (اختياري)<input type="number" min={0} className={field} value={f.expected_count} onChange={(e) => setF({ ...f, expected_count: e.target.value })} /></label> :
        <div className="text-sm font-bold">المستهدفون<div className="mt-2 flex gap-4 font-normal"><label className="flex items-center gap-1"><input type="radio" checked={f.target_all} onChange={() => setF({ ...f, target_all: true })} />الجميع ({group.length})</label><label className="flex items-center gap-1"><input type="radio" checked={!f.target_all} onChange={() => setF({ ...f, target_all: false })} />أسماء محددة</label></div></div>}
      {!isPublicAudience(f.audience) && !f.target_all && <div className="md:col-span-2 rounded-xl border border-border p-3">
        <div className="mb-2 flex gap-2"><Input placeholder="بحث بالاسم" value={q} onChange={(e) => setQ(e.target.value)} /><Button variant="outline" size="sm" onClick={() => setSelected(group.map((p) => p.user_id))}>تحديد الكل</Button></div>
        <div className="grid max-h-56 gap-1 overflow-auto sm:grid-cols-2">{group.filter((p) => p.name.includes(q)).map((p) => <label key={p.user_id} className="flex items-center gap-2 rounded p-1 text-sm hover:bg-muted"><input type="checkbox" checked={selected.includes(p.user_id)} onChange={(e) => setSelected(e.target.checked ? [...selected, p.user_id] : selected.filter((x) => x !== p.user_id))} />{p.name}</label>)}</div>
        <p className="mt-2 text-xs text-muted-foreground">المحدد: {selected.length}</p></div>}
      <label className="text-sm font-bold">تاريخ البداية<input type="date" className={field} value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></label>
      <label className="text-sm font-bold">آخر موعد للتسليم<input type="date" className={field} value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></label>
      <div className="flex flex-wrap gap-4 text-sm md:col-span-2">{([["allow_image", "السماح بالصور"], ["allow_pdf", "السماح بـ PDF"], ["allow_multiple", "تعدد الملفات"], ["allow_update", "السماح بتحديث الرفع"]] as const).map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />{l}</label>)}</div>
    </div>
    <div className="mt-5 flex gap-2"><Button disabled={busy} onClick={save}><Check className="size-4" />حفظ الطلب</Button><Button variant="outline" onClick={onClose}>إلغاء</Button></div>
  </section>;
}

type Row = { key: string; name: string; extra: string; sub: DocSubmission | null };

function RequestBoard({ req, subs, people, onBack, reload }: { req: DocRequest; subs: DocSubmission[]; people: DocPerson[]; onBack: () => void; reload: () => Promise<void> }) {
  const linkFn = useServerFn(docRequestLink);
  const [filter, setFilter] = useState<"all" | "none" | "submitted" | "approved" | "returned">("all");
  const [url, setUrl] = useState(""), [qr, setQr] = useState(""), [extend, setExtend] = useState(req.due_date);
  const [link, setLink] = useState<{ active: boolean; expires_on: string | null; scope: DocLinkScope } | null>(null), [linkExp, setLinkExp] = useState("");
  const st = requestStats(req, subs), state = requestState(req), pub = isPublicAudience(req.audience);
  const names = useMemo(() => new Map(people.map((p) => [p.user_id, p.name])), [people]);
  const rows: Row[] = useMemo(() => pub ? subs.map((s) => ({ key: s.id, name: s.submitter_name, extra: `${req.audience === "parents" ? `الطالب: ${s.student_name} · ` : ""}${s.grade} / ${s.section}`, sub: s }))
    : req.targets.map((id) => { const s = subs.find((x) => x.user_id === id) ?? null; return { key: id, name: s?.submitter_name || names.get(id) || "منسوب", extra: "", sub: s }; }), [subs, req, names]);
  const shown = filter === "all" ? rows : rows.filter((r) => (r.sub?.status ?? "none") === filter);
  async function linkAction(values: { regenerate?: boolean; active?: boolean; expires_on?: string | null; scope?: DocLinkScope } = {}, msg?: string) {
    try { const r = await linkFn({ data: { id: req.id, ...values } }); setLink(r); setLinkExp(r.expires_on ?? ""); const u = new URL(`/doc-request/${r.token}`, window.location.origin).href; setUrl(u); setQr(await QRCode.toDataURL(u, { width: 220, margin: 2 })); if (msg) toast.success(msg); } catch { toast.error("تعذر تحديث الرابط"); }
  }
  useEffect(() => { void linkAction(); }, [req.id]);
  // تحديث لحظي للوحة مع كل رفع
  useEffect(() => {
    const ch = supabase.channel(`doc-subs-${req.id}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "doc_submissions", filter: `request_id=eq.${req.id}` }, () => { void reload(); }).subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [req.id]);
  async function patch(values: Partial<DocRequest>, msg: string) { const { error } = await supabase.from("doc_requests").update(values as never).eq("id", req.id); if (error) { toast.error("تعذر الحفظ"); return; } toast.success(msg); await reload(); }
  async function review(s: DocSubmission, status: "approved" | "returned") {
    const note = status === "returned" ? window.prompt("اكتب ملاحظة الاستكمال", s.review_note) : "";
    if (status === "returned" && !note?.trim()) return;
    const { error } = await supabase.from("doc_submissions").update({ status, review_note: note ?? "", reviewed_at: new Date().toISOString() }).eq("id", s.id);
    if (error) { toast.error("تعذر الحفظ"); return; } toast.success(status === "approved" ? "اعتُمد" : "أُعيد للاستكمال"); await reload();
  }
  async function openFile(f: DocFile, download = false) {
    const { data, error } = await supabase.storage.from("doc-requests").createSignedUrl(f.path, 600, download ? { download: f.name } : undefined);
    if (error || !data) { toast.error("تعذر فتح الملف"); return; } window.open(data.signedUrl, "_blank");
  }
  const viewFile = (f: DocFile) => void openPreparedUrl(async () => {
    const { data, error } = await supabase.storage.from("doc-requests").createSignedUrl(f.path, 600);
    if (error || !data) { toast.error("تعذر فتح الملف"); return null; }
    return data.signedUrl;
  });
  async function downloadAll() { const all = subs.flatMap((s) => s.files); if (!all.length) { toast.error("لا توجد ملفات"); return; } for (const f of all) { await openFile(f, true); await new Promise((r) => setTimeout(r, 400)); } }
  const reportRows = () => rows.map((r, i) => ({ "م": i + 1, "الاسم": r.name, "البيانات": r.extra, "الحالة": STATUS_LABEL[r.sub?.status ?? "none"], "وقت الرفع": r.sub ? fmt(r.sub.submitted_at) : "", "عدد الملفات": r.sub?.files.length ?? 0, "الملاحظة": r.sub?.review_note ?? "" }));
  async function excel() { const XLSX = await import("xlsx"); const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(safeSpreadsheetRows(reportRows())), "الاستجابات"); book.Workbook = { Views: [{ RTL: true }] }; XLSX.writeFile(book, `${req.title}.xlsx`); }
  function pdf() {
    const w = reservePrintWindow(); if (w === null) { toast.error("اسمح بفتح نافذة الطباعة لهذا الموقع ثم أعد المحاولة."); return; }
    const esc = (s: unknown) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
    const data = reportRows(); const heads = Object.keys(data[0] ?? { "الاسم": "" });
    void printHtmlDocument(`<html dir="rtl"><head><title>${esc(req.title)}</title><style>@page{size:A4 portrait;margin:12mm}body{font-family:Tahoma,sans-serif;font-size:11px}h1{font-size:16px;text-align:center}.s{display:flex;gap:8px;justify-content:center;margin:8px 0}.s b{border:1px solid #999;padding:4px 10px;border-radius:6px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #666;padding:4px;text-align:center}th{background:#eee}</style></head><body><h1>تقرير طلب: ${esc(req.title)}</h1><div class="s"><b>المستهدفون ${st.total}</b><b>أتموا الرفع ${st.done}</b><b>لم يستجيبوا ${st.pending}</b><b>معتمد ${st.approved}</b><b>نسبة الإنجاز ${st.rate}%</b></div><table><tr>${heads.map((h) => `<th>${h}</th>`).join("")}</tr>${data.map((r) => `<tr>${heads.map((h) => `<td>${esc((r as Record<string, unknown>)[h])}</td>`).join("")}</tr>`).join("")}</table></body></html>`, w).catch(() => toast.error("تعذر تجهيز الطباعة؛ أعد المحاولة."));
  }
  async function remind() { const late = rows.filter((r) => !r.sub).map((r) => r.key); if (!late.length) { toast("لا يوجد متأخرون"); return; } await patch({ reminder_at: new Date().toISOString(), reminder_targets: late }, `أُرسل التذكير إلى ${late.length}`); }
  const cards = [{ l: "إجمالي المستهدفين", v: st.total || "—", i: Users }, { l: "أتموا الرفع", v: st.done, i: Upload }, { l: "لم يستجيبوا", v: pub && !req.expected_count ? "—" : st.pending, i: BellRing }, { l: "معتمد", v: st.approved, i: Check }];
  return <div>
    <button onClick={onBack} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowRight className="size-4" />كل الطلبات</button>
    <section className="overflow-hidden rounded-3xl bg-primary p-6 text-primary-foreground shadow-lg">
      <div className="flex flex-col gap-6 md:flex-row md:items-center">
        <div className="flex-1"><span className="rounded-full bg-primary-foreground/15 px-3 py-1 text-xs">{AUDIENCES[req.audience]} · {stateLabel[state]}</span><h2 className="mt-3 text-2xl font-bold">{req.title}</h2><p className="mt-2 text-sm opacity-80">من {req.start_date} إلى {req.due_date}</p></div>
        <div className="rounded-full bg-primary-foreground p-2"><Ring rate={st.rate} /></div>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">{cards.map((c) => <div key={c.l} className="rounded-2xl bg-primary-foreground/10 p-4 backdrop-blur"><c.i className="mb-2 size-5 text-gold" /><div className="text-2xl font-bold">{c.v}</div><div className="text-xs opacity-80">{c.l}</div></div>)}</div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-primary-foreground/15"><div className="h-full bg-gold transition-all duration-700" style={{ width: `${st.rate}%` }} /></div>
    </section>
    <div className="my-5 flex flex-wrap gap-2">
      <Button variant="outline" size="sm" onClick={excel}><FileSpreadsheet className="size-4" />Excel</Button>
      <Button variant="outline" size="sm" onClick={pdf}><Printer className="size-4" />PDF</Button>
      <Button variant="outline" size="sm" onClick={downloadAll}><Download className="size-4" />تنزيل الملفات</Button>
      {!pub && <Button variant="outline" size="sm" onClick={remind}><BellRing className="size-4" />تذكير المتأخرين</Button>}
      <span className="flex items-center gap-1"><input type="date" className="rounded-lg border border-input bg-background p-1.5 text-sm" value={extend} onChange={(e) => setExtend(e.target.value)} /><Button variant="outline" size="sm" onClick={() => patch({ due_date: extend, closed: false }, "مُدّد الطلب")}><CalendarPlus className="size-4" />تمديد</Button></span>
      {state !== "closed" && <Button variant="outline" size="sm" onClick={() => patch({ closed: true }, "أُغلق الطلب")}><Lock className="size-4" />إغلاق</Button>}
    </div>
    {req.reminder_at && <p className="mb-3 text-xs text-muted-foreground">آخر تذكير: {fmt(req.reminder_at)}</p>}
    {url && link && <div className="mb-5 flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:flex-row">{qr && <img src={qr} alt="رمز QR للطلب" className="size-36 self-center" />}<div className="min-w-0 flex-1">
      <p className="mb-2 flex flex-wrap items-center gap-2 text-sm font-bold"><Link2 className="size-4" />الرابط المستقل للطلب<span className={`rounded-full px-2 py-0.5 text-xs ${linkState(link, req) === "open" ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}>{({ stopped: "موقوف", expired: "منتهي الصلاحية", scheduled: "لم يبدأ", open: "يعمل", closed: "الطلب مغلق" } as const)[linkState(link, req)]}</span>{!pub && <span className="text-xs font-normal text-muted-foreground">يتطلب دخول المعلم أو الإداري بحسابه</span>}</p>
      <p className="break-all rounded bg-muted p-2 text-xs" dir="ltr">{url}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => { void navigator.clipboard.writeText(url); toast.success("نُسخ الرابط"); }}><Copy className="size-4" />نسخ الرابط</Button>
        <Button size="sm" variant="outline" asChild><a href={whatsappShare(req.title, url)} target="_blank" rel="noreferrer"><MessageCircle className="size-4" />مشاركة واتساب</a></Button>
        <Button size="sm" variant="outline" onClick={() => linkAction({ active: !link.active }, link.active ? "أُوقف الرابط" : "أُعيد تفعيل الرابط")}><Power className="size-4" />{link.active ? "إيقاف الرابط" : "إعادة التفعيل"}</Button>
        <Button size="sm" variant="outline" onClick={() => { if (window.confirm("سيتوقف الرابط الحالي ويُنشأ رابط جديد. متابعة؟")) void linkAction({ regenerate: true }, "أُنشئ رابط جديد"); }}><RotateCcw className="size-4" />رابط جديد</Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span>صلاحية الرابط حتى</span><input type="date" className="rounded-lg border border-input bg-background p-1.5" value={linkExp} onChange={(e) => setLinkExp(e.target.value)} />
        <Button size="sm" variant="outline" onClick={() => linkAction({ expires_on: linkExp || null, active: true }, linkExp ? "مُدّدت صلاحية الرابط" : "الرابط يتبع موعد الطلب")}><CalendarPlus className="size-4" />حفظ الصلاحية</Button>
        <span className="text-xs text-muted-foreground">(فارغ = حتى آخر موعد للطلب)</span>
        {!pub && <select className="rounded-lg border border-input bg-background p-1.5" value={link.scope} onChange={(e) => linkAction({ scope: e.target.value as DocLinkScope }, "حُدّث نطاق الرابط")}><option value="targets">للمستهدفين فقط</option><option value="all">لجميع {AUDIENCES[req.audience]}</option></select>}
      </div>
    </div></div>}
    <div className="mb-3 flex flex-wrap gap-2">{(["all", "none", "submitted", "approved", "returned"] as const).filter((k) => !(pub && k === "none")).map((k) => <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1 text-sm ${filter === k ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{k === "all" ? "الكل" : STATUS_LABEL[k]} ({k === "all" ? rows.length : rows.filter((r) => (r.sub?.status ?? "none") === k).length})</button>)}</div>
    <div className="space-y-3">{shown.map((r) => { const status = r.sub?.status ?? "none"; return <article key={r.key} className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold">{r.name}</h3>{r.extra && <p className="text-xs text-muted-foreground">{r.extra}</p>}{r.sub && <p className="text-xs text-muted-foreground">رُفع {fmt(r.sub.submitted_at)}</p>}</div><span className={`rounded-full px-3 py-1 text-xs font-bold ${statusTone[status]}`}>{STATUS_LABEL[status]}</span></div>
      {r.sub && <><div className="mt-3 flex flex-wrap gap-2">{r.sub.files.map((f) => <span key={f.path} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs"><FileText className="size-3.5" /><button className="hover:underline" onClick={() => viewFile(f)}>{f.name}</button><button aria-label="تنزيل" onClick={() => openFile(f, true)}><Download className="size-3.5" /></button></span>)}</div>
        {r.sub.review_note && <p className="mt-2 text-xs text-destructive">ملاحظة: {r.sub.review_note}</p>}
        <div className="mt-3 flex gap-2"><Button size="sm" disabled={status === "approved"} onClick={() => review(r.sub!, "approved")}><Check className="size-4" />اعتماد</Button><Button size="sm" variant="outline" onClick={() => review(r.sub!, "returned")}><RotateCcw className="size-4" />إعادة للاستكمال</Button></div></>}
    </article>; })}{!shown.length && <p className="p-6 text-center text-sm text-muted-foreground">لا توجد سجلات</p>}</div>
  </div>;
}
