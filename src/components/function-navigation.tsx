import { Children, createContext, isValidElement, useContext, useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Archive, Bell, BookOpen, CalendarDays, ChartNoAxesCombined, ClipboardCheck, ClipboardList, Clock, FileCheck, FileText, FolderOpen, GraduationCap, LayoutDashboard, ListChecks, Mail, Scale, Settings, ShieldCheck, Sparkles, Star, UserCheck, UserRound, Users, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AxisIcon } from "@/components/axis-icon";
import { cn } from "@/lib/utils";
import type { ComponentProps } from "react";
import { ServiceTile, ServiceTileContent } from "@/components/record-presentation";

function textOf(children: ReactNode): string {
  return Children.toArray(children).map((child) => {
    if (typeof child === "string" || typeof child === "number") return String(child);
    if (isValidElement<{ children?: ReactNode }>(child)) return textOf(child.props.children);
    return "";
  }).join(" ");
}

const icons: readonly [RegExp, LucideIcon][] = [
  [/أرشيف|السجلات السابقة/, Archive], [/إشعار|تنبيه/, Bell], [/الغياب|غياب/, UserRound],
  [/تأخر|توقيت/, Clock], [/حضور|حضوري|الدوام/, UserCheck], [/حسم|عدالة|مساءل/, Scale],
  [/تقارير|تقرير|خطاب|نموذج|نماذج/, FileText], [/تعاميم|رسائل/, Mail],
  [/إحصاء|نسب|تحليل|نتائج|مؤشر/, ChartNoAxesCombined], [/ذكي|اقتراح|توليد/, Sparkles],
  [/إنجاز|تكريم|شهاد|تميز/, Star], [/ملف|مجلد|مرفق/, FolderOpen],
  [/جدول|تقويم|أسبوع|مناوبة/, CalendarDays], [/تعلم|منهج|مواد|مادة|استراتيجي/, BookOpen],
  [/تدريب|دورات|نمو مهني/, GraduationCap], [/إعداد|ضبط/, Settings],
  [/لجان|لجنة|إشراف|اعتماد/, ShieldCheck], [/معلمين|منسوب|موظف|ملاحظ|منتظر/, Users],
  [/متابعة|مهام|مسؤوليات/, ListChecks], [/شواهد|تقييم|أداء/, FileCheck],
  [/خطة|خطط|استمارة/, ClipboardList], [/لوحة|رئيسية/, LayoutDashboard],
];

const EnterContext = createContext<((label: string) => void) | null>(null);

function hasTabs(children: ReactNode): boolean {
  return Children.toArray(children).some((c) => isValidElement<{ active?: boolean; children?: ReactNode }>(c) && (c.props.active !== undefined || hasTabs(c.props.children)));
}

/** Presentation only: callers retain their original values, access checks and handlers.
 * Tab-style grids (cards with `active`) behave as an entry screen: following sibling content stays hidden until a card is opened, then a back bar replaces the grid. */
export function FunctionGrid({ children, label, className }: { children: ReactNode; label: string; className?: string }) {
  const [entered, setEntered] = useState<string | null>(null);
  const tabs = hasTabs(children);
  if (!tabs) return <nav aria-label={label} className={cn("function-grid", className)}>{children}</nav>;
  return (
    <>
      <nav aria-label={label} data-entered={entered ? "true" : "false"} hidden={!!entered} className={cn("function-grid function-grid-entry", className)}>
        <EnterContext.Provider value={setEntered}>{children}</EnterContext.Provider>
      </nav>
      {entered && (
        <div className={cn("function-enter-bar no-print", className)}>
          <Button type="button" variant="outline" size="sm" onClick={() => setEntered(null)}><ArrowRight className="h-4 w-4" />رجوع</Button>
          <span className="function-enter-title">{entered}</span>
        </div>
      )}
    </>
  );
}

type FunctionCardProps = Omit<ComponentProps<typeof Button>, "variant"> & {
  active?: boolean;
  icon?: LucideIcon;
  axis?: "الإدارة" | "التعليم" | "الجودة";
};

export function FunctionCard({ children, active = false, icon, axis = "الإدارة", className, onClick, ...props }: FunctionCardProps) {
  const label = textOf(children);
  const enter = useContext(EnterContext);
  const Icon = icon ?? icons.find(([pattern]) => pattern.test(label))?.[1] ?? ClipboardCheck;
  return (
    <ServiceTile asChild><Button type="button" variant="ghost" aria-pressed={active} {...props} onClick={(e) => { onClick?.(e); enter?.(label.trim()); }} className={cn("function-card", className)} data-active={active}>
      <ServiceTileContent icon={<AxisIcon icon={Icon} axis={axis} className="function-card-icon" />} title={<span className="function-card-label">{children}</span>} />
    </Button></ServiceTile>
  );
}