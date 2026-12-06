import { compressImage, MAX_UPLOAD } from "@/lib/compress-image";
import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { canManagePerformanceTools } from '@/lib/performance-access.functions';
import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, FileText, Upload, Search, Eye, Download, Trash2, GraduationCap, Users } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PdfPages } from '@/components/pdf-pages';
import { NAFES_GRADES, canAddNafesEvidence, groupNafesEvidence, validNafesGrade, type NafesEntry } from '@/lib/nafes-evidence';
const options = (uid: string, isAdmin: boolean) => queryOptions({ queryKey: ['nafes-evidence', uid, isAdmin], queryFn: async () => {
  let request = supabase.from('perf_evidence').select('id,user_id,item_no,name,path,mime,created_at').eq('category', 'nafes').order('created_at', { ascending: false });
  if (!isAdmin) request = request.eq('user_id', uid);
  const [entries, teachers] = await Promise.all([request, isAdmin ? supabase.from('teachers').select('user_id,full_name').order('full_name') : supabase.from('teachers').select('user_id,full_name').eq('user_id', uid)]);
  if (entries.error || teachers.error) throw new Error('تعذر تحميل شواهد نافس');
  return { entries: (entries.data ?? []) as NafesEntry[], teachers: teachers.data ?? [] };
} });
export const Route = createFileRoute('/_authenticated/performance_/nafes')({
  beforeLoad: async () => { if (!(await canManagePerformanceTools())) throw redirect({ to: '/plans' }); },
  loader: ({ context }) => context.queryClient.ensureQueryData(options(context.user.id, context.isAdmin)),
  head: () => ({ meta: [
    { title: 'شواهد نافس | منصة السلطان المدرسية' }, { name: 'description', content: 'تقارير تنفيذ نافس التي يرفعها المعلمون، منظمة حسب الصف الدراسي.' },
    { property: 'og:title', content: 'شواهد نافس | منصة السلطان المدرسية' }, { property: 'og:description', content: 'شواهد وتقارير نافس مصنفة من الصف الأول إلى السادس.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ] }), component: NafesPage,
});
function NafesPage() {
  const { user, isAdmin, isTeacher } = Route.useRouteContext();
  const query = options(user.id, isAdmin);
  const { data } = useSuspenseQuery(query);
  const qc = useQueryClient();
  const [grade, setGrade] = useState('all');
  const [teacher, setTeacher] = useState('all');
  const [search, setSearch] = useState('');
  const [uploadGrade, setUploadGrade] = useState('3');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ entry: NafesEntry; url: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  const names = new Map(data.teachers.filter(t => t.user_id).map(t => [t.user_id, t.full_name]));
  const name = (uid: string) => names.get(uid) ?? (uid === user.id ? 'ملفي' : 'معلم');
  const shown = data.entries.filter(e => (grade === 'all' || e.item_no === grade) && (teacher === 'all' || e.user_id === teacher) && `${e.name} ${name(e.user_id)}`.includes(search.trim()));
  const groups = groupNafesEvidence(shown).filter(g => grade === 'all' || g.id === grade);
  const canUpload = isTeacher || isAdmin;
  async function upload(files: FileList | null) {
    if (!files?.length || busy || !validNafesGrade(uploadGrade)) return;
    setBusy(true);
    let completed = 0;
    const existing = data.entries.filter(e => e.user_id === user.id && e.item_no === uploadGrade).length;
    try {
      for (const file of Array.from(files)) {
        if (!canAddNafesEvidence(existing + completed)) { toast.error('الحد الأعلى ١٠ شواهد لكل صف في ملفك'); break; }
        if (!(file.type === 'application/pdf' || ['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) { toast.error(`الملف «${file.name}»: اختر PDF أو صورة PNG أو JPEG أو WebP`); continue; }
        const blob = await compressImage(file); const mime = blob.type || file.type;
        if (blob.size > MAX_UPLOAD) { toast.error(`الملف «${file.name}» يتجاوز ١٠ ميجابايت`); continue; }
        const ext = mime === 'application/pdf' ? 'pdf' : mime.split('/')[1];
        const path = `${user.id}/nafes/${crypto.randomUUID()}.${ext}`;
        const { error: upError } = await supabase.storage.from('perf-evidence').upload(path, blob, { contentType: mime });
        if (upError) throw new Error('تعذر رفع الملف');
        const { error } = await supabase.from('perf_evidence').insert({ user_id: user.id, category: 'nafes', item_no: uploadGrade, name: file.name, mime, size: blob.size, path }).select('id').single();
        if (error) { await supabase.storage.from('perf-evidence').remove([path]); throw new Error('تعذر حفظ الشاهد'); }
        completed++;
      }
      if (completed) { toast.success(`حُفظ ${completed.toLocaleString('ar-SA')} من الشواهد`); setUploadOpen(false); }
    } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر رفع الشاهد'); }
    finally { await qc.invalidateQueries({ queryKey: query.queryKey }); setBusy(false); if (fileInput.current) fileInput.current.value = ''; }
  }
  async function open(entry: NafesEntry, download = false) {
    const { data: file, error } = await supabase.storage.from('perf-evidence').download(entry.path);
    if (error || !file) { toast.error('تعذر فتح الشاهد'); return; }
    const url = URL.createObjectURL(new Blob([file], { type: entry.mime }));
    if (!download) { setPreview({ entry, url }); return; }
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = entry.name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  async function remove(entry: NafesEntry) {
    if (entry.user_id !== user.id || !confirm(`حذف الشاهد «${entry.name}»؟`)) return;
    const { error } = await supabase.from('perf_evidence').delete().eq('id', entry.id).eq('user_id', user.id);
    if (error) { toast.error('تعذر حذف الشاهد'); return; }
    const { error: storageError } = await supabase.storage.from('perf-evidence').remove([entry.path]);
    if (storageError) toast.error('حُذف السجل، وتعذر حذف الملف المخزن'); else toast.success('حُذف الشاهد');
    await qc.invalidateQueries({ queryKey: query.queryKey });
  }
  return <div dir="rtl" className="min-h-screen bg-background">
    <header className="border-b border-border"><div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-4"><Button variant="outline" size="icon" asChild><Link to="/plans" aria-label="العودة إلى الخطط والمتابعة والتقارير"><ArrowRight /></Link></Button><span className="text-sm text-muted-foreground">الخطط والمتابعة والتقارير / شواهد نافس</span></div></header>
    <main className="mx-auto max-w-6xl space-y-6 px-5 py-8"><div className="flex flex-wrap items-center gap-4"><span className="ds-glyph"><GraduationCap /></span><h1 className="font-display text-3xl">شواهد نافس</h1>{canUpload && <Button className="ms-auto" onClick={() => { if (grade !== 'all') setUploadGrade(grade); setUploadOpen(true); }}><Upload />رفع تقرير تنفيذ</Button>}</div>
      <div className="grid grid-cols-3 gap-3">{[[FileText, 'تقارير التنفيذ', data.entries.length], [GraduationCap, 'الصفوف ذات الشواهد', new Set(data.entries.map(e => e.item_no)).size], [Users, 'المساهمون', new Set(data.entries.map(e => e.user_id)).size]].map(([Icon, label, value]) => { const Glyph = Icon as typeof FileText; return <div className="ds-card !block cursor-default p-4" key={String(label)}><Glyph className="mb-2 h-5 w-5 text-gold" /><div className="text-xs text-muted-foreground">{String(label)}</div><b className="mt-2 block text-2xl">{Number(value).toLocaleString('ar-SA')}</b></div>; })}</div>
      <div className="flex flex-wrap gap-2"><Button variant={grade === 'all' ? 'default' : 'outline'} onClick={() => setGrade('all')}>جميع الصفوف</Button>{NAFES_GRADES.map(g => <Button key={g.id} variant={grade === g.id ? 'default' : 'outline'} onClick={() => setGrade(g.id)}>الصف {g.name}</Button>)}</div>
      <div className="flex flex-wrap gap-3"><div className="relative min-w-48 flex-1"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pr-9" placeholder="بحث باسم التقرير أو المعلم" aria-label="بحث الشواهد" value={search} onChange={e => setSearch(e.target.value)} /></div>{isAdmin && <select className="h-10 max-w-full rounded-md border border-input bg-background px-3 text-sm" aria-label="المعلم" value={teacher} onChange={e => setTeacher(e.target.value)}><option value="all">جميع المعلمين</option>{data.teachers.filter(t => t.user_id).map(t => <option key={t.user_id} value={t.user_id ?? ''}>{t.full_name}</option>)}{data.entries.some(e => e.user_id === user.id) && <option value={user.id}>ملفي</option>}</select>}</div>
      {groups.map(g => <section key={g.id} className="border-t border-border pt-5"><div className="mb-4 flex items-center gap-3"><GraduationCap className="h-5 w-5 text-primary" /><h2 className="font-display text-xl">الصف {g.name}</h2><span className="text-sm text-muted-foreground">{g.entries.length.toLocaleString('ar-SA')} شاهد</span>{canUpload && <Button variant="outline" size="sm" className="ms-auto" aria-label={`رفع تقرير للصف ${g.name}`} onClick={() => { setUploadGrade(g.id); setUploadOpen(true); }}><Upload />رفع</Button>}</div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{g.entries.map(e => <article key={e.id} className="ds-card !block cursor-default p-4"><FileText className="mb-3 h-7 w-7 text-primary" /><h3 className="break-words font-bold">{e.name}</h3><p className="mt-2 text-sm text-muted-foreground">{name(e.user_id)}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(e.created_at).toLocaleDateString('ar-SA')}</p><div className="mt-4 flex gap-2"><Button variant="outline" size="sm" onClick={() => void open(e)}><Eye />معاينة</Button><Button variant="outline" size="icon" aria-label={`تحميل ${e.name}`} title="تحميل" onClick={() => void open(e, true)}><Download /></Button>{e.user_id === user.id && <Button variant="outline" size="icon" className="ms-auto text-destructive" aria-label={`حذف ${e.name}`} title="حذف" onClick={() => void remove(e)}><Trash2 /></Button>}</div></article>)}</div>{!g.entries.length && <p className="pb-5 text-sm text-muted-foreground">لا توجد شواهد مطابقة لهذا الصف.</p>}</section>)}
    </main>
    <Dialog open={uploadOpen} onOpenChange={open => { if (!busy) setUploadOpen(open); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>رفع تقارير تنفيذ نافس</DialogTitle></DialogHeader><label className="space-y-2 text-sm"><span>تصنيف الصف</span><select className="h-10 w-full rounded-md border border-input bg-background px-3" aria-label="تصنيف الصف" value={uploadGrade} onChange={e => setUploadGrade(e.target.value)} disabled={busy}>{NAFES_GRADES.map(g => <option key={g.id} value={g.id}>الصف {g.name}</option>)}</select></label><input ref={fileInput} type="file" className="hidden" multiple accept="application/pdf,image/jpeg,image/png,image/webp" onChange={e => void upload(e.target.files)} /><Button disabled={busy} onClick={() => fileInput.current?.click()}><Upload />{busy ? 'جارٍ رفع التقارير…' : 'اختيار التقارير والصور'}</Button></DialogContent></Dialog>
    <Dialog open={!!preview} onOpenChange={open => { if (!open) setPreview(null); }}><DialogContent dir="rtl" className="max-h-[90vh] max-w-4xl overflow-y-auto"><DialogHeader><DialogTitle className="break-words">{preview?.entry.name}</DialogTitle></DialogHeader>{preview && (preview.entry.mime === 'application/pdf' ? <PdfPages url={preview.url} title={preview.entry.name} /> : <img src={preview.url} alt={preview.entry.name} className="h-auto w-full object-contain" />)}</DialogContent></Dialog>
  </div>;
}