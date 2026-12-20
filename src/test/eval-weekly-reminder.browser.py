import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/eval-weekly')
AR=str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩')
async def run(b,vp,tag):
 ctx=await signed_in_context(b,viewport=vp);page=await ctx.new_page();errs=[];page.on('pageerror',lambda e:errs.append(str(e)));writes=[]
 async def patch(route):
  req=route.request
  if req.method=='PATCH':
   body=json.loads(req.post_data or '{}');writes.append(body)
   await route.fulfill(status=200,content_type='application/json',body=json.dumps([{'weekly_reminder':body.get('weekly_reminder')}]))
  else: await route.continue_()
 await page.route('**/rest/v1/eval_settings*',patch)
 try:
  await page.goto('http://localhost:8080/external-eval',wait_until='domcontentloaded')
  await page.get_by_role('button',name='الأدوار والمسؤوليات',exact=True).click()
  box=page.get_by_role('region',name='التذكير الأسبوعي',exact=True)
  sw=box.get_by_role('switch',name='تشغيل التذكير الأسبوعي',exact=True)
  await expect(sw).to_be_visible()
  r=await page.evaluate('''async()=>{const {supabase}=await import('/src/integrations/supabase/client.ts');const [w,q,a,e,run]=await Promise.all([supabase.rpc('eval_weekly_summary'),supabase.from('eval_requirements').select('*'),supabase.from('eval_assignees').select('*'),supabase.from('eval_evidence').select('*'),supabase.rpc('eval_weekly_reminder')]);if(w.error)throw Error(w.error.message);return {w:w.data,reqs:q.data,asg:a.data,evs:e.data,runError:!!run.error}}''')
  assert r['runError'],'a signed-in user must not be able to trigger the reminder'
  w=r['w'];s=w['summary'];reqs={x['id']:x for x in r['reqs'] if not x['archived']};today=s['to']
  covered={e['req_id'] for e in r['evs'] if not e['superseded']}
  assert {x['id'] for x in s['pending']}=={i for i,x in reqs.items() if x['status']=='submitted'}
  assert {x['id'] for x in s['overdue']}=={i for i,x in reqs.items() if x['status']!='completed' and x['due_date'] and x['due_date']<today}
  need={}
  for a in r['asg']:
   q=reqs.get(a['req_id'])
   if q and q['status']!='completed' and q['id'] not in covered: need.setdefault(a['user_id'],set()).add(q['id'])
  assert {p['user_id']:p['uncovered'] for p in s['no_upload']}=={u:len(v) for u,v in need.items()},'no-upload list'
  assert w['recipients']>=len(need)
  print(tag,'enabled',w['enabled'],'next',w['next_run'],'off',w['next_off'],'recipients',w['recipients'],'done',s['done'],'no_upload',len(s['no_upload']),'pending',len(s['pending']),'overdue',len(s['overdue']))
  for key,val in [('weekly-no-upload',len(s['no_upload'])),('weekly-pending',len(s['pending'])),('weekly-overdue',len(s['overdue']))]:
   await expect(box.get_by_test_id(key)).to_have_text('('+str(val).translate(AR)+')')
  await expect(box.get_by_test_id('weekly-done-ملفات مرفوعة')).to_have_text(str(s['done']['files']).translate(AR))
  await expect(sw).to_have_attribute('aria-checked','true' if w['enabled'] else 'false')
  await expect(box.get_by_test_id('weekly-next')).to_contain_text('الإرسال القادم' if w['enabled'] and not w['next_off'] else ('متوقف' if not w['enabled'] else 'التقويم المدرسي'))
  await sw.click()
  await expect(sw).to_have_attribute('aria-checked','false' if w['enabled'] else 'true')
  assert writes and writes[0]['weekly_reminder']==(not w['enabled']),writes
  if w['enabled']: await expect(box.get_by_test_id('weekly-next')).to_contain_text('متوقف')
  if s['pending']:
   await box.get_by_text('ما ينتظر الاعتماد').click()
   await expect(box.get_by_role('button',name=s['pending'][0]['title'],exact=True).first).to_be_visible()
  await page.screenshot(path=str(OUT/(tag+'.png')),full_page=False)
  assert not errs,errs;print(tag,'weekly reminder setting and summary OK')
 except Exception:
  print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/(tag+'-failure.png')));raise
 finally:await ctx.close()
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  await run(b,{'width':1280,'height':1800},'desktop');await run(b,{'width':393,'height':852},'mobile')
  c=await b.new_context();page=await c.new_page();await page.goto('http://localhost:8080/',wait_until='domcontentloaded')
  r=await page.evaluate('''async()=>{const {supabase}=await import('/src/integrations/supabase/client.ts');const [a,b,c]=await Promise.all([supabase.rpc('eval_weekly_summary'),supabase.rpc('eval_weekly_reminder'),supabase.rpc('eval_weekly_digest',{_today:'2026-12-20'})]);return [a,b,c].map(x=>!!x.error&&x.data===null)}''');assert all(r),r;print('anonymous weekly functions rejected');await b.close()
asyncio.run(main())
