import asyncio,json,csv,io
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/eval-team')
async def run(browser,vp,tag):
 ctx=await signed_in_context(browser,viewport=vp);page=await ctx.new_page();errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 try:
  await page.goto('http://localhost:8080/external-eval',wait_until='domcontentloaded')
  team=page.get_by_role('region',name='لوحة الفريق',exact=True)
  await expect(page.get_by_role('button',name='لوحة المتابعة',exact=True)).to_be_visible()
  await expect(team.get_by_role('table',name='جدول لوحة الفريق',exact=True)).to_be_visible()
  await expect(team.get_by_role('status')).to_have_count(0)
  table=team.get_by_role('table',name='جدول لوحة الفريق',exact=True)
  rows=await table.get_by_role('row').count();assert rows>1
  data=await page.evaluate('''async()=>{const {supabase}=await import('/src/integrations/supabase/client.ts');const r=await supabase.rpc('eval_team_overview');if(r.error)throw Error(r.error.message);return r.data}''')
  print(tag,'real team rows',len(data))
  visits=await page.evaluate('''async()=>{const {supabase}=await import('/src/integrations/supabase/client.ts');const r=await supabase.from('platform_last_visits').select('user_id,visited_at');if(r.error)throw Error(r.error.message);return r.data}''')
  assert len(visits)>0;print(tag,'automatic platform visit recorded')
  assert sum(r['assigned'] for r in data)==138
  assert sum(r['files'] for r in data)==264
  await page.screenshot(path=str(OUT/(tag+'-team.png')))
  assert rows==len(data)+1
  for r in data:
   tr=team.get_by_test_id('team-'+r['user_id'])
   await expect(tr.get_by_role('button',name=r['name'],exact=True)).to_be_visible()
  for label in ['المسند له','ما بدأه','بشواهد','أرسله للمراجعة','المعتمد','المعاد للاستكمال','المتأخر','عدد الملفات','آخر نشاط','آخر دخول']:
   await table.get_by_role('button',name=label,exact=True).click()
  # Explicit numeric descending sort: first click sets ascending, next descending.
  await table.get_by_role('button',name='المسند له',exact=True).click()
  await table.get_by_role('button',name='المسند له ↑',exact=True).click()
  await expect(table.get_by_role('columnheader').filter(has=page.get_by_role('button',name='المسند له ↓',exact=True))).to_have_attribute('aria-sort','descending')
  async with page.expect_download() as d:
   await team.get_by_role('button',name='تصدير CSV',exact=True).click()
  download=await d.value;dest=OUT/(tag+'.csv');await download.save_as(dest)
  text=dest.read_text(encoding='utf-8-sig');parsed=list(csv.reader(io.StringIO(text)));assert len(parsed)==rows;assert len(parsed[0])==12
  counts=[int(r[1]) for r in parsed[1:]];assert counts==sorted(counts,reverse=True)
  print(tag,'CSV valid',len(parsed)-1,'rows; numeric sort correct')
  person=next(r for r in data if r['assigned']>0)
  await team.get_by_label('بحث باسم الموظف أو الوظيفة',exact=True).fill(person['name'])
  await expect(table.get_by_role('row')).to_have_count(2)
  await team.get_by_label('بحث باسم الموظف أو الوظيفة',exact=True).fill('')
  await expect(table.get_by_role('row')).to_have_count(rows)
  await team.get_by_role('button',name='معاينة وطباعة الفريق',exact=True).click()
  dialog=page.get_by_role('dialog',name='معاينة طباعة لوحة الفريق',exact=True)
  await expect(dialog.get_by_role('table',name='جدول الفريق للطباعة',exact=True)).to_be_visible()
  await page.evaluate('window.print=()=>{}')
  await dialog.get_by_role('button',name='طباعة الفريق / حفظ PDF',exact=True).click()
  await expect(page.get_by_role('button',name='طباعة الآن',exact=True)).to_be_visible()
  await page.emulate_media(media='print')
  await page.pdf(path=str(OUT/(tag+'.pdf')),prefer_css_page_size=True,print_background=True)
  await page.emulate_media(media='screen')
  await expect(page.get_by_role('button',name='إغلاق الطباعة',exact=True)).to_have_count(0)
  await dialog.screenshot(path=str(OUT/(tag+'-preview.png')))
  await dialog.get_by_role('button',name='إغلاق معاينة الفريق',exact=True).click()
  await team.get_by_role('button',name=person['name'],exact=True).click()
  await expect(page.get_by_role('region',name='جميع سجلات الموظف',exact=True)).to_be_visible()
  assert not errors,errors
  print(tag,'person records and preview OK')
 except Exception:
  print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/(tag+'-failure.png')));raise
 finally:await ctx.close()
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  await run(b,{'width':1280,'height':1800},'desktop')
  await run(b,{'width':393,'height':852},'mobile')
  ctx=await b.new_context();page=await ctx.new_page();await page.goto('http://localhost:8080/',wait_until='domcontentloaded')
  result=await page.evaluate('''async()=>{const {supabase}=await import('/src/integrations/supabase/client.ts');const r=await supabase.rpc('eval_team_overview');return {data:r.data,error:!!r.error}}''')
  assert result['error'] and result['data'] is None;print('anonymous team access rejected')
  await ctx.close();await b.close()
asyncio.run(main())
