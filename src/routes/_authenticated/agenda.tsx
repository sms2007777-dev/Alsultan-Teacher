import { createFileRoute } from '@tanstack/react-router';
import { SchoolAgenda } from '@/components/school-agenda';
import { agendaQuery } from '@/lib/school-agenda-data';
import { riyadhToday,weekStart } from '@/lib/school-agenda';
export const Route=createFileRoute('/_authenticated/agenda')({
 head:()=>({meta:[{title:'أجندة المتابعة المدرسية | منصة السلطان المدرسية'},{name:'description',content:'كشكول إدارة المدرسة اليومي والأسبوعي، للمهام الثابتة والمستجدة والتوثيق والإنجاز.'},{property:'og:title',content:'أجندة المتابعة المدرسية – منصة السلطان'},{property:'og:description',content:'تقويم أسبوعي وملاحظات ومتابعة المهام والإنجازات المدرسية.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),
 loader:async({context})=>{const start=weekStart(new Date(riyadhToday()+'T12:00:00'));if(context.isAdmin)await context.queryClient.ensureQueryData(agendaQuery(start));return {start};},
 component:Page,
});
function Page(){const {isAdmin}=Route.useRouteContext();const {start}=Route.useLoaderData();return isAdmin?<SchoolAgenda initialWeek={start}/>:<p className="p-8 text-center">الأجندة مخصصة لإدارة المدرسة.</p>;}