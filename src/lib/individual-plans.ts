/** A fresh plan per student; the factory must create independent plan state. */
export function individualPlans<T>(names: string[], create: (students: string[]) => T): T[] {
  return [...new Set(names)].map((name) => create([name]));
}

export function hasIndividualStudent(students: string[]): boolean {
  return students.length === 1 && Boolean(students[0]?.trim());
}
/** Drops individual remedial/support plans whose student now scores at or above pass + near margin. */
export function prunePlansByScores<P extends { type: string; students: string[] }>(
  plans: P[], scores: Map<string, number | null>, pass: number, nearMargin: number, strict = false,
): { kept: P[]; removed: P[] } {
  const kept: P[] = [], removed: P[] = [];
  for (const p of plans) {
    const n = p.type === "rem" && p.students.length === 1 ? p.students[0]!.replace(/\s+/g, " ").trim() : "";
    const s = n ? scores.get(n) : undefined;
    if (typeof s === "number" && (strict ? s > pass + nearMargin : s >= pass + nearMargin)) removed.push(p); else kept.push(p);
  }
  return { kept, removed };
}

/** أعلى درجة ما زال الطالب عندها يحتاج دعمًا؛ ما فوقها لا يحتاج خطة.
 * من ١٠٠: فوق ٦٠ — من ٦٠: فوق ٤٠ — غيرها: حد النجاح + ١٠٪ من العظمى. */
export function supportCeiling(max: number, pass: number): number {
  if (max === 100) return 60;
  if (max === 60) return 40;
  return pass + max * 0.1;
}
