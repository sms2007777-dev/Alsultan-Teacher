# Copy to its own /tmp/browser folder and run after lovable auth-session --json --self.
import asyncio,json,os,re,uuid
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
expect.set_options(timeout=30000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  session=json.load(open('/root/.cache/lovable-auth/session.json'))
  headers={'apikey':os.environ['SUPABASE_PUBLISHABLE_KEY'],'Authorization':'Bearer '+session['access_token'],'Content-Type':'application/json'}
  base=os.environ['SUPABASE_URL']+'/rest/v1/'
  async def api(method,path,data=None):
   r=await ctx.request.fetch(base+path,method=method,headers=headers,**({'data':json.dumps(data)} if data is not None else {}));v=await r.json() if r.status!=204 else None
   if not r.ok: raise AssertionError(f'{path}: {r.status} {v}')
   return v
  page=await ctx.new_page();page.on('pageerror',lambda e:print('PAGEERROR',e))
  aid=None;year='تحقق '+uuid.uuid4().hex[:8]
  try:
   row={'title':'تحليل اختبار ربط الأسماء '+year,'subject':'الرياضيات','grade':'سادس ١','section':'سادس ١','exam_type':'اختبار فتري','max_score':60,
    'students':[{'name':'احمد محمد احمد وجيه العولقي','score':41},{'name':'طالب غير موجود في الدليل','score':30}],
    'wizard':{'info':{'year':year,'term':'الأول','period':'p1','subject':'الرياضيات','grade':'سادس ١'},'set':{'mode':'single','max':60,'count':1},'classes':[{'name':'سادس ١','st':[{'n':'احمد محمد احمد وجيه العولقي','a':41,'b':None},{'n':'طالب غير موجود في الدليل','a':30,'b':None}]}],'plans':[]}}
   result=await api('POST','rpc/save_result_revision',{'_id':None,'_expected':None,'_row':row});aid=result['id']
   saved=(await api('GET','result_analyses?id=eq.'+aid+'&select=*'))[0]
   m=saved['wizard']['distribution']['matches']
   assert [(x['sourceName'],x['name']) for x in m]==[('احمد محمد احمد وجيه العولقي','احمد محمد احمد العولقي')],m
   assert saved['students']==row['students'] and saved['grade']=='سادس ١'
   print('check 1 ok: saving links the longer name to the class student at once; unknown name stays unlinked; scores unchanged')
   await api('DELETE','result_analyses?id=eq.'+aid);aid=None
   await page.goto('http://localhost:8080/teacher-work/results',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='تحليل جديد',exact=True)).to_be_visible()
   for _ in range(40):
    fin=(await api('GET','result_analyses?id=eq.f8a79b9d-aacf-4dad-a351-95ed343e7f95&select=students'))[0]['students']
    score=next(s['score'] for s in fin if s['name']=='احمد محمد احمد العولقي')
    if score is not None: break
    await expect(page.get_by_text(re.compile('حُدّث .* تحليل نهائي'))).to_be_visible()
   assert score==92.5,score
   print('check 2 ok: derived final for Islamic studies now 92.5 (95 and 90)')
   await page.goto('http://localhost:8080/teacher-work/student-levels',wait_until='domcontentloaded')
   async def open_card(q,name):
    await page.get_by_label('بحث عن طالب',exact=True).fill(q)
    sel=page.get_by_label('اختيار الطالب',exact=True)
    await expect(sel.locator('option')).to_have_count(1)
    await expect(sel.locator('option')).to_contain_text(name)
    scope=page.get_by_label('اختيار الاختبار أو الفترة',exact=True)
    labels=await scope.locator('option').all_inner_texts()
    await scope.select_option(label=next(x for x in labels if 'نتائج الفترات' in x))
    return scope,labels
   row_of=lambda s:page.get_by_role('row').filter(has_text=s)
   scope,labels=await open_card('احمد محمد احمد العولقي','احمد محمد احمد العولقي')
   for subj,a,b in [('الدراسات الإسلامية','٩٥ / ١٠٠','٩٠ / ١٠٠'),('الرياضيات','٥٩ / ٦٠','٦٠ / ٦٠'),('اللغة العربية','٥٥ / ٦٠','٥٠ / ٦٠'),('العلوم','٥٧ / ٦٠','٥٥ / ٦٠')]:
    await expect(row_of(subj).get_by_role('cell',name=a,exact=True)).to_be_visible()
    await expect(row_of(subj).get_by_role('cell',name=b,exact=True)).to_be_visible()
   await page.screenshot(path=str(OUT/'awlaqi.png'))
   print('check 3 ok: العولقي shows both periods',labels)
   await scope.select_option(label=next(x for x in labels if 'الاختبار النهائي' in x))
   await expect(row_of('الدراسات الإسلامية')).to_contain_text('٩٢.٥')
   await expect(page.get_by_text('غير مرصودة')).to_have_count(0)
   await page.screenshot(path=str(OUT/'awlaqi-final.png'))
   print('check 4 ok: العولقي final card has no unrecorded subject')
   await open_card('حمد عارف صالح الثمنه ثالث','حمد عارف صالح الثمنه')
   await expect(row_of('اللغة الإنجليزية').get_by_role('cell',name='٦٠ / ٦٠',exact=True)).to_be_visible()
   await expect(row_of('اللغة الإنجليزية').get_by_role('cell',name='٥٥ / ٦٠',exact=True)).to_be_visible()
   await expect(row_of('العلوم').get_by_role('cell',name='٥٢ / ٦٠',exact=True)).to_be_visible()
   await page.screenshot(path=str(OUT/'hamad.png'))
   print('check 5 ok: حمد الثمنه English period 2 = 55 and science shown')
   await open_card('معاذ أيوب زاهد حسين','معاذ أيوب زاهد حسين')
   await expect(row_of('العلوم').get_by_role('cell',name='٥٣ / ٦٠',exact=True)).to_have_count(3)
   await expect(row_of('الدراسات الاجتماعية').get_by_role('cell',name='٩٢ / ١٠٠',exact=True)).to_be_visible()
   await open_card('محمد محمد _ اسماعيل','محمد محمد _ اسماعيل')
   await expect(row_of('اللغة الإنجليزية').get_by_role('cell',name='٥٢ / ٦٠',exact=True)).to_be_visible()
   await page.set_viewport_size({'width':393,'height':852})
   await expect(row_of('الرياضيات').get_by_role('cell',name='٤٣ / ٦٠',exact=True)).to_be_visible()
   await page.screenshot(path=str(OUT/'english-mobile.png'))
   print('check 6 ok: English-named students show their grades, also on mobile')
  except Exception:
   print('FAILED at',page.url);print((await page.locator('body').aria_snapshot())[:6000]);raise
  finally:
   if aid: await api('DELETE','result_analyses?id=eq.'+aid)
  await browser.close()
asyncio.run(main())
