import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/eval-heatmap')
ACTIONS=[('pending','بانتظار الاعتماد'),('unassigned','بلا مسؤول'),('undated','بلا موعد'),('overdue','متأخر'),('stalled','متوقف منذ أكثر من ٧ أيام بلا نشاط')]
async def run(b,vp,tag):
 ctx=await signed_in_context(b,viewport=vp);page=await ctx.new_page();errs=[];page.on('pageerror',lambda e:errs.append(str(e)))
 try:
  await page.goto('http://localhost:8080/external-eval',wait_until='domcontentloaded')
  section=page.get_by_role('region',name='إجراءات المدير وخريطة التغطية',exact=True)
  await expect(section.get_by_role('table',name='خريطة المجالات والموظفين',exact=True)).to_be_visible()
  result=await page.evaluate('''async()=>{const {supabase}=await import('/src/integrations/supabase/client.ts');const [d,r,a,e]=await Promise.all([supabase.rpc('eval_action_heatmap'),supabase.from('eval_requirements').select('*'),supabase.from('eval_assignees').select('*'),supabase.from('eval_evidence').select('*')]);if(d.error)throw Error(d.error.message);return {dash:d.data,reqs:r.data,asg:a.data,evs:e.data}}''')
  dash=result['dash'];reqs={r['id']:r for r in result['reqs'] if not r['archived']};asg=result['asg'];evs=result['evs']
  assert set(dash['actions']['pending'])=={r['id'] for r in reqs.values() if r['status']=='submitted'}
  assert set(dash['actions']['unassigned'])=={r['id'] for r in reqs.values() if not any(a['req_id']==r['id'] for a in asg)}
  assert set(dash['actions']['undated'])=={r['id'] for r in reqs.values() if not r['due_date']}
  print(tag,'actions',[(k,len(dash['actions'][k])) for k,l in ACTIONS])
  for key,label in ACTIONS:
   await expect(section.get_by_test_id('action-'+key)).to_have_text(str(len(dash['actions'][key])).translate(str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩')))
   await section.get_by_role('button',name=label,exact=True).click()
   await expect(page.get_by_role('heading',name=label,exact=True)).to_be_visible()
   await expect(page.get_by_text(str(len(dash['actions'][key])).translate(str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩'))+' متطلب',exact=True).filter(visible=True)).to_be_visible()
   await page.get_by_role('button',name='إغلاق',exact=True).click()
  table=section.get_by_role('table',name='خريطة المجالات والموظفين',exact=True)
  assert len(dash['domains'])>=4
  for cell in dash['cells']:
   actual={a['req_id'] for a in asg if a['user_id']==cell['user_id'] and a['req_id'] in cell['req_ids']};assert len(actual)==cell['total']
   covered=sum(any(e['req_id']==i and not e['superseded'] for e in evs) for i in actual);assert covered==cell['covered']
  cell=next(c for c in dash['cells'] if c['covered']>0)
  d=next(d for d in dash['domains'] if d['id']==cell['domain_id']);e=next(e for e in dash['employees'] if e['id']==cell['user_id']);label=d['title']+' — '+e['name']
  btn=table.get_by_role('button',name=label,exact=True)
  color=await btn.evaluate('(e)=>getComputedStyle(e).backgroundColor');assert color!='rgba(0, 0, 0, 0)',color
  await btn.click();await expect(page.get_by_role('heading',name=label,exact=True)).to_be_visible()
  await expect(page.get_by_text(str(cell['total']).translate(str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩'))+' متطلب',exact=True).filter(visible=True)).to_be_visible()
  await page.get_by_role('button',name='إغلاق',exact=True).click()
  await page.screenshot(path=str(OUT/(tag+'.png')))
  assert not errs,errs;print(tag,'heatmap cell counts, coverage colors, actions and lists OK')
 except Exception:
  print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/(tag+'-failure.png')));raise
 finally:await ctx.close()
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  await run(b,{'width':1280,'height':1800},'desktop');await run(b,{'width':393,'height':852},'mobile')
  c=await b.new_context();page=await c.new_page();await page.goto('http://localhost:8080/',wait_until='domcontentloaded')
  r=await page.evaluate('''async()=>{const {supabase}=await import('/src/integrations/supabase/client.ts');const r=await supabase.rpc('eval_action_heatmap');return {data:r.data,error:!!r.error}}''');assert r['error'] and r['data'] is None;print('anonymous heatmap rejected');await b.close()
asyncio.run(main())
