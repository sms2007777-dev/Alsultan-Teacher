/** A fresh plan per student; the factory must create independent plan state. */
export function individualPlans<T>(names: string[], create: (students: string[]) => T): T[] {
  return [...new Set(names)].map((name) => create([name]));
}

export function hasIndividualStudent(students: string[]): boolean {
  return students.length === 1 && Boolean(students[0]?.trim());
}