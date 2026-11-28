import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouterState, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle, Download } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from './ui/dialog';
import { CommunicationComposer } from './communication-composer';
import { getCommunicationAccess } from '@/lib/communication.functions';
import type { CommunicationKind } from '@/lib/communication';
function visible(el:Element) { const s=getComputedStyle(el);return s.display!=='none'&&s.visibility!=='hidden'&&el.getClientRects().length>0; }
/** Only currently rendered content, never hidden print documents or credentials. */
function contentText(root:Element):string {
 const walk=(node:Node):string=>{
  if(node.nodeType===Node.TEXT_NODE)return node.textContent??'';
  if(!(node instanceof Element)||!visible(node)||node.matches('button,nav,script,style,svg,[data-communication-ui],[role="dialog"],.no-share,input[type="password"],input[type="hidden"],input[type="file"]'))return '';
  if(node instanceof HTMLInputElement)return ['checkbox','radio'].includes(node.type)?'':` ${node.value} `;
  if(node instanceof HTMLTextAreaElement)return `\n${node.value}\n`;
  if(node instanceof HTMLSelectElement)return ` ${node.selectedOptions[0]?.textContent??''} `;
  if(node instanceof HTMLDetailsElement&&!node.open)return '';
  const text=Array.from(node.childNodes).map(walk).join('');
  return /^(P|DIV|SECTION|ARTICLE|H[1-6]|TR|LI|TD|TH|HEADER|MAIN)$/.test(node.tagName)?`\n${text}\n`:text;
 };
 return walk(root).replace(/[ \t]+/g,' ').replace(/\n\s*\n+/g,'\n').trim();
}
const routeKind=(path:string):CommunicationKind=>/schedule/.test(path)?'substitution':/recognition/.test(path)?'recognition':/circular/.test(path)?'circular':/growth/.test(path)?'growth':/permission/.test(path)?'permission':/lateness/.test(path)?'lateness':/absence/.test(path)?'absence':/performance|external-eval/.test(path)?'evidence':/plans/.test(path)?'plan':'general';
export function CommunicationPageShare(){
 const state=useRouterState({select:s=>({path:s.location.pathname,authenticated:s.matches.some(m=>m.routeId==='/_authenticated'),userId:s.matches.find(m=>m.routeId==='/_authenticated')?.context.user?.id??''})}); const navigate=useNavigate();
 const eligible=state.authenticated&&!['/dashboard','/communication','/settings','/users','/teachers','/staff'].includes(state.path);
 const {data:allowed}=useQuery({queryKey:['communication-access',state.userId],queryFn:()=>getCommunicationAccess(),enabled:state.authenticated,staleTime:30000});
 const [target,setTarget]=useState<Element|null>(null);const [open,setOpen]=useState(false);const [content,setContent]=useState('');const [title,setTitle]=useState('');const [sources,setSources]=useState<{label:string;element:Element}[]>([]);const [picked,setPicked]=useState(0);const [files,setFiles]=useState<{label:string;url:string}[]>([]);
 useEffect(()=>{setOpen(false);setTarget(null);if(!eligible||!allowed)return;const find=()=>{const heading=document.querySelector('.internal-layout h1');const parent=heading?.parentElement;if(parent&&visible(parent))setTarget(parent);};find();const observer=new MutationObserver(find);observer.observe(document.body,{childList:true,subtree:true});return()=>observer.disconnect();},[state.path,eligible,allowed]);
 const loadContent=(element:Element)=>{const text=contentText(element);if(text.length>16000){toast.error('المحتوى طويل؛ اختر تقريرًا أو قسمًا أصغر، أو شاركه كملف مرفق يدويًا.');setContent('');}else setContent(text);const links:Array<{label:string;url:string}>=[];element.querySelectorAll<HTMLAnchorElement>('a[download],a[href]').forEach(a=>{if(!visible(a)||!a.href||!(/\.(pdf|docx?|xlsx?|png|jpe?g)(?:[?#]|$)/i.test(a.href)||a.hasAttribute('download')))return;links.push({label:a.textContent?.trim()||a.download||'تنزيل الملف',url:a.href});});element.querySelectorAll<HTMLImageElement>('img').forEach(img=>{if(visible(img)&&img.src&&!/شعار|logo/i.test(img.alt))links.push({label:img.alt||'فتح الصورة لإرفاقها',url:img.src});});setFiles(links.filter((f,i)=>links.findIndex(x=>x.url===f.url)===i));};
 const start=()=>{const root=document.querySelector('.internal-layout main')??document.querySelector('.internal-layout');if(!root)return;const heading=document.querySelector('.internal-layout h1');setTitle(heading?.textContent?.trim()||'مشاركة محتوى');const selection=window.getSelection()?.toString().trim();const opts=[{label:'المحتوى الظاهر في الصفحة',element:root},...Array.from(root.querySelectorAll('h2,h3')).filter(h=>visible(h)&&!h.closest('[data-communication-ui]')).map(h=>({label:h.textContent?.trim()||'قسم',element:h.closest('section,article')??h.parentElement??h}))];setSources(opts);setPicked(0);if(selection){setContent(selection);setFiles([]);}else loadContent(root);setOpen(true);};
 if(!eligible||!allowed||!target)return null;
 return <>{createPortal(<div className="no-print mt-3" data-communication-ui><Button variant="outline" size="sm" onClick={start}><MessageCircle className="size-4"/>إرسال عبر واتساب</Button></div>,target)}<Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl" className="max-h-[90dvh] max-w-5xl overflow-y-auto"><DialogTitle>إرسال عبر واتساب — {title}</DialogTitle><DialogDescription>راجع المحتوى واختر المستلمين؛ المرفقات تُضاف يدويًا داخل واتساب.</DialogDescription><label className="space-y-2"><span className="text-sm font-bold">المحتوى المطلوب مشاركته</span><select aria-label="اختيار المحتوى للمشاركة" className="w-full rounded-[var(--radius-field)] border border-input bg-background px-3 py-2 text-sm" value={picked} onChange={e=>{const index=Number(e.target.value);setPicked(index);const source=sources[index];if(source)loadContent(source.element);}}>{sources.map((source,i)=><option key={i} value={i}>{source.label}</option>)}</select></label>{files.length>0&&<div className="flex flex-wrap gap-2">{files.map(f=><Button key={f.url} asChild size="sm" variant="outline"><a href={f.url} target="_blank" rel="noopener noreferrer" download><Download className="size-4"/>{f.label}</a></Button>)}</div>}{open&&<CommunicationComposer key={`${state.path}-${picked}`} title={title} details={content} initialKind={routeKind(state.path)} onCreated={id=>{setOpen(false);void navigate({to:'/communication',search:{batch:id}});}}/>}</DialogContent></Dialog></>;
}
