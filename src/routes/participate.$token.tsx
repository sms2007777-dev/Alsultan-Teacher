import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { CheckCircle2, Send, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getParticipationBox, submitParticipation } from '@/lib/school-participation.functions';
import { receptionState, submissionSchema } from '@/lib/school-participation';
import logo from '@/assets/sultan-platform-logo.png.asset.json';

const options = (token: string) => queryOptions({ queryKey: ['public-participation', token], queryFn: () => getParticipationBox({ data: { token } }) });
export const Route = createFileRoute('/participate/$token')({
  loader: ({ params, context }) => context.queryClient.ensureQueryData(options(params.token)),
  head: () => ({ meta: [{ title: 'صندوق المشاركة المدرسية | شارك رأيك – منصة السلطان' }, { name: 'description', content: 'مساحة للمشاركة في تخطيط المدرسة وتطويرها دون الحاجة إلى حساب.' }, { property: 'og:title', content: 'شارك رأيك | صندوق المشاركة المدرسية' }, { property: 'og:description', content: 'اقتراحك وفكرتك وملاحظتك تساهم في تطوير المدرسة.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  errorComponent: () => <main dir="rtl" className="mx-auto max-w-xl px-6 py-20 text-center"><Inbox className="mx-auto mb-5 size-12 text-gold" /><h1 className="text-2xl font-bold">الرابط غير متاح</h1><p className="mt-4 text-muted-foreground">تحقق من الرابط المرسل من المدرسة.</p></main>,
  component: PublicParticipation,
});
function PublicParticipation() {
  const { token } = Route.useParams(), { data: box } = useSuspenseQuery(options(token));
  const submit = useServerFn(submitParticipation);
  const [name, setName] = useState(''), [body, setBody] = useState(''), [website, setWebsite] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(false), [error, setError] = useState(''), [submissionId, setSubmissionId] = useState('');
  const state = receptionState(box);
  return <div dir="rtl" className="min-h-screen bg-background text-foreground">
    <header className="border-b border-gold/30 bg-rail text-rail-foreground"><div className="mx-auto flex max-w-2xl items-center gap-4 px-5 py-5"><img src={box.school_logo || logo.url} alt={box.school_logo ? 'شعار المدرسة' : 'منصة السلطان المدرسية'} className="h-16 w-24 shrink-0 rounded-md bg-card object-contain p-2" /><div className="min-w-0"><p className="font-display text-lg font-bold leading-8">{box.school_name}</p><p className="text-xs text-gold">صندوق المشاركة المدرسية</p></div></div></header>
    <main className="mx-auto max-w-2xl px-5 py-10 sm:px-8">
      {done ? <section role="status" className="py-12 text-center"><CheckCircle2 className="mx-auto mb-6 size-16 text-status" /><h1 className="text-2xl font-bold leading-10">شكراً لمساهمتك، تم استلام مشاركتك بنجاح</h1></section> : <>
        <p className="mb-3 text-sm font-bold text-gold">{box.kind} · {box.audience}</p><h1 className="break-words font-display text-3xl font-bold leading-10">{box.title}</h1><p className="mt-5 whitespace-pre-wrap break-words leading-8 text-muted-foreground">{box.description}</p>
        {state !== 'مفتوح' ? <div role="status" className="mt-8 border-y border-border py-6"><h2 className="text-xl font-bold">{state === 'لم يبدأ' ? 'لم يبدأ استقبال المشاركات بعد' : 'استقبال المشاركات مغلق'}</h2><p className="mt-3 text-sm text-muted-foreground">فترة الاستقبال: {new Date(box.starts_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh' })} — {new Date(box.ends_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh' })}</p></div> :
        <form className="mt-8 space-y-6" onSubmit={async e => {
          e.preventDefault(); setError(''); const id = submissionId || crypto.randomUUID(); setSubmissionId(id);
          const parsed = submissionSchema.safeParse({ token, submissionId: id, name, body, website });
          if (!parsed.success) { setError(parsed.error.issues[0]?.message || 'راجع البيانات'); return; }
          setBusy(true); try { await submit({ data: parsed.data }); setDone(true); } catch (e) { setError(e instanceof Error ? e.message : 'تعذر الإرسال'); } finally { setBusy(false); }
        }}>
          {box.name_mode !== 'anonymous' && <label className="block text-sm font-bold">الاسم {box.name_mode === 'optional' ? '(اختياري)' : '(مطلوب)'}<Input aria-label="الاسم" className="mt-3 h-12" required={box.name_mode === 'required'} maxLength={100} value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></label>}
          <label className="block text-sm font-bold">المشاركة<textarea aria-label="المشاركة" required minLength={2} maxLength={5000} rows={8} className="mt-3 w-full rounded-lg border border-input bg-card p-4 text-base leading-8 focus:outline-none focus:ring-2 focus:ring-ring" value={body} onChange={e => setBody(e.target.value)} /></label>
          <div className="hidden" aria-hidden="true"><input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} /></div>
          <p className="text-xs leading-6 text-muted-foreground">تُحفظ مشاركتك لدى إدارة المدرسة، ولا تظهر للمشاركين الآخرين.</p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button className="h-12 w-full sm:w-auto" disabled={busy} type="submit"><Send className="size-4" />{busy ? 'جارٍ الإرسال…' : 'إرسال المشاركة'}</Button>
        </form>}
      </>}
    </main><footer className="mx-auto max-w-2xl border-t border-border px-5 py-6 text-center text-xs text-muted-foreground">منصة السلطان المدرسية</footer>
  </div>;
}