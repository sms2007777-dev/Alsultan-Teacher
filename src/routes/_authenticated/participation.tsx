import { createFileRoute, redirect } from '@tanstack/react-router';
import { ParticipationManager, participationOptions } from '@/components/school-participation-manager';
import { participationAccess } from '@/lib/school-participation.functions';

export const Route = createFileRoute('/_authenticated/participation')({
  beforeLoad: async () => { if (!await participationAccess()) throw redirect({ to: '/dashboard' }); },
  loader: ({ context }) => context.queryClient.ensureQueryData(participationOptions),
  head: () => ({ meta: [{ title: 'صندوق المشاركة المدرسية | إدارة المشاركات – منصة السلطان' }, { name: 'description', content: 'إدارة صناديق المشاركات المدرسية ومتابعة الأفكار والاحتياجات والتوصيات.' }, { property: 'og:title', content: 'إدارة صندوق المشاركة المدرسية – منصة السلطان' }, { property: 'og:description', content: 'صناديق مرنة لإشراك المستفيدين في تخطيط المدرسة وتطويرها.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: ParticipationManager,
});