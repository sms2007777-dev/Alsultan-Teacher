import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { compressImage, MAX_UPLOAD } from "@/lib/compress-image";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Copy, FileText, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { CircularLetters } from "@/components/circular-letters";
import { Button } from "@/components/ui/button";
import { useServerFn } from "@tanstack/react-start";
import { getCircularRecipients } from "@/lib/circular-recipients.functions";
import { recipientIds, type CircularPerson } from "@/lib/circular-recipients";
import { IconEvidence } from "@/components/sultan-icons";
import { SurveysPage } from "./surveys";
import { type CEvent, type Circular, type Recipient, circularAttachments, fmtNo, hasCircularContent, shareUrl, statusOf, whatsappUrl } from "@/lib/circulars";

export const Route = createFileRoute("/_authenticated/circulars")({
  head: () => ({
    meta: [
      { title: "التعاميم والاستبانات | منصة السلطان المدرسية" },
      { name: "description", content: "إدارة التعاميم والتوقيع الإلكتروني ومتابعة المستلمين واستبانات الجودة." },
      { property: "og:title", content: "التعاميم والاستبانات | منصة السلطان المدرسية" },
      { property: "og:description", content: "تعاميم بتوقيع إلكتروني وسجل متابعة محمي واستبانات الجودة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CircularsPage,
});

type Person = CircularPerson;
type CircularDraft = Partial<Circular> & { selected?: string[]; file?: File | null; newFiles?: File[]; removedAtts?: string[] };

function CircularsPage() {
  const { isAdmin, user } = Route.useRouteContext();
  const [list, setList] = useState<Circular[]>([]);
  const [recs, setRecs] = useState<Recipient[]>([]);
  const [evs, setEvs] = useState<CEvent[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [edit, setEdit] = useState<CircularDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"circ" | "letters" | "surveys">("circ");
  const [sharingLetter, setSharingLetter] = useState<string | null>(null);
  const [letterLink, setLetterLink] = useState<string | null>(null);
  const fetchRecipients = useServerFn(getCircularRecipients);
  const [peopleReady, setPeopleReady] = useState(false);

  async function load() {
    const [c, r, e] = await Promise.all([
      supabase.from("circulars").select("*").order("circular_date", { ascending: false }),
      supabase.from("circular_recipients").select("*").limit(10000),
      supabase.from("circular_events").select("id,circular_id,user_id,actor_name,event,created_at").eq("event", "signed").limit(20000),
    ]);
    setList((c.data ?? []).map((row) => ({ ...row, attachments: circularAttachments(row.attachments) }))); setRecs((r.data ?? []) as Recipient[]); setEvs((e.data ?? []) as CEvent[]);
  }
  useEffect(() => {
    void load();
    if (isAdmin) void fetchRecipients().then((rows) => { setPeople(rows); setPeopleReady(true); }).catch(() => toast.error("تعذّر تحميل جميع المستلمين؛ أعد فتح الصفحة قبل الإرسال"));
  }, [isAdmin]);

  async function save() {
    if (!edit) return;
    if (!edit.title?.trim()) { toast.error("اكتب عنوان التعميم"); return; }
    if (!hasCircularContent(edit)) { toast.error("اكتب نص التعميم أو أرفق ملف PDF"); return; }
    if (edit.file && edit.file.type !== "application/pdf") { toast.error("الملف يجب أن يكون PDF"); return; }
    if (!peopleReady) { toast.error("انتظر اكتمال تحميل جميع المستلمين"); return; }
    const selected = recipientIds(people, edit.audience ?? "selected", edit.selected);
    if (!selected.length) { toast.error("حدد المستلمين"); return; }
    setBusy(true);
    const uploaded: string[] = [];
    const obsolete: string[] = [...(edit.removedAtts ?? [])];
    let committed = false;
    try {
      const id = edit.id ?? crypto.randomUUID();
      let file_path = edit.file_path ?? "", file_name = edit.file_name ?? "";
      if (edit.file) {
        if (edit.file.size > MAX_UPLOAD) throw new Error("ملف التعميم أكبر من ١٠ ميجابايت");
        const path = `${id}/${Date.now()}.pdf`;
        const { error } = await supabase.storage.from("circulars").upload(path, edit.file, { contentType: "application/pdf" });
        if (error) throw error;
        uploaded.push(path);
        if (file_path) obsolete.push(file_path);
        file_path = path; file_name = edit.file.name;
      }
      const atts = [...(edit.attachments ?? [])];
      for (const f of edit.newFiles ?? []) {
        const b = await compressImage(f);
        if (b.size > MAX_UPLOAD) throw new Error(`المرفق «${f.name}» أكبر من ١٠ ميجابايت`);
        const ext = b === f ? (f.name.split(".").pop() || "bin").replace(/[^a-z0-9]/gi, "") : "jpg";
        const path = `${id}/att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error } = await supabase.storage.from("circulars").upload(path, b, { contentType: b.type || f.type || "application/octet-stream" });
        if (error) throw error;
        uploaded.push(path);
        atts.push({ path, name: f.name, mime: b.type || f.type });
      }
      const row = { id, title: edit.title.trim(), content: edit.content?.trim() ?? "", circular_ref: edit.circular_ref || null, circular_date: edit.circular_date || new Date().toISOString().slice(0, 10), audience: edit.audience ?? "selected", file_path, file_name, attachments: atts, internal_letter: sharingLetter ? true : !!edit.internal_letter, letter_stamp: sharingLetter ? true : !!edit.letter_stamp };
      const { error } = await supabase.from("circulars").upsert(row);
      if (error) throw error;
      committed = true;
      const existing = recs.filter((r) => r.circular_id === id);
      const remove = existing.filter((r) => !selected.includes(r.user_id)).map((r) => r.id);
      if (remove.length) { const { error: recipientError } = await supabase.from("circular_recipients").delete().in("id", remove); if (recipientError) throw recipientError; }
      const add = selected.filter((u) => !existing.some((r) => r.user_id === u)).map((u) => {
        const p = people.find((x) => x.user_id === u);
        if (!p) throw new Error("أعد تحميل قائمة المستلمين");
        return { circular_id: id, user_id: u, person_name: p.name, person_kind: p.kind };
      });
      if (add.length) { const { error: e2 } = await supabase.from("circular_recipients").insert(add); if (e2) throw e2; }
      if (obsolete.length) {
        const { error: cleanupError } = await supabase.storage.from("circulars").remove(obsolete);
        if (cleanupError) toast.warning("حُفظ التعميم، وتعذّر تنظيف بعض المرفقات المستبدلة");
      }
      if (sharingLetter) {
        const url = shareUrl(id);
        setLetterLink(url);
        try { await navigator.clipboard.writeText(url); toast.success("تم حفظ الخطاب ونسخ رابطه لإرساله للمستلمين"); }
        catch { toast.success("تم حفظ الخطاب؛ الرابط ظاهر وجاهز للنسخ"); }
        setSharingLetter(null); setTab("letters");
      } else toast.success("تم حفظ التعميم");
      setEdit(null); await load();
    } catch (e) {
      if (!committed && uploaded.length) await supabase.storage.from("circulars").remove(uploaded);
      toast.error(`${committed ? "حُفظ التعميم، لكن تعذّر تحديث المستلمين؛ أعد الحفظ" : "تعذر الحفظ"}: ${(e as Error).message}`);
    } finally { setBusy(false); }
  }

  async function del(c: Circular) {
    if (!confirm(`حذف التعميم «${c.title}»؟ سيبقى سجل التوقيعات محفوظًا.`)) return;
    const { error } = await supabase.from("circulars").delete().eq("id", c.id);
    if (error) { toast.error("تعذر الحذف"); return; }
    { const ps = [c.file_path, ...(((c as any).attachments ?? []) as { path: string }[]).map((a) => a.path)].filter(Boolean); if (ps.length) await supabase.storage.from("circulars").remove(ps); }
    toast.success("تم الحذف"); void load();
  }

  const catsOf = (c: Circular) => {
    const out = new Set<string>();
    if (c.audience === "all") return out.add("all"), out;
    for (const r of recs.filter((x) => x.circular_id === c.id)) {
      const k = r.person_kind || "";
      if (k.includes("وكيل")) out.add("deputy");
      if (k.includes("رائد")) out.add("activity");
      if (/(موجه|مرشد)(?!\s*(ال)?صحي)/.test(k)) out.add("counselor");
      if (/موجه\s*(ال)?صحي/.test(k)) out.add("health");
      if (/أمن\s*و?(ال)?سلامة/.test(k)) out.add("safety");
      if (/نقل/.test(k)) out.add("transport");
      if (/سفير/.test(k)) out.add("ambassador");
      if (/وعي/.test(k)) out.add("awareness");
      const general = k !== "معلم" && !k.includes("وكيل") && !k.includes("رائد") && !/(موجه|مرشد)(?!\s*(ال)?صحي)/.test(k) && !/موجه\s*(ال)?صحي/.test(k) && !/أمن\s*و?(ال)?سلامة/.test(k) && !/نقل/.test(k) && !/سفير/.test(k) && !/وعي/.test(k);
      if (general) out.add("admin");
    }
    return out;
  };
  const CATS = [["any", "كل التعاميم"], ["all", "التعاميم للكل"], ["deputy", "تعاميم الوكيل"], ["activity", "تعاميم رائد النشاط"], ["counselor", "تعاميم الموجه الطلابي"], ["health", "تعاميم الموجه الصحي"], ["safety", "تعاميم الأمن والسلامة"], ["transport", "تعاميم النقل المدرسي"], ["ambassador", "تعاميم سفير الثقافة المؤسسية"], ["awareness", "تعاميم الوعي الفكري"], ["admin", "تعاميم الإداريين"]] as const;
  const [cat, setCat] = useState<string>("any");
  const shown = list.filter((c) => (!q || c.title.includes(q)) && (cat === "any" || catsOf(c).has(cat)));
  const filteredPeople = useMemo(() => people, [people]);

  return (
    <div dir="rtl" className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:px-8">
          <Link to="/dashboard" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold hover:text-gold" aria-label="الرئيسية"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">الرئيسية / <span className="font-medium text-foreground">التعاميم والاستبانات</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
        <div className="mb-8 flex flex-wrap items-center gap-4">
          <div className="ds-glyph"><IconEvidence className="h-6 w-6" /></div>
          <div className="flex-1"><h1 className="font-display text-3xl">التعاميم والاستبانات</h1><p className="mt-1 text-sm text-muted-foreground">{isAdmin ? "رفع التعاميم وتحديد المستلمين ومتابعة التوقيع وإدارة الاستبانات" : "التعاميم الموجهة إليك — قم بالتوقيع"}</p></div>
          {isAdmin && <button onClick={() => setEdit({ audience: "all", circular_date: new Date().toISOString().slice(0, 10), selected: [] })} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground hover:opacity-90"><Plus className="h-4 w-4" />تعميم جديد</button>}
        </div>
        {isAdmin && <FunctionGrid label="التعاميم والخطابات والاستبانات" className="mb-5">{([["circ", "التعاميم"], ["letters", "الخطابات"], ["surveys", "الاستبانات"]] as const).map(([k, t]) => <FunctionCard key={k} onClick={() => setTab(k)} active={tab === k}>{t}</FunctionCard>)}</FunctionGrid>}
        {tab === "circ" && <>
        <div className="mb-4 flex flex-wrap gap-2">{CATS.map(([k, t]) => <button key={k} onClick={() => setCat(k)} className={`rounded-full border px-4 py-1.5 text-sm font-bold ${cat === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:border-gold"}`}>{t} ({k === "any" ? list.length : list.filter((c) => catsOf(c).has(k)).length})</button>)}</div>
        <div className="relative mb-4 max-w-sm"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بعنوان التعميم" className="w-full rounded-lg border border-border bg-card py-2 pe-3 ps-3 pr-9 text-sm" /></div>

        <div className="grid gap-3">
          {shown.length === 0 && <div className="rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground">لا توجد تعاميم</div>}
          {shown.map((c) => {
            const rs = recs.filter((r) => r.circular_id === c.id);
            const done = rs.filter((r) => statusOf(evs.filter((e) => e.circular_id === c.id), r.user_id).done).length;
            const mine = statusOf(evs.filter((e) => e.circular_id === c.id), user.id);
            return (
              <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4">
                <FileText className="h-8 w-8 shrink-0 text-gold" />
                <Link to="/circulars/$id" params={{ id: c.id }} className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-bold"><span>{c.title}</span>{c.internal_letter && <span className="shrink-0 rounded-md border border-destructive/60 bg-destructive/5 px-2 py-0.5 text-[10px] font-extrabold text-destructive">تعميم داخلي</span>}</div>
                  <div className="text-xs text-muted-foreground">{fmtNo(c.circular_ref ?? c.circular_no) && `رقم ${fmtNo(c.circular_ref ?? c.circular_no)} · `}{new Date(c.circular_date).toLocaleDateString("ar-SA")} {isAdmin && `· ${rs.length} مستلم`}</div>
                </Link>
                {isAdmin ? <>
                  <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">{done} / {rs.length} وقّع</span>
                  <button title="نسخ الرابط" onClick={() => { void navigator.clipboard.writeText(shareUrl(c.id)); toast.success("تم نسخ الرابط"); }} className="rounded-lg border border-border p-2 hover:border-gold"><Copy className="h-4 w-4" /></button>
                  <a title="واتساب" href={whatsappUrl(c.title, c.id)} target="_blank" rel="noreferrer" className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-bold hover:border-gold">واتساب</a>
                  <button title="تعديل" onClick={() => setEdit({ ...c, selected: rs.map((r) => r.user_id) })} className="rounded-lg border border-border p-2 hover:border-gold"><Pencil className="h-4 w-4" /></button>
                  <button title="حذف" onClick={() => void del(c)} className="rounded-lg border border-border p-2 text-destructive hover:border-destructive"><Trash2 className="h-4 w-4" /></button>
                </> : <span className={`rounded-full px-3 py-1 text-xs font-bold ${mine.signed ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}>{mine.signed ? "وقّع" : "لم يوقّع"}</span>}
              </div>
            );
          })}
        </div>
        </>}
        {isAdmin && tab === "surveys" && <SurveysPage embedded />}
        {isAdmin && tab === "letters" && <>
          {letterLink && <label className="mb-4 block text-sm font-bold">رابط الخطاب<input readOnly dir="ltr" value={letterLink} onFocus={(e) => e.target.select()} className="mt-2 w-full rounded-md border border-border bg-card p-3 font-normal" /></label>}
          <CircularLetters sharedIds={list.map((c) => c.id)} onSend={(file, title, date, letterId) => { setSharingLetter(letterId); setEdit({ id: letterId, audience: "all", title, circular_date: date, selected: [], file }); }} />
        </>}
      </main>

      {edit && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4" onClick={() => { if (!busy) { setEdit(null); setSharingLetter(null); } }}>
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between"><h2 className="font-display text-xl">{sharingLetter ? "مستلمو رابط الخطاب" : edit.id ? "تعديل التعميم" : "تعميم جديد"}</h2><Button variant="ghost" size="icon" aria-label="إغلاق" onClick={() => { setEdit(null); setSharingLetter(null); }}><X className="h-5 w-5" /></Button></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm sm:col-span-2">العنوان<input value={edit.title ?? ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
              <label className="text-sm">{sharingLetter ? "رقم الخطاب" : "رقم التعميم"}<input inputMode="numeric" value={edit.circular_ref ?? (edit.circular_no == null ? "" : String(edit.circular_no))} onChange={(e) => { const v = e.target.value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g, ""); setEdit({ ...edit, circular_ref: v || null, circular_no: null }); }} placeholder={sharingLetter ? "اكتب رقم الخطاب" : "اكتب رقم التعميم"} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
              <label className="text-sm">التاريخ<input type="date" value={edit.circular_date ?? ""} onChange={(e) => setEdit({ ...edit, circular_date: e.target.value })} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
              {!sharingLetter && <label className="text-sm sm:col-span-2">نص التعميم الرسمي (كتابة يدوية)<textarea rows={6} value={edit.content ?? ""} onChange={(e) => setEdit({ ...edit, content: e.target.value })} className="mt-2 w-full resize-y rounded-lg border border-border bg-background px-3 py-2 leading-7" /></label>}
              {sharingLetter ? <div className="text-sm sm:col-span-2 text-primary">ملف الخطاب جاهز للإرسال</div> : <label className="text-sm sm:col-span-2">ملف PDF الرئيسي (اختياري مع النص) {edit.file_name && <span className="text-xs text-muted-foreground">(الحالي: {edit.file_name})</span>}<input type="file" accept="application/pdf" onChange={(e) => setEdit({ ...edit, file: e.target.files?.[0] ?? null })} className="mt-1 w-full text-sm" /></label>}
              {!sharingLetter && <div className="text-sm sm:col-span-2">المرفقات — عدة ملفات PDF أو صور (١٠ ميجابايت لكل ملف)
                <input aria-label="مرفقات التعميم" type="file" multiple accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx,.ppt,.pptx" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; setEdit({ ...edit, newFiles: [...(edit.newFiles ?? []), ...fs] }); }} className="mt-1 w-full text-sm" />
                <ul className="mt-2 grid gap-1">
                  {(edit.attachments ?? []).map((a) => <li key={a.path} className="flex min-w-0 items-center justify-between gap-2 rounded border border-border px-2 py-1 text-xs"><span className="break-all">{a.name}</span><Button variant="ghost" size="icon" aria-label={`حذف ${a.name}`} className="shrink-0 text-destructive" disabled={busy} onClick={() => setEdit({ ...edit, attachments: (edit.attachments ?? []).filter((x) => x.path !== a.path), removedAtts: [...(edit.removedAtts ?? []), a.path] })}><X className="h-4 w-4" /></Button></li>)}
                  {(edit.newFiles ?? []).map((f, i) => <li key={i} className="flex min-w-0 items-center justify-between gap-2 rounded border border-dashed border-border px-2 py-1 text-xs"><span className="break-all">{f.name} (جديد)</span><Button variant="ghost" size="icon" aria-label={`إزالة ${f.name}`} className="shrink-0 text-destructive" disabled={busy} onClick={() => setEdit({ ...edit, newFiles: (edit.newFiles ?? []).filter((_, j) => j !== i) })}><X className="h-4 w-4" /></Button></li>)}
                </ul>
              </div>}
            </div>
            <div className="mt-4 flex gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" checked={edit.audience === "all"} onChange={() => setEdit({ ...edit, audience: "all" })} />الجميع ({people.length})</label>
              <label className="flex items-center gap-2"><input type="radio" checked={edit.audience !== "all"} onChange={() => setEdit({ ...edit, audience: "selected" })} />مستلمون محددون</label>
            </div>
            {edit.audience !== "all" && (
              <div className="mt-3 rounded-lg border border-border p-3">
                <div className="mb-2 flex justify-between text-xs"><span>المحدد: {edit.selected?.length ?? 0}</span><span className="flex gap-3"><button onClick={() => setEdit({ ...edit, selected: people.map((p) => p.user_id) })} className="text-primary">تحديد الكل</button><button onClick={() => setEdit({ ...edit, selected: [] })} className="text-muted-foreground">إلغاء</button></span></div>
                <div className="grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2">
                  {filteredPeople.map((p) => (
                    <label key={p.user_id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted">
                      <input type="checkbox" checked={edit.selected?.includes(p.user_id) ?? false} onChange={(e) => setEdit({ ...edit, selected: e.target.checked ? [...(edit.selected ?? []), p.user_id] : (edit.selected ?? []).filter((x) => x !== p.user_id) })} />
                      <span>{p.name}</span><span className="text-xs text-muted-foreground">{p.kind}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            {!peopleReady && <p className="mt-3 text-xs text-muted-foreground">جارٍ تحميل جميع المستلمين…</p>}
            <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => { setEdit(null); setSharingLetter(null); }}>إلغاء</Button><Button disabled={busy || !peopleReady} onClick={() => void save()}>{busy ? "جارٍ الحفظ…" : sharingLetter ? "حفظ ونسخ الرابط" : "حفظ"}</Button></div>
          </div>
        </div>
      )}
    </div>
  );
}
