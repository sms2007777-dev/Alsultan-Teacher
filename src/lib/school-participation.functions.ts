import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { Database } from '@/integrations/supabase/types';
import { boxSchema, submissionSchema, STATES, type Box, type Participation } from './school-participation';

function publicClient() {
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'], url = process.env['SUPABASE_URL'];
  if (!key || !url) throw Error('تعذر الاتصال');
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => {
    const h = new Headers(init?.headers); if (key.startsWith('sb_') && h.get('Authorization') === `Bearer ${key}`) h.delete('Authorization'); h.set('apikey', key); return fetch(input, { ...init, headers: h });
  } } });
}
export const participationAccess = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const r = await context.supabase.rpc('can_manage_participation'); return !r.error && r.data === true;
});
export const listParticipationBoxes = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const access = await context.supabase.rpc('can_manage_participation'); if (access.error || !access.data) throw Error('الصندوق متاح لصاحب المنصة فقط');
  const boxes: Box[] = [], rows: Participation[] = [];
  for (let from = 0; ; from += 500) {
    const r = await context.supabase.from('school_participation_boxes').select('*').order('created_at', { ascending: false }).order('id').range(from, from + 499);
    if (r.error) throw Error('تعذر تحميل الصناديق'); boxes.push(...r.data as Box[]); if (r.data.length < 500) break;
  }
  for (let from = 0; ; from += 500) {
    const r = await context.supabase.from('school_participations').select('id,box_id,name,body,category,internal_note,status,created_at,updated_at').order('created_at', { ascending: false }).order('id').range(from, from + 499);
    if (r.error) throw Error('تعذر تحميل المشاركات'); rows.push(...r.data as Participation[]); if (r.data.length < 500) break;
  }
  return { boxes, rows };
});
export const saveParticipationBox = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => z.object({ id: z.string().uuid().optional(), expected: z.string().optional(), box: boxSchema }).parse(x))
  .handler(async ({ data, context }) => {
    const access = await context.supabase.rpc('can_manage_participation'); if (access.error || !access.data) throw Error('غير مصرح');
    if (data.id) {
      if (!data.expected) throw Error('أعد فتح الصندوق');
      const r = await context.supabase.from('school_participation_boxes').update(data.box).eq('id', data.id).eq('updated_at', data.expected).select('id').maybeSingle();
      if (r.error || !r.data) throw Error('تعذر الحفظ أو تغير الصندوق؛ حدّث القائمة وحاول مجددًا'); return r.data;
    }
    const r = await context.supabase.from('school_participation_boxes').insert({ ...data.box, owner_id: context.userId }).select('id').single();
    if (r.error) throw Error('تعذر إنشاء الصندوق'); return r.data;
  });
export const updateParticipation = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => z.object({ id: z.string().uuid(), expected: z.string(), status: z.enum(STATES), category: z.string().trim().max(100), internal_note: z.string().trim().max(2000) }).parse(x))
  .handler(async ({ data, context }) => {
    const { id, expected, ...patch } = data;
    const r = await context.supabase.from('school_participations').update(patch).eq('id', id).eq('updated_at', expected).select('id').maybeSingle();
    if (r.error || !r.data) throw Error('تعذر الحفظ أو تغيرت المشاركة؛ حدّث القائمة'); return { saved: true };
  });
export const deleteParticipationBox = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => z.object({ id: z.string().uuid(), expected: z.string().datetime({ offset: true }) }).parse(x))
  .handler(async ({ data, context }) => {
    const r = await context.supabase.rpc('delete_school_participation_box', { _id: data.id, _expected: data.expected });
    if (r.error || r.data !== true) throw Error('تعذر حذف الصندوق أو تغيّرت بياناته؛ حدّث القائمة وحاول مجددًا');
    return { deleted: true };
  });
const tokenInput = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) });
export type PublicBox = { title: string; description: string; audience: string; kind: string; starts_at: string; ends_at: string; is_open: boolean; name_mode: 'optional' | 'required' | 'anonymous'; school_name: string; school_logo: string };
export const getParticipationBox = createServerFn({ method: 'GET' }).inputValidator((x: unknown) => tokenInput.parse(x)).handler(async ({ data }) => {
  const r = await publicClient().rpc('school_participation_info', { _token: data.token });
  if (r.error || !r.data) throw Error('الرابط غير متاح'); return r.data as PublicBox;
});
export const submitParticipation = createServerFn({ method: 'POST' }).inputValidator((x: unknown) => submissionSchema.parse(x)).handler(async ({ data }) => {
  if (data.website) throw Error('تعذر الإرسال');
  const info = await publicClient().rpc('school_participation_info', { _token: data.token });
  if (info.error || !info.data) throw Error('الرابط غير متاح');
  const box = info.data as PublicBox;
  if (!box.is_open || Date.now() < Date.parse(box.starts_at) || Date.now() >= Date.parse(box.ends_at)) throw Error('استقبال المشاركات مغلق أو خارج موعده');
  if (box.name_mode === 'required' && !data.name) throw Error('اكتب الاسم');
  const key = process.env['SUPABASE_SERVICE_ROLE_KEY']; if (!key) throw Error('تعذر الإرسال');
  const ip = getRequestHeader('cf-connecting-ip') || getRequestHeader('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const hmac = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', hmac, new TextEncoder().encode(ip));
  const clientHash = Array.from(new Uint8Array(signature), x => x.toString(16).padStart(2, '0')).join('');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const r = await supabaseAdmin.rpc('submit_school_participation', { _token: data.token, _submission: data.submissionId, _name: data.name, _body: data.body, _client_hash: clientHash });
  if (r.error) {
    if (r.error.message.includes('Duplicate')) throw Error('تم استلام هذه المشاركة سابقًا');
    if (r.error.message.includes('wait')) throw Error('انتظر قليلًا قبل إرسال مشاركة أخرى');
    throw Error('تعذر الإرسال؛ تحقق من موعد الاستقبال وحاول مجددًا');
  }
  return { saved: true };
});