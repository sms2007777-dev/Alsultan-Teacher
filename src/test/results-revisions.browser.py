# Copy to its own /tmp/browser folder and run after lovable auth-session --json --self.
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
  headers={'apikey':os.environ['SUPABASE_PUBLISHABLE_KEY'],'Authorization':'Bearer '+session['access_token'],'Content-Type':'application/json'}
  base=os.environ['SUPABASE_URL']+'/rest/v1/'
  async def api(method,path,data=None,ok=True):
   r=await ctx.request.fetch(base+path,method=method,headers=headers,**({'data':json.dumps(data)} if data is not None else {}));v=await r.json() if r.status!=204 else None
   if ok and not r.ok: raise AssertionError(f'{path}: {r.status} {v}')
   return v
  aid=None; page=await ctx.new_page();page.on('pageerror',lambda e:print('PAGEERROR',e));page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR',m.text))
  year='تحقق '+uuid.uuid4().hex[:8];title='تحليل اختبار الحفظ '+year
  row={'title':title,'subject':'الرياضيات','grade':'رابع ١','section':'رابع ١','exam_type':'اختبار فتري','max_score':60,'students':[{'name':'طالب محفوظ تجريبي','score':0}],'wizard':{'info':{'year':year,'term':'الأول','period':'p1','subject':'الرياضيات','grade':'رابع ١','testType':'اختبار فتري','teacher':''},'set':{'mode':'single','count':1,'max':60,'pass':35,'near':10},'classes':[{'name':'رابع ١','st':[{'n':'طالب محفوظ تجريبي','a':0,'b':None}]}],'plans':[],'notes':'ملاحظة سابقة','recs':''}}
  async def current():return (await api('GET','result_analyses?id=eq.'+aid+'&select=*'))[0]
  async def block_defaults(route):
   if route.request.method in ['POST','PATCH']:await route.fulfill(status=200,content_type='application/json',body='{}')
   else:await route.continue_()
  await page.route('**/rest/v1/results_defaults*',block_defaults)
  try:
   result=await api('POST','rpc/save_result_revision',{'_id':None,'_expected':None,'_row':row});aid=result['id'];assert result['ids']==[aid]
   assigned=await api('GET','teacher_assignments?grade=eq.رابع&section=eq.١&subject=eq.الرياضيات&select=teacher_id')
   saved=await current();assert saved['teacher_ids'];assert saved['wizard']['info']['teacher']
   assert all(a['teacher_id'] in saved['teacher_ids'] for a in assigned)
   print('check 1 ok: unknown student saved in specified class; assigned teachers retained')
   url='http://localhost:8080/teacher-work/results?q='+title+'&resultYear='+year
   await page.goto(url,wait_until='domcontentloaded')
   await expect(page.get_by_text(title,exact=True)).to_be_visible();await page.get_by_text(title,exact=True).click()
   await expect(page.get_by_role('button',name='إدخال الدرجات',exact=False)).to_be_visible();await page.get_by_role('button',name='إدخال الدرجات',exact=False).click()
   await page.get_by_role('button',name='إضافة طالب',exact=True).click()
   await page.get_by_label('اسم الطالب الجديد',exact=True).fill('طالب مضاف غير موجود في الدليل')
   await page.get_by_label('درجة الطالب الجديد',exact=True).fill('47')
   await page.get_by_role('dialog').get_by_role('button',name='إضافة إلى كشف الدرجات',exact=True).click()
   async with page.expect_response(lambda r:'rpc/save_result_revision' in r.url and r.request.method=='POST') as response:
    await page.get_by_role('button',name='حفظ',exact=True).click()
   assert (await response.value).ok
   await expect(page.get_by_role('button',name='حفظ',exact=True)).to_be_enabled()
   saved=await current();assert saved['grade']=='رابع ١';assert saved['students']==[{'name':'طالب محفوظ تجريبي','score':0},{'name':'طالب مضاف غير موجود في الدليل','score':47}]
   assert len(await api('GET','result_analyses?wizard->info->>year=eq.'+year+'&select=id'))==1
   print('check 2 ok: browser add and save retain same id, class, zero and added score')
   rejected=await api('POST','rpc/save_result_revision',{'_id':None,'_expected':None,'_row':row},False);assert rejected['code']=='P0001'
   legacy=await api('POST','rpc/save_distributed_result',{'_id':None,'_expected':None,'_row':row},False);assert legacy['code']=='P0001'
   print('check 3 ok: duplicate without explicit choice rejected on both save paths')
   await page.get_by_role('button',name='رجوع',exact=True).click()
   await page.get_by_role('button',name='تحليل جديد',exact=True).click()
   await expect(page.get_by_placeholder('أو اكتب الصف',exact=True)).to_be_visible()
   await page.get_by_label('العام الدراسي',exact=False).fill(year)
   await page.get_by_role('combobox',name='الفصل الدراسي',exact=False).select_option(label='الأول')
   await page.get_by_role('combobox',name='المادة',exact=True).select_option(label='الرياضيات')
   await page.get_by_placeholder('أو اكتب الصف',exact=True).fill('رابع ١')
   await page.get_by_role('combobox',name='الفترة',exact=True).select_option('p1')
   await expect(page.get_by_role('heading',name='يوجد تحليل سابق لهذا الفصل',exact=True)).to_be_visible()
   await page.set_viewport_size({'width':393,'height':852})
   await expect(page.get_by_role('button',name='الاحتفاظ بالسابق بتاريخ قديم',exact=True)).to_be_visible()
   await page.screenshot(path=str(OUT/'duplicate.png'))
   await page.get_by_role('button',name='الاحتفاظ بالسابق بتاريخ قديم',exact=True).click()
   await page.get_by_role('button',name='إدخال الدرجات',exact=False).click()
   await page.get_by_role('button',name='إضافة طالب',exact=True).click()
   await page.get_by_label('اسم الطالب الجديد',exact=True).fill('طالب النسخة الجديدة')
   await page.get_by_label('درجة الطالب الجديد',exact=True).fill('55')
   await page.get_by_role('dialog').get_by_role('button',name='إضافة إلى كشف الدرجات',exact=True).click()
   async with page.expect_response(lambda r:'rpc/save_result_revision' in r.url and r.request.method=='POST') as response:
    await page.get_by_role('button',name='حفظ',exact=True).click()
   assert (await response.value).ok
   await expect(page.get_by_role('button',name='حفظ',exact=True)).to_be_enabled()
   old=await api('GET','result_analysis_history?analysis_id=eq.'+aid+'&select=*');assert len(old)==1;assert old[0]['payload']['analysis']['students']==saved['students'];assert 'نسخة سابقة بتاريخ' in old[0]['title']
   assert (await current())['students']==[{'name':'طالب النسخة الجديدة','score':55}]
   await page.get_by_role('button',name='رجوع',exact=True).click()
   await expect(page.get_by_role('button',name=old[0]['title'],exact=True)).to_be_visible();await page.get_by_role('button',name=old[0]['title'],exact=True).click()
   await expect(page.get_by_role('dialog').get_by_text('طالب مضاف غير موجود في الدليل',exact=True)).to_be_visible()
   await expect(page.get_by_role('dialog').get_by_role('button',name='حفظ',exact=True)).to_have_count(0)
   await page.screenshot(path=str(OUT/'history.png'))
   print('check 4 ok: mobile duplicate choice saves dated history with original scores; read-only history opens')
   latest=await current()
   stale=await api('POST','rpc/save_result_revision',{'_id':None,'_expected':None,'_row':row,'_previous':[{'id':aid,'updated_at':saved['updated_at']}],'_choice':'delete'},False);assert stale['code']=='P0001'
   result=await api('POST','rpc/save_result_revision',{'_id':None,'_expected':None,'_row':row,'_previous':[{'id':aid,'updated_at':latest['updated_at']}],'_choice':'delete'});assert result['id']==aid
   assert len(await api('GET','result_analysis_history?analysis_id=eq.'+aid+'&select=id'))==1
   print('check 5 ok: stale replacement rejected, delete choice replaces without adding history')
  except Exception:
   print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally:
   if aid:await api('DELETE','result_analyses?id=eq.'+aid)
   await browser.close()
asyncio.run(main())
