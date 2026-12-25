# Run after lovable auth-session --json --self; copy into its own /tmp/browser folder.
import asyncio,json,os,uuid
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
expect.set_options(timeout=20000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  session=json.load(open('/root/.cache/lovable-auth/session.json'))
  headers={'apikey':os.environ['SUPABASE_PUBLISHABLE_KEY'],'Authorization':'Bearer '+session['access_token'],'Content-Type':'application/json','Prefer':'return=representation'}
  base=os.environ['SUPABASE_URL']+'/rest/v1/'
  async def api(method,path,data=None,ok=True):
   r=await ctx.request.fetch(base+path,method=method,headers=headers,**({'data':json.dumps(data)} if data is not None else {}))
   val=await r.json() if r.status!=204 else None
   if ok and not r.ok: raise AssertionError(f'{method} {path}: {r.status} {val}')
   return val
  page=await ctx.new_page();page.on('pageerror',lambda e:print('PAGEERROR',e))
  ids=[]
  try:
   for a,b,n in [('محمد احمد علي سالم','محمد احمد علي خالد',3),('محمد احمد','محمد احمد',2),('محمد احمد علي سالم','محمد علي احمد خالد',2)]:
    assert await api('POST','rpc/result_name_overlap',{'_a':a,'_b':b})==n
   print('check 1 ok: three ordered parts, two insufficient parts, and reordered names')
   n1='أحمد باسم صابر علي';n2='أدم صفوت عبدالعظيم عشماوى';n3='طالب مؤقت غير مطابق '+uuid.uuid4().hex
   plan={'id':'test-'+uuid.uuid4().hex,'type':'rem','title':'خطة دعم تجريبية','students':[n2],'status':'active','official':{'diagnosis':'تشخيص محفوظ'},'sessions':[]}
   row={'title':'تحليل توزيع تجريبي '+uuid.uuid4().hex,'subject':'الرياضيات','grade':'رابع الكل','section':'رابع الكل','exam_type':'اختبار فتري','max_score':60,'students':[{'name':n1,'score':0},{'name':n2,'score':None},{'name':n3,'score':34}],'wizard':{'info':{'year':'اختبار مؤقت','term':'الأول','period':'p1','teacher':''},'set':{'mode':'single','max':60,'count':1},'classes':[{'name':'رابع الكل','st':[{'n':n1,'a':0,'b':None},{'n':n2,'a':None,'b':None},{'n':n3,'a':34,'b':None}]}],'plans':[plan],'notes':'ملاحظة محفوظة','recs':'توصية محفوظة'}}
   result=await api('POST','rpc/save_distributed_result',{'_id':None,'_expected':None,'_row':row});ids=result['ids']
   assert len(ids)==3, result
   analyses=await api('GET','result_analyses?id=in.('+','.join(ids)+')&select=*')
   assert sorted(a['grade'] for a in analyses)==['رابع غير مطابق','رابع ١','رابع ٢']
   flat=[s for a in analyses for s in a['students']]
   assert sorted(flat,key=lambda s:s['name'])==sorted(row['students'],key=lambda s:s['name'])
   assert [p for a in analyses for p in a['wizard']['plans']]==[plan]
   assert next(a for a in analyses if a['wizard']['plans'])['grade']=='رابع ٢'
   assert all(a['wizard']['notes']=='ملاحظة محفوظة' for a in analyses)
   print('check 2 ok: automatic class split, zero/null scores, unresolved partition and exact preserved individual plan')
   unresolved=next(a for a in analyses if a['grade']=='رابع غير مطابق')
   target=(await api('GET','communication_contacts?student_name=eq.عبدالرحمن امين غسان محمود&select=id'))[0]['id']
   batch=await api('POST','rpc/result_distribution_begin',{})
   merged=await api('POST','rpc/result_distribution_step',{'_id':unresolved['id'],'_backup':batch['backup'],'_overrides':[{'analysisId':unresolved['id'],'sourceName':n3,'studentId':target}]})
   after=await api('GET','result_analyses?id=in.('+','.join(ids)+')&select=*')
   assert len([a for a in after if a['grade']=='رابع ١' and a['students']])==1
   assert sorted([s for a in after for s in a['students']],key=lambda s:s['name'])==sorted(row['students'],key=lambda s:s['name'])
   assert len(next(a for a in after if a['grade']=='رابع ١')['students'])==2
   assert [p for a in after for p in a['wizard']['plans']]==[plan]
   print('check 2b ok: manual review appends into existing class without replacing students or duplicating analysis')
   rejected=await api('POST','rpc/save_distributed_result',{'_id':ids[0],'_expected':'2000-01-01T00:00:00Z','_row':row},ok=False)
   assert isinstance(rejected,dict) and rejected.get('code')=='P0001',rejected
   print('check 3 ok: stale save rejected')
   await page.goto('http://localhost:8080/teacher-work/results',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='توزيع الطلاب ومراجعة المطابقة',exact=True)).to_be_visible()
   await page.get_by_role('button',name='توزيع الطلاب ومراجعة المطابقة',exact=True).click()
   await expect(page.get_by_role('heading',name='توزيع الطلاب ومراجعة المطابقة',exact=True)).to_be_visible()
   await expect(page.get_by_role('button',name='تطبيق توزيع الفصول',exact=True)).to_be_enabled()
   await page.screenshot(path=str(OUT/'review.png'))
   print('check 4 ok: admin review and protected distribution control')
  except Exception:
   print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally:
   if ids:
    (OUT/'fixture-ids.json').write_text(json.dumps(ids))
    await api('DELETE','result_analyses?id=in.('+','.join(ids)+')')
   await browser.close()
asyncio.run(main())
