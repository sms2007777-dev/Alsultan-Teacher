import type { ParentFollowup } from '@/lib/parent-followup';
import moeLogo from '@/assets/moe-official-logo.png';
export function ParentFollowupDoc({ value:s, qr }: { value:ParentFollowup;qr?:string }) {
 const o=s.official,m=s.measurement;
 const heading=(n:string,title:string)=><h2 className="mt-6 mb-3 border-b border-gold pb-2 text-base font-extrabold text-primary">{n} · {title}</h2>;
 const table=(headers:string[],rows:string[][])=><div className="overflow-x-auto"><table className="w-full border-collapse text-sm [&_th]:border [&_th]:border-border [&_th]:bg-primary [&_th]:p-2 [&_th]:text-primary-foreground [&_td]:border [&_td]:border-border [&_td]:p-2 [&_td]:whitespace-pre-wrap [&_tr]:break-inside-avoid"><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{(rows.length?rows:[headers.map(()=>'لم يُسجل بعد')]).map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v||'—'}</td>)}</tr>)}</tbody></table></div>;
 return <article dir="rtl" className="bg-card text-card-foreground p-5 sm:p-8 [overflow-wrap:anywhere]">
  <header className="flex items-center justify-between gap-3 border-b-4 border-gold pb-4"><div><p className="text-xs text-muted-foreground">المملكة العربية السعودية · وزارة التعليم</p><p className="mt-2 font-bold text-primary">{s.school}</p></div><img src={moeLogo} alt="وزارة التعليم" className="h-16 w-auto max-w-32 object-contain"/></header>
  <h1 className="mt-5 text-center text-xl font-extrabold text-primary">متابعة الخطة العلاجية</h1><p className="mt-2 text-center text-sm text-muted-foreground">{s.title}</p>
  {heading('أولًا','البيانات الأولية')}{table(['الطالب','الصف / الفصل','المادة'],[[s.student,`${s.grade} / ${m.section||'الكل'}`,s.subject]])}
  {heading('ثانيًا','المهارات المستهدفة والتشخيص')}<p className="whitespace-pre-wrap">{o.diagnosis||s.draft.goal}</p><p className="mt-2 text-xs text-muted-foreground">مصادر التشخيص: {o.sources.join('، ')||'لم تُحدد'}</p>
  {heading('ثالثًا','الأهداف العلاجية')}{table(['المهارة المستهدفة','المستوى الحالي','المستوى المستهدف'],o.goals.map(g=>[g.skill,g.current,g.target]))}
  {heading('رابعًا','الإجراءات والمسؤوليات')}{table(['الإجراء','المسؤول','المدة'],o.steps.map(g=>[g.action,g.owner,g.duration]))}
  {heading('خامسًا','المتابعة الأسبوعية')}{table(['الأسبوع / التاريخ','الإجراءات المنفذة','الحالة','مؤشر التقدم'],o.weekly.map(g=>[[g.week,g.date].filter(Boolean).join(' · '),g.work,g.status||'لم يُحدد',g.notes]))}
  <div className="mt-4 border-s-4 border-gold ps-3"><h3 className="font-bold text-primary">دور الأسرة هذا الأسبوع</h3><ol className="mt-2 list-inside list-decimal space-y-2">{s.draft.tasks.map((v,i)=><li key={i}>{v}</li>)}</ol></div>
  {heading('سادسًا','الدرجات الفعلية والتقييم البعدي')}{table(['الاختبار','الدرجة الفعلية','التاريخ'],[[m.beforeLabel||'اختبار البداية',m.before===null?'غير متاح':`${m.before} من ${m.beforeMax}`,m.beforeDate],[m.afterLabel||'أحدث اختبار',m.after===null?'بانتظار اختبار آخر':`${m.after} من ${m.afterMax}`,m.afterDate]])}
  {m.delta!==null&&<p className="mt-3 font-bold text-primary">{m.delta>0?'تحسن':m.delta<0?'تراجع':'ثبات'} {Math.abs(m.delta)} نقطة مئوية</p>}
  {o.evaluations.length>0&&table(['المؤشر','قبل الخطة','بعد الخطة'],o.evaluations.map(e=>[e.indicator,e.before,e.after]))}
  <p className="mt-3"><b>القرار: </b>{o.decision||'لم يُحدد'} · <b>الإجراء التالي: </b>{o.next||'لم يُحدد'}</p><p className="mt-3 whitespace-pre-wrap">{o.recommendations}</p>
  {heading('سابعًا','اعتماد معلم المادة')}<div className="flex flex-wrap items-center justify-between gap-4"><div><p className="font-bold text-primary">{s.approval.teacher_name}</p><p className="text-xs text-muted-foreground">{new Date(s.approval.approved_at).toLocaleDateString('ar-SA')}</p><img src={s.approval.signature} alt="توقيع معلم المادة" className="h-16 max-w-48 object-contain"/></div>{qr&&<img src={qr} alt="رمز QR لرابط متابعة الخطة" className="size-28"/>}</div>
  <p className="mt-5 border-t border-border pt-3 font-bold text-primary">{s.draft.encouragement}</p><p className="mt-2 text-xs text-muted-foreground">نسخة المتابعة المعتمدة بتاريخ {new Date(s.issuedAt).toLocaleDateString('ar-SA')} · خاصة بولي أمر الطالب</p>
 </article>;
}