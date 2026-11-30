import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { createPortal } from 'react-dom';
import { ArrowRight, Download, FileCheck2, Lock, Printer } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SignaturePad } from "@/components/signature-pad";
import { Button } from "@/components/ui/button";
import { PdfPages } from "@/components/pdf-pages";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { appreciation } from "@/lib/appreciation";
import { type CEvent, type Circular, type Recipient, deliverFile, exportCsv, fmtDT, fmtNo, shortName, statusOf } from "@/lib/circulars";

export const Route = createFileRoute("/_authenticated/circulars_/$id")({
  head: () => ({
    meta: [
      { title: "تعميم | منصة السلطان المدرسية" },
      { name: "description", content: "الإقرار والتوقيع الإلكتروني قبل فتح ملف التعميم." },
      { property: "og:title", content: "تعميم | منصة السلطان المدرسية" },
      { property: "og:description", content: "وقّع إلكترونيًا على التعميم." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CircularView,
});

function CircularView() {
  const { id } = Route.useParams();
  const { isAdmin, user } = Route.useRouteContext();
  const [c, setC] = useState<Circular | null>(null);
  const [me, setMe] = useState<Recipient | null>(null);
  const [recs, setRecs] = useState<Recipient[]>([]);
  const [evs, setEvs] = useState<CEvent[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [agree, setAgree] = useState(false);
  const [sig, setSig] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [useSaved, setUseSaved] = useState(false);
  const [save, setSave] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pdf, setPdf] = useState<string | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [opened, setOpened] = useState(false);
  const [printingContent, setPrintingContent] = useState(false);
  const [atts, setAtts] = useState<{ url: string; blob: Blob; name: string; mime: string }[]>([]);
  const visited = useRef(false);

  async function load() {
    const [a, r, e] = await Promise.all([
      supabase.from("circulars").select("*").eq("id", id).maybeSingle(),
      supabase.from("circular_recipients").select("*").eq("circular_id", id).order("person_name"),
      supabase.from("circular_events").select("id,circular_id,user_id,actor_name,event,created_at,signature,verify_code").eq("circular_id", id).order("created_at").limit(20000),
    ]);
    setC(a.data as Circular | null);
    const rs = (r.data ?? []) as Recipient[];
    setRecs(rs); setMe(rs.find((x) => x.user_id === user.id) ?? null);
    setEvs((e.data ?? []) as CEvent[]); setLoaded(true);
    return rs.find((x) => x.user_id === user.id);
  }
  useEffect(() => {
    void load().then((mine) => {
      if (mine && !visited.current) { visited.current = true; void supabase.rpc("circular_log", { _id: id, _event: "link_visit" }); }
    });
  }, [id]);
  useEffect(() => { void supabase.from("user_signatures").select("signature").eq("user_id", user.id).maybeSingle().then(({ data }) => { if (data) { setSaved(data.signature); setUseSaved(true); } }); }, [user.id]);
  useEffect(() => () => { if (pdf) URL.revokeObjectURL(pdf); }, [pdf]);
  useEffect(() => () => { atts.forEach((a) => URL.revokeObjectURL(a.url)); }, [atts]);

  const mine = statusOf(evs, user.id);

  async function sign() {
    if (!agree) { toast.error("يجب تأكيد الإقرار أولًا"); return; }
    const image = useSaved ? saved : sig;
    if (!image) { toast.error("ارسم توقيعك أولًا"); return; }
    setBusy(true);
    const { error } = await supabase.rpc("circular_sign", { _id: id, _signature: image, _save: !useSaved && save });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`تم تسجيل توقيعك، ${appreciation("circular_signature")}`); await load();
  }

  async function toggleSigned(r: Recipient, on: boolean) {
    if (!window.confirm(on ? `تسجيل «وقّع» لـ ${r.person_name} (توقيع يدوي ورقي)؟` : `إلغاء التوقيع اليدوي لـ ${r.person_name}؟`)) return;
    const { error } = await supabase.rpc("circular_mark_signed" as never, { _id: id, _user: r.user_id, _on: on } as never);
    if (error) { toast.error(error.message); return; }
    toast.success(on ? "تم تسجيل التوقيع" : "أُلغي التوقيع اليدوي"); await load();
  }

  async function getPdf(): Promise<Blob> {
    if (!c) throw new Error("التعميم غير موجود");
    const { data, error } = await supabase.storage.from("circulars").download(c.file_path);
    if (error || !data) throw new Error("تعذر تحميل الملف");
    const head = new Uint8Array(await data.slice(0, 5).arrayBuffer());
    if (String.fromCharCode(...head) !== "%PDF-") throw new Error("الملف تالف أو ليس PDF");
    return new Blob([data], { type: "application/pdf" });
  }

  async function openFile() {
    if (!c) return;
    setBusy(true);
    try {
      if (c.file_path) {
        const blob = await getPdf();
        setPdfBlob(blob);
        setPdf(URL.createObjectURL(blob));
      }
      const list: { url: string; blob: Blob; name: string; mime: string }[] = [];
      for (const a of c.attachments ?? []) {
        const r = await supabase.storage.from("circulars").download(a.path);
        if (r.data) { const b = new Blob([r.data], { type: a.mime || r.data.type }); list.push({ url: URL.createObjectURL(b), blob: b, name: a.name, mime: a.mime || r.data.type }); }
        else toast.error(`تعذّر تحميل المرفق «${a.name}»؛ أعد فتح التعميم للمحاولة`);
      }
      setAtts(list);
      setOpened(true);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  async function downloadPdf() {
    if (!c) return;
    try {
      const blob = pdfBlob ?? (await getPdf());
      await deliverFile(blob, c.file_name || `تعميم-${c.id.slice(0, 8)}.pdf`);
    } catch (e) { toast.error((e as Error).message); }
  }

  if (!loaded) return <div dir="rtl" className="grid min-h-screen place-items-center text-muted-foreground">جارٍ التحميل…</div>;
  if (!c) return <div dir="rtl" className="grid min-h-screen place-items-center gap-3 text-center"><div><p className="mb-3 font-bold">هذا التعميم غير متاح لك أو حُذف.</p><Link to="/circulars" className="text-primary underline">العودة للتعاميم</Link></div></div>;

  const rows = recs.map((r) => ({ r, s: statusOf(evs, r.user_id) }));
  const done = rows.filter((x) => x.s.done).length;

  return (
    <div dir="rtl" className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5 sm:px-8">
          <Link to="/circulars" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary hover:border-gold" aria-label="التعاميم والاستبانات"><ArrowRight className="h-5 w-5" /></Link>
          <div className="truncate text-sm text-muted-foreground">التعاميم والاستبانات / <span className="font-medium text-foreground">{c.title}</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 pb-16 pt-8 sm:px-8 print:hidden">
        <h1 className="font-display text-2xl sm:text-3xl">{c.title}</h1>
        {c.internal_letter && <div className="mt-3 inline-flex w-fit items-center rounded-lg border-2 border-destructive/70 bg-destructive/5 px-4 py-1.5 text-sm font-extrabold tracking-wide text-destructive">تعميم داخلي</div>}
        <p className="mt-1 text-sm font-bold text-gold">رقم التعميم: {fmtNo(c.circular_ref ?? c.circular_no) || "—"}</p>
        <p className="mt-1 text-sm text-muted-foreground">تاريخ التعميم: {new Date(c.circular_date).toLocaleDateString("ar-SA")}</p>

        {me && (
          <section className="mt-6 rounded-2xl border border-border bg-card p-5">
            {!mine.signed ? (<>
              <div className="mb-3 flex items-center gap-2 font-bold"><Lock className="h-5 w-5 text-gold" />التعميم ومرفقاته مقفلة حتى الإقرار والتوقيع</div>
              <label className="flex items-start gap-2 text-sm leading-7"><input type="checkbox" className="mt-2" checked={agree} onChange={(e) => setAgree(e.target.checked)} />أقرّ أنا <b className="mx-1">{me.person_name}</b> باستلام هذا التعميم والاطلاع على ما ورد فيه والالتزام بتنفيذه.</label>
              <div className="mt-4">
                {saved && <div className="mb-3 flex flex-wrap gap-2 text-sm">
                  <button type="button" onClick={() => setUseSaved(true)} className={`rounded-lg border px-3 py-1.5 ${useSaved ? "border-gold bg-gold/10 font-bold" : "border-border"}`}>توقيعي المعتمد</button>
                  <button type="button" onClick={() => setUseSaved(false)} className={`rounded-lg border px-3 py-1.5 ${!useSaved ? "border-gold bg-gold/10 font-bold" : "border-border"}`}>رسم توقيع جديد</button>
                </div>}
                {useSaved && saved ? <div className="grid h-44 place-items-center rounded-xl border-2 border-gold bg-background"><img src={saved} alt="توقيعي المعتمد" className="max-h-36" /></div>
                  : <><SignaturePad onChange={setSig} />
                    <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />حفظ هذا التوقيع كتوقيعي المعتمد للتعاميم القادمة</label></>}
              </div>
              <button disabled={busy || !agree || !(useSaved ? saved : sig)} onClick={() => void sign()} className="mt-4 rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50">اعتماد التوقيع والإقرار</button>
            </>) : (<>
              <SignStamp e={mine.signed} name={me.person_name} />
              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm"><FileCheck2 className="h-5 w-5 text-primary" />وقّعت بتاريخ {fmtDT(mine.signed.created_at)}</div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button disabled={busy} onClick={() => void openFile()}>{busy ? "جارٍ الفتح…" : "فتح التعميم ومرفقاته"}</Button>
                {c.file_path && <Button variant="outline" disabled={busy} onClick={() => void downloadPdf()}><Download className="h-4 w-4" />تحميل التعميم PDF</Button>}
              </div>
            </>)}
          </section>
        )}
        {!me && isAdmin && <div className="mt-4 flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={() => void openFile()}>معاينة التعميم (المشرف)</Button>{c.file_path && <Button variant="outline" disabled={busy} onClick={() => void downloadPdf()}><Download className="h-4 w-4" />تحميل التعميم PDF</Button>}</div>}
        {opened && c.content?.trim() && <section className="mt-6 border-y border-border py-6"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-xl">نص التعميم الرسمي</h2><Button variant="outline" onClick={() => { setPrintingContent(true); setTimeout(() => { void printPage().finally(() => setPrintingContent(false)); }, 100); }}><Printer />طباعة التعميم / PDF</Button></div><p className="whitespace-pre-wrap break-words text-sm leading-8">{c.content}</p></section>}
        {pdf && <PdfPages url={pdf} title="ملف التعميم" stamp={c.internal_letter && !c.letter_stamp ? "تعميم داخلي" : undefined} />}
        {opened && atts.length > 0 && <div className="mt-6"><h3 className="mb-3 font-bold">المرفقات ({atts.length})</h3><div className="grid gap-4">{atts.map((a, i) => <div key={i}><div className="mb-1 flex items-center justify-between gap-2 text-sm"><span className="min-w-0 break-all font-medium">{a.name}</span><Button variant="outline" size="sm" onClick={() => void deliverFile(a.blob, a.name)} className="shrink-0"><Download className="h-3.5 w-3.5" />تحميل</Button></div>{a.mime.startsWith("image/") ? <figure className="rounded-xl border border-border bg-card p-2"><img src={a.url} alt={a.name} className="mx-auto max-h-[80vh] rounded" /></figure> : a.mime === "application/pdf" ? <PdfPages url={a.url} title={a.name} /> : null}</div>)}</div></div>}

        {rows.some((x) => !x.s.done) && <UnsignedBoard rows={rows} isAdmin={!!isAdmin} total={recs.length} done={done} onSign={async (list) => {
          if (!window.confirm(`تسجيل التوقيع اليدوي لـ ${list.length} ${list.length === 1 ? "مستلم" : "مستلمين"}؟`)) return;
          let ok = 0;
          for (const r of list) {
            const { error } = await supabase.rpc("circular_mark_signed" as never, { _id: id, _user: r.user_id, _on: true } as never);
            if (!error) ok++;
          }
          ok === list.length ? toast.success(`✨ تم إدراج ${ok} في سجل التوقيع`) : toast.error(`سُجّل ${ok} من ${list.length}؛ أعد المحاولة للبقية`);
          await load();
        }} />}
        {isAdmin && (
          <section className="mt-8">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="flex-1 font-display text-xl">سجل المتابعة</h2>
              <button onClick={() => printPage()} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm"><Printer className="h-4 w-4" />طباعة</button>
              <button onClick={() => exportCsv(`متابعة-${c.title}`, [["الاسم", "الصفة", "الحالة", "وقت التوقيع"], ...rows.map(({ r, s }) => [r.person_name, r.person_kind, s.done ? "وقّع" : "لم يوقّع", fmtDT(s.signed?.created_at)])])} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm"><Download className="h-4 w-4" />تصدير Excel</button>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[["المستلمون", recs.length], ["وقّع", done], ["لم يوقّع", recs.length - done]].map(([l, v]) => (
                <div key={l} className="rounded-xl border border-border bg-card p-4 text-center"><div className="text-2xl font-extrabold text-primary">{v}</div><div className="text-xs text-muted-foreground">{l}</div></div>
              ))}
            </div>
            <Table rows={rows} onToggle={(r, on) => void toggleSigned(r, on)} />
          </section>
        )}
      </main>

      {printingContent && createPortal(<div className="circular-content-print" dir="rtl" data-school-stamp-target>
        <style>{`@media print{@page{size:A4 portrait;margin:12mm}body>*:not(.circular-content-print):not(#sultan-print-footer){display:none!important}.circular-content-print{display:block!important;background:var(--print-paper);color:var(--print-ink)}.circular-content-print p{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12pt;line-height:1.9}}`}</style>
        <PrintHeader title={c.title} />
        <p>رقم التعميم: {fmtNo(c.circular_ref ?? c.circular_no) || '—'} — تاريخ التعميم: {c.circular_date}</p>
        <p>{c.content}</p>
      </div>, document.body)}
      {isAdmin && !printingContent && (
        <div className="hidden print:block circ-print" data-school-stamp-target dir="rtl">
          <PrintHeader title={`سجل توقيعات تعميم: ${c.title}${fmtNo(c.circular_ref ?? c.circular_no) ? ` — رقم التعميم: ${fmtNo(c.circular_ref ?? c.circular_no)}` : ""}`} />
          <p className="my-2 text-sm">المستلمون: {recs.length} — وقّع: {done} — لم يوقّع: {recs.length - done}</p>
          <Table rows={rows} />
        </div>
      )}
      <style>{`@media print { @page { size: A4 portrait; margin: 12mm; } body { background: var(--print-paper); } .circ-print table { font-size: 11px; } }`}</style>
    </div>
  );
}

function Table({ rows, onToggle }: { rows: { r: Recipient; s: ReturnType<typeof statusOf> }[]; onToggle?: (r: Recipient, on: boolean) => void }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full border-collapse text-sm">
        <thead className="bg-muted"><tr>{["م", "الاسم", "الصفة", "الحالة", "التوقيع", "وقت التوقيع"].map((h) => <th key={h} className="border border-border px-2 py-2 text-right">{h}</th>)}</tr></thead>
        <tbody>{rows.map(({ r, s }, i) => {
          const paper = s.signed?.verify_code === "PAPER";
          return (
          <tr key={r.id}>
            <td className="border border-border px-2 py-1.5">{i + 1}</td>
            <td className="border border-border px-2 py-1.5 font-bold">{r.person_name}</td>
            <td className="border border-border px-2 py-1.5">{r.person_kind}</td>
            <td className={`border border-border px-2 py-1.5 font-bold ${s.done ? "text-primary" : "text-destructive"}`}>
              {onToggle && (!s.done || paper) ? <button type="button" onClick={() => onToggle(r, !s.done)} className="underline decoration-dotted print:no-underline">{s.done ? "وقّع" : "لم يوقّع"}</button> : s.done ? "وقّع" : "لم يوقّع"}
            </td>
            <td className="border border-border px-2 py-1">{paper ? <span className="text-xs font-bold">توقيع يدوي ورقي</span> : s.signed?.signature ? <img src={s.signed.signature} alt={`توقيع ${r.person_name}`} className="h-10 max-w-[120px] object-contain" /> : "—"}{s.signed?.verify_code && !paper && <div className="text-[10px] text-muted-foreground">ت-{s.signed.verify_code}</div>}</td>
            <td className="border border-border px-2 py-1.5">{fmtDT(s.signed?.created_at)}</td>
          </tr>
        ); })}</tbody>
      </table>
    </div>
  );
}

function UnsignedBoard({ rows, isAdmin, total, done, onSign }: { rows: { r: Recipient; s: ReturnType<typeof statusOf> }[]; isAdmin: boolean; total: number; done: number; onSign: (list: Recipient[]) => Promise<void> }) {
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const pending = rows.filter((x) => !x.s.done).map((x) => x.r);
  const shown = pending.filter((r) => !q.trim() || r.person_name.includes(q.trim()));
  const pct = total ? Math.round((done / total) * 100) : 0;
  const toggle = (id: string) => setPick((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOn = shown.length > 0 && shown.every((r) => pick.has(r.id));
  const chosen = pending.filter((r) => pick.has(r.id));
  return (
    <section className="mt-8 overflow-hidden rounded-2xl border border-gold/40 bg-gradient-to-br from-card via-card to-gold/5 shadow-sm">
      <div className="flex flex-wrap items-center gap-4 border-b border-border/60 p-5">
        <div className="relative grid h-16 w-16 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(var(--gold) ${pct * 3.6}deg, var(--muted) 0)` }}>
          <div className="grid h-12 w-12 place-items-center rounded-full bg-card text-sm font-extrabold text-primary">{pct}٪</div>
        </div>
        <div className="flex-1">
          <h2 className="font-display text-lg">لم يوقّعوا بعد <span className="mr-1 rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-bold text-destructive">{pending.length}</span></h2>
          <p className="text-xs text-muted-foreground">وقّع {done} من {total}{isAdmin ? " — اختر الأسماء التي وقّعت يدويًا لإدراجها مباشرة في سجل التوقيع" : ""}</p>
        </div>
        {pending.length > 6 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن اسم…" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm sm:w-56" />}
      </div>
      <div className="flex flex-wrap gap-2 p-5">
        {shown.map((r) => {
          const on = pick.has(r.id);
          return isAdmin
            ? <button key={r.id} type="button" onClick={() => toggle(r.id)} aria-pressed={on} className={`group inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-all duration-200 hover:-translate-y-0.5 ${on ? "border-gold bg-gold/15 text-foreground shadow-md" : "border-border bg-background hover:border-gold/60"}`}>
                <span className={`grid h-5 w-5 place-items-center rounded-full border text-[11px] transition ${on ? "border-gold bg-gold text-primary-foreground" : "border-border"}`}>{on ? "✓" : ""}</span>{shortName(r.person_name)}
              </button>
            : <div key={r.id} className="rounded-full border border-border bg-background px-3.5 py-1.5 text-sm font-medium">{shortName(r.person_name)}</div>;
        })}
        {!shown.length && <p className="text-sm text-muted-foreground">لا يوجد اسم مطابق.</p>}
      </div>
      {isAdmin && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-border/60 bg-card/95 px-5 py-3 backdrop-blur">
          <button type="button" onClick={() => setPick((p) => { const n = new Set(p); shown.forEach((r) => allOn ? n.delete(r.id) : n.add(r.id)); return n; })} className="rounded-lg border border-border px-3 py-2 text-sm">{allOn ? "إلغاء التحديد" : "تحديد الكل"}</button>
          <span className="flex-1 text-xs text-muted-foreground">{chosen.length ? `المحدد: ${chosen.length}` : "لم تحدد أحدًا"}</span>
          <button type="button" disabled={!chosen.length || busy} onClick={async () => { setBusy(true); await onSign(chosen); setPick(new Set()); setBusy(false); }} className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground shadow transition hover:shadow-lg disabled:opacity-50">{busy ? "جارٍ الإدراج…" : "✍️ إدراج في سجل التوقيع"}</button>
        </div>
      )}
    </section>
  );
}

function SignStamp({ e, name }: { e: CEvent; name: string }) {
  const hijri = new Date(e.created_at).toLocaleString("ar-SA-u-ca-islamic-umalqura", { dateStyle: "long", timeStyle: "short" });
  return (
    <div className="inline-flex items-center gap-4 rounded-xl border-2 border-gold bg-background px-4 py-3">
      {e.signature && <img src={e.signature} alt="توقيعي" className="h-16 max-w-[160px] object-contain" />}
      <div className="text-xs leading-6"><div className="font-bold text-primary">ختم التوقيع</div><div>{name}</div><div className="text-muted-foreground">{hijri}</div>{e.verify_code && <div className="font-mono">ت-{e.verify_code}</div>}</div>
    </div>
  );
}
