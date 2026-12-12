import { createFileRoute } from '@tanstack/react-router';
import { useEffect,useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Printer,ShieldCheck } from 'lucide-react';
import { readParentFollowup } from '@/lib/parent-followup.functions';
import type { ParentFollowup } from '@/lib/parent-followup';
import { ParentFollowupDoc } from '@/components/parent-followup-doc';
import { printPage } from '@/lib/print';
import { Button } from '@/components/ui/button';
export const Route=createFileRoute('/parent-followup/$token')({
 head:()=>({meta:[{title:'متابعة ولي الأمر | منصة السلطان المدرسية'},{name:'description',content:'متابعة فردية معتمدة للخطة العلاجية وأهداف التعلم ودرجات الاختبارات.'},{property:'og:title',content:'متابعة ولي الأمر | منصة السلطان المدرسية'},{property:'og:description',content:'نسخة خاصة ومعتمدة من متابعة الخطة العلاجية.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex, nofollow, noarchive'},{name:'referrer',content:'no-referrer'}]}),component:ParentPage,
});
function ParentPage(){
 const {token}=Route.useParams(),read=useServerFn(readParentFollowup);
 const [value,setValue]=useState<ParentFollowup|null|undefined>(),[qr,setQr]=useState('');
 useEffect(()=>{let active=true;void read({data:{token}}).then(v=>{if(active)setValue(v);}).catch(()=>{if(active)setValue(null);});void import('qrcode').then(q=>q.toDataURL(window.location.href,{width:180,margin:1})).then(v=>{if(active)setQr(v);});return()=>{active=false;};},[token]);
 return <main dir="rtl" className="min-h-screen bg-background px-3 py-6 sm:px-6"><style>{`@media print{@page{size:A4 portrait;margin:10mm}.followup-actions{display:none!important}main{padding:0!important}article{padding:0!important}}`}</style><div className="mx-auto max-w-3xl">{value===undefined?<p className="py-12 text-center text-muted-foreground">جارٍ فتح المتابعة…</p>:!value?<div className="py-12 text-center"><ShieldCheck className="mx-auto size-10 text-primary"/><h1 className="mt-4 text-xl font-bold text-primary">الرابط غير متاح</h1><p className="mt-2 text-muted-foreground">انتهت صلاحيته أو تغيّرت الخطة؛ اطلب رابطًا جديدًا من المدرسة.</p></div>:<><div className="followup-actions mb-4 flex justify-end"><Button variant="outline" onClick={()=>void printPage()}><Printer/>طباعة / PDF</Button></div><ParentFollowupDoc value={value} qr={qr}/></>}</div></main>;
}