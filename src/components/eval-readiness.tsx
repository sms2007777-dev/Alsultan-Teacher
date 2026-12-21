import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FolderArchive, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { deliverFile } from '@/lib/circulars';
import { printPageWithOptions } from '@/lib/print';
import { buildReadiness, readinessIndexCsv, readinessSafeName, readinessSize, readinessZipEntries, READINESS_ALL, type ReadinessAsg, type ReadinessEv, type ReadinessNode, type ReadinessReq } from '@/lib/eval-readiness';

const PRINT_CSS = `@page{size:A4 portrait;margin:12mm 11mm 16mm}.er-doc{direction:rtl;color:var(--print-ink);background:var(--print-paper);font-size:10pt;line-height:1.6}.er-doc h2{font-size:17pt;font-weight:800;text-align:center;margin:10px 0 2px;color:var(--royal-700)}.er-doc h3{font-size:13pt;font-weight:800;margin:16px 0 6px;padding:5px 8px;background:var(--royal-100);color:var(--royal-700);break-after:avoid}.er-doc h4{font-size:11pt;font-weight:800;margin:10px 0 4px;break-after:avoid}.er-doc table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:9pt;margin-bottom:6px}.er-doc th,.er-doc td{border:1px solid var(--print-rule);padding:4px 5px;text-align:right;vertical-align:top;overflow-wrap:anywhere}.er-doc th{background:var(--royal-100);font-weight:800}.er-doc td.n,.er-doc th.n{text-align:center;width:13%}.er-doc tr{break-inside:avoid}.er-doc thead{display:table-header-group}.er-doc ol{margin:0;padding-inline-start:16px;list-style:decimal}.er-doc .er-sub{text-align:center;font-size:10pt;margin-bottom:8px}.er-doc .er-note{font-size:8.5pt;margin:6px 0}.er-doc .er-ind{border:1px solid var(--print-rule);margin-bottom:6px;break-inside:avoid}.er-doc .er-ind>div{padding:4px 7px}.er-doc .er-ind>div:first-child{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;background:var(--royal-100);font-weight:800}.er-doc .er-sign{display:flex;justify-content:space-between;margin-top:26px;break-inside:avoid}`;
const ar = (n: number) => n.toLocaleString('ar-SA');

type Props = { nodes: ReadinessNode[]; reqs: ReadinessReq[]; asg: ReadinessAsg[]; evs: ReadinessEv[]; principal: string };

/** ملف الجاهزية: تقرير A4 شامل وملف مضغوط بالشواهد المعتمدة الحالية فقط، للتقويم كله أو لمجال واحد. */
export function EvalReadiness({ nodes, reqs, asg, evs, principal }: Props) {
  const [scope, setScope] = useState(READINESS_ALL);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [ready, setReady] = useState<{ blob: Blob; name: string; key: string } | null>(null);
  const printRef = useRef<HTMLDivElement>(null);
  const run = useRef(0);
  const whole = useMemo(() => buildReadiness(nodes, reqs, asg, evs), [nodes, reqs, asg, evs]);
  const data = useMemo(() => (scope === READINESS_ALL ? whole : buildReadiness(nodes, reqs, asg, evs, scope)), [whole, nodes, reqs, asg, evs, scope]);
  const entries = useMemo(() => readinessZipEntries(data), [data]);
  const key = `${scope}|${entries.map((e) => e.path).join('|')}`;
  // أي تغيير في النطاق أو الاعتمادات أو الشواهد يلغي الملف المجهّز حتى لا يُنزَّل ملف قديم.
  useEffect(() => { run.current += 1; setReady(null); setBusy(false); setDone(0); }, [key]);
  const scopeTitle = scope === READINESS_ALL ? 'التقويم كله' : data.domains[0]?.title ?? '';

  const prepare = async () => {
    const mine = ++run.current;
    setBusy(true); setDone(0); setReady(null);
    let current = '';
    try {
      const paths = [...new Set(entries.map((e) => e.path))];
      const urls = new Map<string, string>();
      for (let i = 0; i < paths.length; i += 100) {
        const { data: signed, error } = await supabase.storage.from('external-eval').createSignedUrls(paths.slice(i, i + 100), 3600);
        if (error) throw error;
        for (const s of signed ?? []) if (s.path && s.signedUrl && !s.error) urls.set(s.path, s.signedUrl);
      }
      const { downloadZip } = await import('client-zip');
      const files = async function* () {
        yield { name: 'فهرس الشواهد المعتمدة.csv', lastModified: new Date(), input: readinessIndexCsv(entries) };
        let n = 0;
        for (const e of entries) {
          if (mine !== run.current) throw new Error('cancelled');
          current = e.file.file_name;
          const url = urls.get(e.path);
          if (!url) throw new Error('missing');
          const res = await fetch(url);
          if (!res.ok || !res.body) throw new Error('missing');
          yield { name: e.name, lastModified: new Date(e.file.date), input: res };
          n += 1; setDone(n);
        }
      };
      const blob = await downloadZip(files()).blob();
      if (mine !== run.current) return;
      setReady({ blob: new Blob([blob], { type: 'application/zip' }), name: `${readinessSafeName(`ملف الجاهزية - ${scopeTitle}`, 80)}.zip`, key });
      toast.success('جُهّز الملف المضغوط؛ اضغط «تنزيل الملف المضغوط»');
    } catch {
      if (mine !== run.current) return;
      // لا يُسلَّم ملف ناقص: فشل أي شاهد يلغي الملف كله.
      toast.error(current ? `تعذر تحميل الشاهد «${current}»؛ لم يُنشأ الملف المضغوط. أعد المحاولة.` : 'تعذر تجهيز الملف المضغوط؛ أعد المحاولة.');
    } finally { if (mine === run.current) setBusy(false); }
  };

  return <section aria-label="ملف الجاهزية" className="mb-4 rounded-2xl border border-border bg-card p-4 sm:p-5" dir="rtl">
    <h3 className="flex items-center gap-2 font-display text-lg font-bold"><FolderArchive className="size-5 text-primary" />ملف الجاهزية</h3>
    <p className="mt-1 text-xs leading-6 text-muted-foreground">تقرير شامل على A4 بنسب كل مجال ومعيار ومؤشر ومسؤوليه وشواهده المعتمدة، وملف مضغوط بالشواهد المعتمدة مرتبة في مجلدات: المجال ثم المعيار ثم المؤشر. الشاهد المعتمد هو الشاهد الحالي لمتطلب حالته «معتمد»؛ لا يدخل أي شاهد مسحوب أو نسخة سابقة.</p>
    <label className="mt-3 block text-sm font-bold">نطاق الملف
      <select aria-label="نطاق ملف الجاهزية" value={scope} onChange={(e) => setScope(e.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal sm:max-w-md">
        <option value={READINESS_ALL}>التقويم كله</option>
        {whole.domains.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
      </select>
    </label>
    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
      {([['المتطلبات', ar(data.rates.total), 'readiness-total'], ['التغطية بالشواهد', `${ar(data.rates.coverage)}٪`, 'readiness-coverage'], ['نسبة الاعتماد', `${ar(data.rates.approval)}٪`, 'readiness-approval'], ['الشواهد المعتمدة', ar(data.files), 'readiness-files']] as const).map(([label, value, id]) => <div key={id} className="rounded-xl border border-border p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd data-testid={id} className="mt-1 text-xl font-extrabold tabular-nums">{value}</dd></div>)}
    </dl>
    <div className="mt-3 flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => setPreview(true)}><Printer className="size-4" />معاينة تقرير الجاهزية</Button>
      {ready && ready.key === key
        ? <Button onClick={() => void deliverFile(ready.blob, ready.name).catch(() => toast.error('تعذر تنزيل الملف المضغوط'))}><Download className="size-4" />تنزيل الملف المضغوط ({readinessSize(ready.blob.size)})</Button>
        : <Button disabled={busy || !entries.length} onClick={() => void prepare()}><FolderArchive className="size-4" />{busy ? `جارٍ التجهيز ${ar(done)} من ${ar(entries.length)}` : 'تجهيز الشواهد المعتمدة في ملف مضغوط'}</Button>}
    </div>
    <p role="status" className="mt-2 text-xs leading-6 text-muted-foreground">{entries.length ? `${ar(entries.length)} ملفًا بحجم ${readinessSize(data.bytes)} تقريبًا، ومعها فهرس بأسماء الملفات. للحجم الكبير على الجوال نزّل كل مجال وحده.` : 'لا توجد شواهد معتمدة ضمن هذا النطاق بعد؛ يدخل الشاهد في الملف المضغوط بعد اعتماد متطلبه.'}</p>

    {preview && <div role="dialog" aria-modal="true" aria-label="معاينة تقرير الجاهزية" className="fixed inset-0 z-[100] overflow-auto bg-background p-4">
      <div className="mb-4 flex flex-wrap gap-2"><Button variant="outline" onClick={() => setPreview(false)}>إغلاق معاينة الجاهزية</Button><Button onClick={() => { if (printRef.current) void printPageWithOptions({ source: printRef.current, printCss: PRINT_CSS }).catch(() => toast.error('تعذر تجهيز الطباعة')); }}><Printer className="size-4" />طباعة تقرير الجاهزية / حفظ PDF</Button></div>
      <style>{PRINT_CSS}</style>
      <div className="overflow-auto"><div ref={printRef} className="er-doc mx-auto w-[188mm] p-4">
        <PrintHeader />
        <h2>ملف الجاهزية للتقويم الخارجي — ١٤٤٨هـ</h2>
        <p className="er-sub">{scopeTitle} · تاريخ الإصدار {new Date().toLocaleDateString('ar-SA-u-ca-islamic')}</p>
        <table aria-label="ملخص المجالات"><thead><tr><th>المجال</th><th className="n">المتطلبات</th><th className="n">التغطية بالشواهد</th><th className="n">نسبة الاعتماد</th><th className="n">الشواهد المعتمدة</th></tr></thead>
          <tbody>{data.domains.map((d) => <tr key={d.id}><td>{d.title}</td><td className="n">{ar(d.rates.total)}</td><td className="n">{ar(d.rates.coverage)}٪</td><td className="n">{ar(d.rates.approval)}٪</td><td className="n">{ar(d.files)}</td></tr>)}
            <tr><th>الإجمالي</th><th className="n">{ar(data.rates.total)}</th><th className="n">{ar(data.rates.coverage)}٪</th><th className="n">{ar(data.rates.approval)}٪</th><th className="n">{ar(data.files)}</th></tr></tbody></table>
        <p className="er-note">التغطية بالشواهد: متطلبات لها شاهد حالي واحد على الأقل. نسبة الاعتماد: المتطلبات المعتمدة من الإجمالي. الشواهد المعتمدة: الشواهد الحالية للمتطلبات المعتمدة، دون المسحوب والنسخ السابقة.</p>
        {data.domains.map((d) => <section key={d.id} data-testid={`readiness-domain-${d.id}`}>
          <h3>{d.title} — التغطية {ar(d.rates.coverage)}٪ · الاعتماد {ar(d.rates.approval)}٪</h3>
          {d.standards.map((s) => <div key={s.id}>
            <h4>{s.title.startsWith('متطلبات') ? s.title : `المعيار ${s.title}`} — المتطلبات {ar(s.rates.total)} · التغطية {ar(s.rates.coverage)}٪ · الاعتماد {ar(s.rates.approval)}٪</h4>
            {s.indicators.map((i) => <div key={i.id} className="er-ind" data-testid={`readiness-indicator-${i.id}`}>
              <div><span>{i.title.startsWith('متطلبات') ? i.title : `المؤشر ${i.title}`}</span><span>المتطلبات {ar(i.rates.total)} · التغطية {ar(i.rates.coverage)}٪ · الاعتماد {ar(i.rates.approval)}٪</span></div>
              <div><b>المسؤولون: </b>{i.responsible.length ? i.responsible.join('، ') : 'لا يوجد مسؤول مسند'}</div>
              <div><b>الشواهد المعتمدة ({ar(i.files.length)}): </b>{i.files.length ? <ol>{i.files.map((f) => <li key={f.path}>{f.file_name} — {f.requirement}{f.uploader ? ` (رفعه ${f.uploader})` : ''}</li>)}</ol> : 'لا توجد شواهد معتمدة بعد'}</div>
            </div>)}
          </div>)}
        </section>)}
        {!data.domains.length && <p>لا توجد متطلبات ضمن هذا النطاق.</p>}
        <div className="er-sign"><div>مسؤول المتابعة<br /><br />التوقيع: ..................</div><div>مدير المدرسة<br />{principal}<br />التوقيع: ..................</div></div>
      </div></div>
    </div>}
  </section>;
}
