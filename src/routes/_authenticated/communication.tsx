import { createFileRoute, redirect } from '@tanstack/react-router';
import { CommunicationCenter } from '@/components/communication-center';
import { communicationCenterOptions } from '@/lib/communication-queries';
import { getCommunicationAccess } from '@/lib/communication.functions';
export const Route = createFileRoute('/_authenticated/communication')({
 validateSearch:(search:Record<string,unknown>):{batch?:string}=>typeof search['batch']==='string'&&/^[0-9a-f-]{36}$/i.test(search['batch'])?{batch:search['batch']}: {},
 beforeLoad:async()=>{if(!await getCommunicationAccess())throw redirect({to:'/dashboard'});},
 loader:({context})=>context.queryClient.ensureQueryData(communicationCenterOptions),
 head:()=>({meta:[{title:'مركز التواصل | منصة السلطان المدرسية'},{name:'description',content:'قوالب الرسائل وقوائم المشاركة اليدوية عبر واتساب للمدير والوكلاء.'},{property:'og:title',content:'مركز التواصل | منصة السلطان المدرسية'},{property:'og:description',content:'تنظيم الرسائل والمستلمين والتقارير المدرسية ومتابعة المشاركة عبر واتساب.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),
 component:CommunicationPage,
});
function CommunicationPage(){const {batch}=Route.useSearch();return <CommunicationCenter initialBatch={batch??''}/>;}
