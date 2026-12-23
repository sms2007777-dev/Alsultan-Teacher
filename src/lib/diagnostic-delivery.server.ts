import { supabaseAdmin } from '@/integrations/supabase/client.server';
export async function hashCode(code:string) {
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code.toLowerCase()));
 return Array.from(new Uint8Array(bytes),(v)=>v.toString(16).padStart(2,'0')).join('');
}
export function generateCode(){return Array.from(crypto.getRandomValues(new Uint8Array(12)),(v)=>v.toString(16).padStart(2,'0')).join('');}
const message=(s:string)=>/[\u0600-\u06FF]/.test(s)?s:'تعذر فتح الاختبار؛ تأكد من رقم المشاركة';
export async function readStudentTest(test:string,code:string){
 const {data,error}=await supabaseAdmin.rpc('diagnostic_student_test',{_test:test,_hash:await hashCode(code)});
 if(error) throw new Error(message(error.message));return data;
}
export async function submitStudentTest(test:string,code:string,answers:Record<string,number|string|null>){
 const {data,error}=await supabaseAdmin.rpc('submit_diagnostic_student',{_test:test,_hash:await hashCode(code),_answers:answers});
 if(error) throw new Error(message(error.message));return data;
}
