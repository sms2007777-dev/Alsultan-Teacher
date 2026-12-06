import { dailyHadouriRows, type HadouriPerson, type HadouriState } from './hadouri';

export function dashboardAttendance(people: HadouriPerson[], state: HadouriState) {
  const rows = dailyHadouriRows(people, state);
  const counts = { present: 0, absent: 0, training: 0, pending: 0 };
  for (const row of rows) {
    if (row.training) counts.training++;
    if (['حاضر', 'متأخر', 'متأخر بعذر'].includes(row.status)) counts.present++;
    else if (['غياب', 'غياب بعذر'].includes(row.status)) counts.absent++;
    else counts.pending++;
  }
  return { ...counts, total: rows.length };
}