import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const plans = readFileSync(new URL('../routes/_authenticated/plans.tsx', import.meta.url), 'utf8');
const dashboard = readFileSync(new URL('../routes/_authenticated/dashboard.tsx', import.meta.url), 'utf8');
const reports = readFileSync(new URL('../routes/_authenticated/reports-center.tsx', import.meta.url), 'utf8');

it('reports centre opens inside the plans & follow-up section', () => {
  expect(plans).toContain('import { ReportsCenterPage } from "./reports-center";');
  expect(plans).toContain('<ReportsCenterPage embedded isAdmin={isAdmin} userId={user.id} />');
  expect(plans).toContain('مركز التقارير المدرسية الذكية');
});

it('section is named الخطط والمتابعة والتقارير and has no separate reports card', () => {
  expect(dashboard).toContain('{ title: "الخطط والمتابعة والتقارير"');
  expect(dashboard).not.toContain('مركز التقارير المدرسية الذكي');
  expect(dashboard).not.toContain('"الخطط والمتابعة"');
  expect(dashboard).toContain('s.title === "الخطط والمتابعة والتقارير" ? "/plans"');
});

it('embedded mode hides only the reports page header and keeps its own route', () => {
  expect(reports).toContain('export function ReportsCenterPage({ embedded = false');
  expect(reports).toContain('{!embedded && <div className="mb-6 flex items-center gap-3">');
  expect(reports).toContain('createFileRoute("/_authenticated/reports-center")');
});
