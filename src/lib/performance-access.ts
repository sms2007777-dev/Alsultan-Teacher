export type PerformanceCategory = "principal" | "deputy" | "counselor" | "activity" | "teacher";
export function performanceCategories(isTeacher: boolean, position: string, jobTitle: string): PerformanceCategory[] {
  const titles = `${position} ${jobTitle}`;
  const cats: PerformanceCategory[] = [];
  if (/مدير/.test(titles)) cats.push("principal");
  if (/وكيل/.test(titles)) cats.push("deputy");
  if (/موجه|مرشد/.test(titles)) cats.push("counselor");
  if (/رائد النشاط|رائد نشاط/.test(titles)) cats.push("activity");
  if (isTeacher) cats.push("teacher");
  return cats;
}