/** Existing isolated print documents; never attach the seal to app navigation. */
export const SCHOOL_STAMP_TARGETS = [
  '[data-school-stamp-target]', '.student-level-print', '.cert-page', '.rc-print', '.print-doc',
  '.assembly-week-print', '.cf-content', '.alert-print-doc', '.fairness-print-doc',
  '.deduction-document', '.attendance-rate-print', '.lr-print', '.pf-print',
  '.permission-print', '.sup-doc', '.today-print', '#report-print-slot', '.duty-doc', '.abs-rep-doc', '.tp-doc',
  '.ex-question-content', '.ex-committee-content', '.ex-decision', '.ex-print',
  '.md-print', '.an-print', '.tw-print', '.cur-print', '.ra-print',
  '.gp', '.pdp-print', '.plcr-sheet', '.plc-sheet', '.ws-print', '.vol-print',
  '.mc-print', '.pl-print', '.vplan-print', '.community-print-page',
  '.community-print .community-sheet', '.committee-report', '.academic-week-print',
  '.hadouri-print-content', '.comp-print', '.weekly-document', '.agenda-print',
  '.needs-print', '.self-eval-document', '.result-plan-print', '.rw-print',
  '.staff-performance-print', '.ee-print', '.impact-print', '.plan-print',
  '.dl-print', '.mentor-print', '.print-portrait', '.nodep-doc',
].join(',');

/** Prefer a leaf document over its wrapper to avoid stamping the same page twice. */
export function leafStampTargets<T extends { contains: (other: T) => boolean }>(targets: T[]): T[] {
  return targets.filter(target => !targets.some(other => other !== target && target.contains(other)));
}