import type { Plan, PStudent } from '@/components/results-plans';
import { officialGoalRows, officialOf } from '@/lib/remedial-official';
import { usePlanApproval } from '@/components/remedial-official-editor';
import { RemedialPeriodProgress } from '@/components/remedial-period-progress';
import { gradeSectionLabel } from '@/lib/grade-order';
import { successGrade, successSection } from '@/lib/student-success';
import { periodLabel, type PeriodKey } from '@/lib/results-progress';

export function RemedialOfficialDoc({ p, students, max, info, analysisId, currentPeriod }: {
  p: Plan; students: PStudent[]; max: number; info: { teacher: string; principal: string; subject: string; grade: string };
  analysisId?: string | undefined; currentPeriod?: string | undefined;
}) {
  const o = officialOf(p);
  const a = usePlanApproval(analysisId, p);
  const period = currentPeriod === 'p1' || currentPeriod === 'p2' || currentPeriod === 'final' ? currentPeriod : undefined;
  const student = students.find(s => s.n === p.students[0]);
  const current = period ? { period, analysisId: analysisId ?? '', score: student?.score ?? null, max } : undefined;
  const tbl = 'w-full table-fixed border-collapse text-[11px] [&_td]:border [&_td]:border-border [&_td]:p-2 [&_td]:whitespace-pre-wrap [&_td]:break-words [&_th]:border [&_th]:border-border [&_th]:bg-primary [&_th]:p-2 [&_th]:text-primary-foreground [&_tr]:break-inside-avoid';
  const heading = (n: string, t: string) => <h3 className="mb-2 mt-4 flex break-after-avoid items-center gap-2 border-b border-gold pb-1 font-extrabold text-primary"><span className="rounded bg-primary px-2 py-1 text-xs text-primary-foreground">{n}</span>{t}</h3>;
  const table = (headers: string[], rows: string[][]) => <table className={tbl}><thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{(rows.length ? rows : [headers.map(() => '—')]).map((r, i) => <tr key={i} className="even:bg-muted/40">{r.map((c, j) => <td key={j}>{c || '—'}</td>)}</tr>)}</tbody></table>;
  const goals = officialGoalRows(o);
  const actions = [
    ...o.steps.map(s => ({ action: s.action, owner: s.owner, date: s.date ?? '', status: s.status ?? '', note: [s.note, s.duration ? `المدة المحفوظة: ${s.duration}` : ''].filter(Boolean).join(' · ') })),
    ...o.weekly.map(w => ({ action: w.work, owner: '', date: w.date ?? '', status: w.status ?? '', note: [w.week ? `الأسبوع المحفوظ: ${w.week}` : '', w.notes].filter(Boolean).join(' · ') })),
  ];
  const followups = (p.periodFollowups ?? []).filter(f => f.actions || f.notes || f.entries.length);
  const decision = p.closureDecision || p.periodFollowups?.at(-1)?.decision || o.decision;
  return <div dir="rtl" className="text-right text-[12px]">
    <table className={tbl}><tbody><tr><td className="bg-muted font-bold">اسم الطالب</td><td>{p.students.join('، ')}</td><td className="bg-muted font-bold">الصف / الفصل</td><td>{gradeSectionLabel(successGrade(info.grade), successSection(student?.c ?? ''))}</td><td className="bg-muted font-bold">المادة</td><td>{info.subject}</td></tr></tbody></table>
    {p.continuedFromPeriod && <p className="mt-2 rounded border border-primary/30 bg-primary/5 p-2 font-bold text-primary">خطة مستمرة من {periodLabel(p.continuedFromPeriod as PeriodKey)} — التشخيص والأهداف الأصلية محفوظة دون إعادة كتابتها.</p>}

    {heading('أولًا', 'التشخيص')}
    {table(['مصادر التشخيص', 'الدرجة من التحليل', 'أسباب الضعف'], [[o.sources.join('، '), student?.score === null || student?.score === undefined ? 'غير مرصودة' : `${student.score} من ${max}`, o.causes]])}
    {o.diagnosis && <p className="mt-2 whitespace-pre-wrap rounded border border-border bg-muted/40 p-2"><b>ملاحظات تشخيصية محفوظة من النموذج السابق (للقراءة): </b>{o.diagnosis}</p>}

    {heading('ثانيًا', 'المهارات والأهداف')}
    {table(['المهارة', 'المستوى الحالي', 'المستوى المستهدف', 'المستوى بعد الخطة'], goals.map(g => [g.skill, g.current, g.target, g.after ?? '']))}

    {heading('ثالثًا', 'الإجراءات والمتابعة')}
    <RemedialPeriodProgress plan={p} {...(current ? { current } : {})} compact />
    <div className="mt-2">{table(['الإجراء', 'المسؤول', 'التاريخ', 'الحالة', 'ملاحظة'], actions.map(r => [r.action, r.owner, r.date, r.status || 'لم يُحدد', r.note]))}</div>
    {followups.map(f => <div key={f.period} className="mt-3 break-inside-avoid rounded border border-border p-2"><b className="text-primary">متابعة {periodLabel(f.period)}</b><p className="mt-1 whitespace-pre-wrap"><b>الإجراءات المنفذة: </b>{f.actions || '—'}</p><p className="mt-1 whitespace-pre-wrap"><b>الملاحظات: </b>{f.notes || '—'}</p>{f.entries.length > 0 && <div className="mt-2">{table(['الإجراء', 'المسؤول', 'التاريخ', 'الحالة', 'ملاحظة'], f.entries.map(r => [r.action, r.owner, r.date ?? '', r.status ?? 'لم يُحدد', r.note ?? '']))}</div>}{f.decision && <p className="mt-2 font-bold text-success">القرار: {f.decision}</p>}</div>)}

    {heading('رابعًا', 'القرار والاعتماد')}
    <div className="grid grid-cols-2 gap-2"><p className="border border-border p-2"><b>القرار: </b>{decision || 'لم يُحدد'}</p><p className="border border-border p-2"><b>الإجراء التالي: </b>{o.next || 'لم يُحدد'}</p></div>
    <p className="mt-2 whitespace-pre-wrap border border-border bg-muted/40 p-2"><b>التوصيات: </b>{o.recommendations || p.notes || '—'}</p>
    <div className="break-inside-avoid">{table(['تاريخ التقييم', 'معلم المادة', 'الموجه الطلابي', 'مدير المدرسة'], [[o.evaluationDate, a?.teacher_name || info.teacher, o.counselor, info.principal], ['', a ? `اعتمد إلكترونيًا ${new Date(a.approved_at).toLocaleDateString('ar-SA')}` : 'التوقيع: ................', 'التوقيع: ................', 'التوقيع: ................']])}{a?.signature && <div className="mt-2 flex items-center gap-3 border border-border p-2"><b>توقيع معلم المادة ({a.teacher_name}):</b><img src={a.signature} alt="توقيع معلم المادة" className="h-14 w-40 object-contain" /></div>}</div>
  </div>;
}
