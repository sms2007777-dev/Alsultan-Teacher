import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, BookOpen, Database, Stethoscope, FilePlus2, Library, Printer } from "lucide-react";
import { FunctionCard, FunctionGrid } from "@/components/function-navigation";
import { LearningOutcomes } from "@/components/learning-outcomes";
import { DiagnosticTests } from "@/components/diagnostic-tests";
import { TextbookLessons } from "@/components/textbook-lessons";
import { QuestionBank } from "@/components/question-bank";
import { DiagnosticDiagnosis } from "@/components/diagnostic-diagnosis";
import { DiagnosticFiles } from "@/components/diagnostic-files";

export const Route = createFileRoute("/_authenticated/teacher-work_/diagnostics")({
  head: () => ({ meta: [
    { title: "الاختبارات التشخيصية ونواتج التعلم | منصة السلطان المدرسية" },
    { name: "description", content: "نواتج التعلم ودروس الكتب والاختبارات التشخيصية وبنك الأسئلة المشترك لكل معلمي المادة." },
    { property: "og:title", content: "الاختبارات التشخيصية ونواتج التعلم | منصة السلطان المدرسية" },
    { property: "og:description", content: "نواتج التعلم والاختبارات التشخيصية وبنك الأسئلة." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Diagnostics,
});

function Diagnostics() {
  const [tab, setTab] = useState("");
  return <main dir="rtl" className="mx-auto min-h-screen max-w-6xl bg-background px-5 pb-16 pt-6 sm:px-8">
    <div className="mb-5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
      <Link to="/teacher-work" aria-label="العودة إلى أعمال المعلم" className="inline-flex size-10 items-center justify-center rounded-lg border border-border bg-card"><ArrowRight className="size-5" /></Link>
      <div className="min-w-0"><h1 className="font-display text-2xl font-bold sm:text-3xl">الاختبارات التشخيصية ونواتج التعلم</h1><p className="mt-1 text-sm text-muted-foreground">أعمال المعلم</p></div>
    </div>
    <FunctionGrid label="وظائف الاختبارات التشخيصية ونواتج التعلم" className="mb-5">
      <FunctionCard active={tab === "outcomes"} icon={BookOpen} axis="التعليم" onClick={() => setTab("outcomes")}>قائمة نواتج التعلم</FunctionCard>
      <FunctionCard active={tab === "lessons"} icon={Library} axis="التعليم" onClick={() => setTab("lessons")}>دروس الكتب</FunctionCard>
      <FunctionCard active={tab === "tests"} icon={FilePlus2} axis="التعليم" onClick={() => setTab("tests")}>إنشاء اختبار</FunctionCard>
      <FunctionCard active={tab === "bank"} icon={Database} axis="التعليم" onClick={() => setTab("bank")}>بنك الأسئلة</FunctionCard>
      <FunctionCard active={tab === "diagnosis"} icon={Stethoscope} axis="التعليم" onClick={() => setTab("diagnosis")}>التشخيص</FunctionCard>
      <FunctionCard active={tab === "files"} icon={Printer} axis="التعليم" onClick={() => setTab("files")}>ملفات الطباعة</FunctionCard>
    </FunctionGrid>
    {tab === "outcomes" && <LearningOutcomes />}
    {tab === "lessons" && <TextbookLessons />}
    {tab === "tests" && <DiagnosticTests />}
    {tab === "bank" && <QuestionBank />}
    {tab === "files" && <DiagnosticFiles />}
    {tab === "diagnosis" && <DiagnosticDiagnosis onOpenTests={() => setTab("tests")} />}
  </main>;
}
