import type { Plan, PStudent } from '@/components/results-plans';
import { officialOf } from '@/lib/remedial-official';
import { usePlanApproval } from '@/components/remedial-official-editor';
import { gradeSectionLabel } from '@/lib/grade-order';
import { successGrade, successSection } from '@/lib/student-success';

export function RemedialOfficialDoc({ p, students, max, info, analysisId }: { p: Plan; students: PStudent[]; max: number; info: { teacher: string; principal: string; subject: string; grade: string }; analysisId?: string | undefined }) {
  const o = officialOf(p);
  const a = usePlanApproval(analysisId, p);
  const tbl = 'w-full table-fixed border-collapse text-[11px] [&_td]:border [&_td]:border-border [&_td]:p-2 [&_td]:whitespace-pre-wrap [&_td]:break-words [&_th]:border [&_th]:border-border [&_th]:bg-primary [&_th]:p-2 [&_th]:text-primary-foreground [&_tr]:break-inside-avoid';
  const heading = (n: string, t: string) => <h3 className="mb-2 mt-4 flex break-after-avoid items-center gap-2 border-b border-gold pb-1 font-extrabold text-primary"><span className="rounded bg-primary px-2 py-1 text-xs text-primary-foreground">{n}</span>{t}</h3>;
  const table = (headers: string[], rows: string[][]) => <table className={tbl}><thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{(rows.length ? rows : [headers.map(() => '—')]).map((r,i) => <tr key={i} className="even:bg-muted/40">{r.map((c,j) => <td key={j}>{c || '—'}</td>)}</tr>)}</tbody></table>;
  return <div dir="rtl" className="text-right text-[12px]">
    {heading('أولًا','البيانات الأولية')}{table(['اسم الطالب','الصف / الفصل','المادة'],p.students.map(n => [n,gradeSectionLabel(successGrade(info.grade),successSection(students.find(s => s.n===n)?.c ?? '')),info.subject]))}
    {heading('ثانيًا','تشخيص مستوى التحصيل وأسباب الضعف')}{table(['مصادر التشخيص','المهارات أو الموضوعات غير المتقنة'],[[o.sources.join('، '),o.diagnosis || p.skills]])}
    <p className="mt-2 rounded border border-border bg-muted/40 p-2"><b>نتيجة التقويم القبلي: </b>{o.baseline || 'لم تُدخل'}<br/><b>الأسباب بعد التحقق: </b>{o.causes || 'لم تُحدد'}</p>
    {heading('ثالثًا','الأهداف العلاجية القابلة للقياس')}{table(['المهارة المستهدفة','المستوى الحالي','المستوى المستهدف'],o.goals.map(g => [g.skill,g.current,g.target]))}
    {heading('رابعًا','الإجراءات العلاجية والمسؤوليات')}{table(['م','الإجراء','المسؤول','المدة'],o.steps.map((s,i) => [String(i+1),s.action,s.owner,s.duration]))}
    {!o.steps.length && <p className="mt-2 whitespace-pre-wrap">{p.activities}</p>}
    <div className="break-inside-avoid">{heading('خامسًا','سجل المتابعة الأسبوعية')}{table(['الأسبوع / التاريخ','ما نُفّذ من إجراءات','الحالة','مؤشر التقدم / الملاحظات'],o.weekly.map(w => [[w.week,w.date].filter(Boolean).join(' · '),w.work,w.status||'لم يُحدد',w.notes]))}</div>
    {p.sessions.length>0 && table(['التاريخ','الجلسة المنفذة','الحضور'],p.sessions.map(s => [s.date,s.topic,`${p.students.length-s.absent.length} / ${p.students.length}`]))}
    {heading('سادسًا','التقييم البعدي والقرار')}{table(['المؤشر','قبل الخطة','بعد الخطة'],o.evaluations.map(e => [e.indicator,e.before,e.after]))}
    {table(['اسم الطالب',`الدرجة قبل (من ${max})`,'إعادة القياس'],p.students.map(n => [n,String(students.find(s => s.n===n)?.score ?? '—'),String(p.post[n] ?? '—')]))}
    <div className="mt-2 grid grid-cols-2 gap-2"><p className="border border-border p-2"><b>القرار: </b>{o.decision || 'لم يُحدد'}</p><p className="border border-border p-2"><b>الإجراء التالي: </b>{o.next || 'لم يُحدد'}</p></div>
    <p className="mt-2 whitespace-pre-wrap border border-border bg-muted/40 p-2"><b>التوصيات: </b>{o.recommendations || p.notes || '—'}</p>
    <div className="break-inside-avoid">{heading('سابعًا','التوثيق والاعتماد')}{table(['تاريخ التقييم','معلم المادة','الموجه الطلابي','مدير المدرسة'],[[o.evaluationDate,a?.teacher_name || info.teacher,o.counselor,info.principal],['',a ? `اعتمد إلكترونيًا ${new Date(a.approved_at).toLocaleDateString('ar-SA')}` : 'التوقيع: ................','التوقيع: ................','التوقيع: ................']])}{a?.signature && <div className="mt-2 flex items-center gap-3 border border-border p-2"><b>توقيع معلم المادة ({a.teacher_name}):</b><img src={a.signature} alt="توقيع معلم المادة" className="h-14 w-40 object-contain" /></div>}</div>
  </div>;
}