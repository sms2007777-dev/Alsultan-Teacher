export function missedDutyMinutes(value: string | number): number | null {
  const minutes = Number(String(value).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440 ? minutes : null;
}