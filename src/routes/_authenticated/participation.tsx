import { ServiceTile } from "@/components/record-presentation";
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRight, FolderUp, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ParticipationManager, participationOptions } from '@/components/school-participation-manager';
import { participationAccess } from '@/lib/school-participation.functions';

export const Route = createFileRoute('/_authenticated/participation')({
  beforeLoad: async () => ({ canManageBoxes: await participationAccess() }),
  loader: ({ context }) => context.canManageBoxes ? context.queryClient.ensureQueryData(participationOptions) : undefined,
  head: () => ({ meta: [{ title: 'الصندوق والطلبات | منصة السلطان المدرسية' }, { name: 'description', content: 'صناديق المشاركة المدرسية وطلبات المستندات والملفات ومتابعة الاستجابات.' }, { property: 'og:title', content: 'الصندوق والطلبات | منصة السلطان المدرسية' }, { property: 'og:description', content: 'المشاركات المدرسية وطلبات المستندات في مكان واحد.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: Page,
});

function Page() {
  const { canManageBoxes } = Route.useRouteContext();
  if (canManageBoxes) return <ParticipationManager />;
  return <main dir="rtl" className="mx-auto max-w-6xl space-y-6 px-5 py-8">
    <Button asChild variant="outline" size="icon"><Link to="/dashboard" aria-label="العودة إلى الرئيسية"><ArrowRight /></Link></Button>
    <h1 className="flex items-center gap-3 font-display text-2xl font-bold"><Inbox className="h-7 w-7 text-gold" />الصندوق والطلبات</h1>
    <ServiceTile asChild legacy><Button asChild variant="ghost" className="section-nav-card h-auto justify-start whitespace-normal p-4"><Link to="/doc-requests"><FolderUp className="section-nav-glyph h-6 w-6" /><span>طلبات المستندات والملفات</span></Link></Button></ServiceTile>
  </main>;
}