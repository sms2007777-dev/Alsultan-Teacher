import moeLogo from "@/assets/moe-official-logo.png";
import { STUDENT_LEVEL_OFFICIAL_NOTE, STUDENT_LEVEL_REMEDIAL_NOTE, type StudentLevelCard, type StudentLevelScope } from "@/lib/student-level";

const number = new Intl.NumberFormat("ar-SA", { maximumFractionDigits: 2 });
function periodCell(item: { score: number | null; max: number } | null | undefined, emptyLabel: string) {
  if (!item) return emptyLabel;
  return item.score === null ? "غير مرصودة" : `${number.format(item.score)} / ${number.format(item.max)}`;
}
function levelClass(level: string) {
  if (level === "ممتاز") return "bg-success/10 text-success border-success/30";
  if (level === "جيد جدًا") return "bg-primary/10 text-primary border-primary/30";
  if (level === "جيد") return "bg-gold-soft text-gold border-gold/40";
  if (level === "مقبول") return "bg-warning/10 text-warning border-warning/30";
  if (level === "دون حد النجاح") return "bg-destructive/10 text-destructive border-destructive/30";
  return "bg-muted text-muted-foreground border-border";
}

export function StudentLevelDocument({ card, scope, schoolName, dept }: { card: StudentLevelCard; scope: StudentLevelScope; schoolName: string; dept: string }) {
  return <article className="student-level-print overflow-hidden rounded-[var(--radius-card)] border border-border bg-card text-card-foreground shadow-brand" dir="rtl">
    <style>{`
      @media print{@page{size:A4 portrait;margin:10mm}body{background:var(--print-paper)!important}.student-level-no-print,.public-brand-header{display:none!important}.student-level-print{border:0!important;border-radius:0!important;box-shadow:none!important;max-width:none!important;background:var(--print-paper)!important;color:var(--print-ink)!important}.student-level-print section{break-inside:avoid}.student-level-print tr{break-inside:avoid}.student-level-print .student-level-body{padding:0!important}.student-level-print{zoom:.88}}
      .student-level-header{background:var(--print-paper);color:var(--royal-700);-webkit-print-color-adjust:exact;print-color-adjust:exact}
      @media(max-width:640px){.student-level-moe{height:64px!important}.student-level-school{font-size:9px!important}.student-level-table{font-size:11px!important}}
    `}</style>
    <header className="student-level-header border-b-2 border-gold px-4 py-4 sm:px-7">
      <div className="flex items-center justify-center gap-4 sm:gap-7">
        <img src={moeLogo} alt="شعار وزارة التعليم" className="student-level-moe h-20 w-auto max-w-40 object-contain" />
        <span className="w-px self-stretch bg-border" />
        <div className="student-level-school text-xs font-bold leading-6 text-primary">
          <p>المملكة العربية السعودية</p><p>وزارة التعليم</p><p>{dept}</p><p>{schoolName}</p>
        </div>
      </div>
      <h2 className="mt-3 text-center text-xl font-black text-primary sm:text-2xl">بطاقة مستوى الطالب</h2>
      <p className="mt-1 text-center text-xs text-muted-foreground">{scope.label}</p>
    </header>
    <div className="student-level-body space-y-5 p-4 sm:p-7">
      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border text-sm sm:grid-cols-4">
        <div className="col-span-2 bg-card p-3 sm:col-span-2"><p className="text-xs text-muted-foreground">اسم الطالب</p><strong className="mt-1 block break-words text-base text-primary">{card.name}</strong></div>
        <div className="bg-card p-3"><p className="text-xs text-muted-foreground">رقم الطالب</p><strong className="mt-1 block tracking-wider" dir="ltr">{card.studentNumber}</strong></div>
        <div className="bg-card p-3"><p className="text-xs text-muted-foreground">الصف والفصل</p><strong className="mt-1 block">{card.grade}</strong></div>
      </section>
      <section>
        <h3 className="mb-2 text-sm font-extrabold text-primary">المواد والدرجات المرصودة</h3>
        <div className="overflow-x-auto rounded-xl border border-border">
          {scope.kind === "periodic" ? (
            <table className="student-level-table w-full border-collapse text-center text-sm">
              <thead><tr className="bg-primary text-primary-foreground"><th className="p-2.5 text-start">المادة</th><th className="p-2.5">الفترة الأولى</th><th className="p-2.5">الفترة الثانية</th><th className="p-2.5">معدل الفترات</th></tr></thead>
              <tbody>{scope.subjects.map(s => <tr key={s.subject} className="border-t border-border"><td className="p-2.5 text-start font-bold">{s.subject}</td><td className="p-2.5">{periodCell(s.p1, "—")}</td><td className="p-2.5">{periodCell(s.p2, "بانتظار الرصد")}</td><td className="p-2.5 font-bold text-primary">{s.periodAverage == null || s.periodAverageMax == null ? "—" : `${number.format(s.periodAverage)} / ${number.format(s.periodAverageMax)}`}</td></tr>)}</tbody>
              <tfoot><tr className="border-t-2 border-primary bg-primary/5 font-extrabold text-primary"><td className="p-2.5 text-start">المجموع / المعدل</td><td className="p-2.5">{scope.p1Summary && scope.p1Summary.totalMax > 0 ? `${number.format(scope.p1Summary.total)} / ${number.format(scope.p1Summary.totalMax)}` : "—"}</td><td className="p-2.5">{scope.p2Summary && scope.p2Summary.totalMax > 0 ? `${number.format(scope.p2Summary.total)} / ${number.format(scope.p2Summary.totalMax)}` : "—"}</td><td className="p-2.5">{scope.periodAverageTotal === null || scope.periodAverageMax === null ? "—" : `${number.format(scope.periodAverageTotal)} / ${number.format(scope.periodAverageMax)}`}</td></tr></tfoot>
            </table>
          ) : (
            <table className="student-level-table w-full border-collapse text-center text-sm">
              <thead><tr className="bg-primary text-primary-foreground"><th className="p-2.5 text-start">المادة</th><th className="p-2.5">درجة الطالب</th><th className="p-2.5">النهاية الكبرى</th><th className="p-2.5">النسبة</th></tr></thead>
              <tbody>{scope.subjects.map(s => <tr key={s.subject} className="border-t border-border"><td className="p-2.5 text-start font-bold">{s.subject}</td><td className="p-2.5">{s.score === null ? "غير مرصودة" : number.format(s.score)}</td><td className="p-2.5">{number.format(s.max)}</td><td className="p-2.5">{s.score === null ? "—" : `${number.format(Math.round(s.score / s.max * 1000) / 10)}٪`}</td></tr>)}</tbody>
              <tfoot><tr className="border-t-2 border-primary bg-primary/5 font-extrabold text-primary"><td className="p-2.5 text-start">المجموع الكلي</td><td className="p-2.5">{number.format(scope.total)}</td><td className="p-2.5">{number.format(scope.totalMax)}</td><td className="p-2.5">{scope.percentage === null ? "غير مكتمل" : `${number.format(scope.percentage)}٪`}</td></tr></tfoot>
            </table>
          )}
        </div>
      </section>
      {scope.kind === "periodic" ? (
        <section className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-primary">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-bold">مجموع معدل الفترات</span>
            <strong className="text-lg">{scope.periodAverage === null ? "بانتظار استكمال الفترة الثانية" : `${number.format(scope.periodAverageTotal ?? 0)} من ${number.format(scope.periodAverageMax ?? 0)} (${number.format(scope.periodAverage)}٪)`}</strong>
          </div>
          {scope.periodAverage !== null && (
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-background/70" role="meter" aria-label="نسبة مجموع معدل الفترات" aria-valuemin={0} aria-valuemax={100} aria-valuenow={scope.periodAverage}><div className="h-full rounded-full bg-current transition-all" style={{ width: `${Math.max(0, Math.min(100, scope.periodAverage))}%` }} /></div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">معدل الفترات لكل مادة = (درجة الفترة الأولى + درجة الفترة الثانية) ÷ ٢ بالنهاية الكبرى للمادة نفسها (٦٠ أو ١٠٠)، مواد ٦٠ يُضاف إليها الاختبار النهائي من ٤٠ لاحقًا؛ مواد ١٠٠ لا اختبار نهائي لها ومتوسط الفترتين هو نتيجتها النهائية.</p>
        </section>
      ) : (
        <section className={`rounded-xl border p-4 ${levelClass(scope.level)}`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-bold">مستوى التحصيل الدراسي</span><strong className="text-lg">{scope.level}</strong></div>
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-background/70" role="meter" aria-label="النسبة الإجمالية" aria-valuemin={0} aria-valuemax={100} aria-valuenow={scope.percentage ?? 0}><div className="h-full rounded-full bg-current transition-all" style={{ width: `${Math.max(0, Math.min(100, scope.percentage ?? 0))}%` }} /></div>
          <p className="mt-2 text-xs">النسبة الإجمالية = مجموع درجات الطالب ÷ مجموع النهايات الكبرى × ١٠٠.</p>
        </section>
      )}
      {scope.remedialSubjects.length > 0 && <section className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-warning">
        <h3 className="font-extrabold">متابعة الخطة العلاجية — {scope.remedialSubjects.join("، ")}</h3>
        <p className="mt-2 text-sm leading-7 text-foreground">{STUDENT_LEVEL_REMEDIAL_NOTE}</p>
      </section>}
      {scope.warnings.map(w => <p key={w} role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{w}</p>)}
      <footer className="border-t border-border pt-3 text-xs leading-6 text-muted-foreground"><strong className="text-foreground">تنبيه: </strong>{STUDENT_LEVEL_OFFICIAL_NOTE}</footer>
    </div>
  </article>;
}
