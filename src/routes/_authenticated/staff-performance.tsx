import { createFileRoute, redirect } from '@tanstack/react-router';
import { StaffPerformance } from '@/components/staff-performance';
import { staffPerformanceQuery } from '@/lib/staff-performance-data';
export const Route = createFileRoute('/_authenticated/staff-performance')({
  beforeLoad: ({ context }) => { if (!context.isAdmin && !context.isStaff) throw redirect({ to: '/dashboard' }); },
  loader: ({ context }) => context.queryClient.ensureQueryData(staffPerformanceQuery(context.user.id)),
  head: () => ({ meta: [
    { title: 'أداء الهيئة الإدارية | منصة السلطان المدرسية' },
    { name: 'description', content: 'بطاقات أداء الهيئة الإدارية المساندة بأهداف فردية وجدارات وخطط نمو مهني ومراجعة واعتماد.' },
    { property: 'og:title', content: 'أداء الهيئة الإدارية | منصة السلطان المدرسية' },
    { property: 'og:description', content: 'اختيار أهداف الموظفين وفق المهام المسندة ومتابعة الجدارات والشواهد والنمو المهني.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ] }),
  component: () => <StaffPerformance userId={Route.useRouteContext().user.id} />,
});