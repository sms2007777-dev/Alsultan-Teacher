import type { SVGProps } from "react";

/** Sultan geometric icon system: 24px grid, 1.6 stroke, square joins, one gold accent per glyph. */
type P = SVGProps<SVGSVGElement>;
const base = (props: P) => ({
  width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, ...props,
});

export const IconUsers = (p: P) => (<svg {...base(p)}><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" /><path className="accent" d="M16 5.5l2 2 3.5-3.5" /><path d="M16.5 14.2c2 .4 3.4 2 3.9 4.8" /></svg>);
export const IconDiscipline = (p: P) => (<svg {...base(p)}><path d="M12 3l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6z" /><path className="accent" d="M8.8 12l2.3 2.3 4.2-4.6" /></svg>);
export const IconCommittees = (p: P) => (<svg {...base(p)}><rect x="3.5" y="7" width="17" height="12.5" rx="2" /><path d="M9 7V5.2A1.2 1.2 0 0 1 10.2 4h3.6A1.2 1.2 0 0 1 15 5.2V7" /><path className="accent" d="M3.5 12.5h17" /><circle className="accent" cx="12" cy="12.5" r="1.3" /></svg>);
export const IconSchedule = (p: P) => (<svg {...base(p)}><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /><rect className="accent" x="7" y="12.5" width="3" height="3" rx=".6" /><path d="M13.5 14h3.5M13.5 17h3.5" /></svg>);
export const IconMadrasati = (p: P) => (<svg {...base(p)}><path d="M3 10l9-5.5 9 5.5" /><path d="M5.5 9v10.5h13V9" /><path d="M10 19.5V15h4v4.5" /><path className="accent" d="M12 8.2v2.6M10.7 9.5h2.6" /></svg>);
export const IconTeacher = (p: P) => (<svg {...base(p)}><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1" /><path d="M8.5 10h7M8.5 13.5h7" /><path className="accent" d="M8.5 17l1.5 1.5 3-3" /></svg>);
export const IconGrowth = (p: P) => (<svg {...base(p)}><path d="M4 20h16" /><rect x="5.5" y="13" width="3" height="5" rx=".6" /><rect x="10.5" y="10" width="3" height="8" rx=".6" /><rect x="15.5" y="7" width="3" height="11" rx=".6" /><path className="accent" d="M5 9l4.5-4 3 2.5L18 3.5M15 3.5h3v3" /></svg>);
export const IconVisits = (p: P) => (<svg {...base(p)}><path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6z" /><circle cx="12" cy="12" r="2.8" /><circle className="accent" cx="12" cy="12" r=".9" fill="currentColor" /></svg>);
export const IconAward = (p: P) => (<svg {...base(p)}><circle cx="12" cy="9" r="5.5" /><path d="M8.8 13.5L7.5 21l4.5-2.5 4.5 2.5-1.3-7.5" /><path className="accent" d="M12 6.3l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 8.4l2-.3z" /></svg>);
export const IconEvidence = (p: P) => (<svg {...base(p)}><path d="M6 3.5h8l4.5 4.5v12.5H6z" /><path d="M14 3.5V8h4.5" /><path d="M9 12.5h6" /><path className="accent" d="M9 16.5l1.8 1.8 3.6-3.8" /></svg>);
export const IconAdmins = (p: P) => (<svg {...base(p)}><circle cx="10" cy="8" r="3.4" /><path d="M3.5 20c.6-3.5 3.1-5.5 6.5-5.5 1.2 0 2.3.2 3.2.7" /><circle className="accent" cx="17.5" cy="17" r="2.3" /><path className="accent" d="M17.5 13.2v1.5M17.5 19.3v1.5M21.3 17h-1.5M15.2 17h-1.5" /></svg>);
export const IconExams = (p: P) => (<svg {...base(p)}><path d="M2.5 9L12 4.5 21.5 9 12 13.5z" /><path d="M6.5 11v5c1.5 1.6 3.4 2.4 5.5 2.4s4-.8 5.5-2.4v-5" /><path className="accent" d="M21.5 9v5.5" /></svg>);
export const IconCrown = (p: P) => (<svg {...base(p)}><path d="M4 17.5L3 7.5l5 4 4-6.5 4 6.5 5-4-1 10z" /><path d="M5 20.5h14" /></svg>);
export const IconTeachers = (p: P) => (<svg {...base(p)}><circle cx="12" cy="7.5" r="3.2" /><path d="M5.5 20c.5-3.6 3-5.8 6.5-5.8s6 2.2 6.5 5.8" /><path className="accent" d="M3.5 4.5h6M6.5 4.5v3.2" /><path className="accent" d="M17 4.5l1.2 1.2 2.3-2.4" /></svg>);
export const IconStaff = (p: P) => (<svg {...base(p)}><rect x="3.5" y="8" width="17" height="11.5" rx="2" /><path d="M9 8V6.2A1.2 1.2 0 0 1 10.2 5h3.6A1.2 1.2 0 0 1 15 6.2V8" /><circle cx="12" cy="13" r="2" /><path className="accent" d="M8.5 17.2c.8-1.4 1.9-2 3.5-2s2.7.6 3.5 2" /></svg>);
export const IconClasses = (p: P) => (<svg {...base(p)}><rect x="3" y="4" width="18" height="12" rx="1.6" /><path d="M8 20h8M12 16v4" /><path className="accent" d="M7 9h6M7 12h9" /></svg>);
export const IconPlans = (p: P) => (<svg {...base(p)}><rect x="4.5" y="4" width="15" height="17" rx="2" /><path d="M9 4V3h6v1" /><path d="M8 9.5h1.5M11.5 9.5h4.5M8 13.5h1.5M11.5 13.5h4.5" /><path className="accent" d="M8 17.5l1.3 1.3 2.6-2.8M14 17.5h2" /></svg>);
