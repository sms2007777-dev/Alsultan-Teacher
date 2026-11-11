import { createServerFn } from '@tanstack/react-start';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { Database } from '@/integrations/supabase/types';
import { parentPartnershipSchema } from './parent-partnership';
const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
async function hash(token: string) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))), x => x.toString(16).padStart(2, '0')).join(''); }
function publicClient() {
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'], url = process.env['SUPABASE_URL'];
  if (!key || !url) throw Error('تعذر الاتصال');
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => { const headers = new Headers(init?.headers); if (key.startsWith('sb_') && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization'); headers.set('apikey', key); return fetch(input, { ...init, headers }); } } });
}
export const parentPartnershipLink = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((x: { registerId: string; open: boolean }) => z.object({ registerId: z.string().uuid(), open: z.boolean() }).parse(x)).handler(async ({ data, context }) => {
  const access = await context.supabase.rpc('can_manage_community');
  if (access.error || !access.data) throw Error('لا تملك صلاحية إدارة الشراكة');
  const token = crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
  const r = await context.supabase.from('community_registers').update({ parent_survey_hash: await hash(token), parent_survey_open: data.open, parent_survey_expires_at: new Date(Date.now() + 180 * 86400000).toISOString() }).eq('id', data.registerId).select('id').single();
  if (r.error) throw Error('تعذر تحديث رابط الاستبيان');
  return { token: data.open ? token : null };
});
export const getParentPartnershipSurvey = createServerFn({ method: 'POST' }).inputValidator((x: { token: string }) => z.object({ token: tokenSchema }).parse(x)).handler(async ({ data }) => {
  const r = await publicClient().rpc('parent_partnership_info', { _hash: await hash(data.token) });
  if (r.error) throw Error('رابط الاستبيان مغلق أو منتهي');
  return r.data as { year: string; school: string };
});
export const submitParentPartnership = createServerFn({ method: 'POST' }).inputValidator((x: { token: string; submissionId: string; answers: unknown }) => z.object({ token: tokenSchema, submissionId: z.string().uuid(), answers: parentPartnershipSchema }).parse(x)).handler(async ({ data }) => {
  const r = await publicClient().rpc('parent_partnership_submit', { _hash: await hash(data.token), _submission: data.submissionId, _answers: data.answers });
  if (r.error) throw Error('تعذر الإرسال؛ تحقق من بقاء رابط الاستبيان مفتوحًا');
  return { saved: true };
});