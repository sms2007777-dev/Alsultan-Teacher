# يتطلب بيانات تجريبية مؤقتة: مادة معتمدة بمعرّف bbbbbbbb-0000-4000-8000-000000000001 بناتجين ودرسين للصف الخامس، تُحذف بعد التجربة مع الاختبارين والإجراء.
import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/remedy');OUT.mkdir(parents=True,exist_ok=True)
expect.set_options(timeout=15000)
LIST='bbbbbbbb-0000-4000-8000-000000000001';O1='bbbbbbbb-0000-4000-8000-000000000011';O2='bbbbbbbb-0000-4000-8000-000000000012'
L1='bbbbbbbb-0000-4000-8000-000000000031';L2='bbbbbbbb-0000-4000-8000-000000000032'
TITLE='اختبار العلاج التجريبي'
async def main():
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(headless=True)
  ctx=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  page=await ctx.new_page()
  page.on('pageerror',lambda e:print('PAGEERROR',e))
  page.on('dialog',lambda d:asyncio.ensure_future(d.accept()))
  try:
   await page.goto('http://localhost:8080/teacher-work/diagnostics',wait_until='domcontentloaded')
   async with page.expect_request('**/rest/v1/rpc/diagnostic_test_context') as rp:
    await page.get_by_role('button',name='إنشاء اختبار',exact=True).click()
   req=await rp.value;h=await req.all_headers();base=req.url.rsplit('/rpc/',1)[0]
   h={k:v for k,v in h.items() if k in ('authorization','apikey')};h['content-type']='application/json'
   async def rpc(name,data,ok=True):
    r=await ctx.request.post(base+'/rpc/'+name,headers=h,data=data)
    if ok: assert r.ok,(name,r.status,await r.text())
    t=await r.text();return json.loads(t) if t else None
   data={'list_id':LIST,'grade':5,'kind':'judgment','occasion':'unit_end','title':TITLE,'academic_year':1448,'sections':['1'],'lessons':[L1,L2],'include_previous':False,
    'questions':[{'text':'أي مما يلي محلول؟','marks':'4','qtype':'essay','bank_id':'','outcomes':[{'id':O1,'prior':False}]},{'text':'اذكر تحولًا للطاقة.','marks':'4','qtype':'essay','bank_id':'','outcomes':[{'id':O2,'prior':False}]}]}
   tid=(await rpc('save_diagnostic_test',{'_id':None,'_expected':0,'_data':data,'_approve':True}))['id']
   ids={'tests':[tid]};(OUT/'ids.json').write_text(json.dumps(ids))
   det=await rpc('diagnostic_test_detail',{'_id':tid})
   await rpc('prepare_diagnostic_application',{'_test':tid,'_methods':['manual'],'_config':[{'id':q['id'],'type':'essay'} for q in det['questions']]})
   app=await rpc('diagnostic_application_detail',{'_test':tid})
   q1,q2=[q['id'] for q in app['application']['questions']]
   st=app['students'][:5];assert len(st)>=4,len(st)
   A,B=st[0],st[1]
   for i,s in enumerate(st): await rpc('save_diagnostic_marks',{'_test':tid,'_student':s['id'],'_expected':0,'_scores':{q1:[0,1,4,4,4][i],q2:4}})
   sec=A['section']
   await page.reload(wait_until='domcontentloaded')
   await page.get_by_role('button',name='التشخيص',exact=True).click()
   await expect(page.get_by_test_id('section-row').filter(has_text='علوم تجريبي للعلاج')).to_be_visible()
   await expect(page.get_by_test_id('weak-outcome')).to_have_count(0)
   print('check 1 ok: صفحة التشخيص تعرض مقارنة الفصول دون ناتج ضعيف على مستوى المدرسة')
   await page.get_by_role('tab',name='الفصل',exact=True).click()
   await page.get_by_label('اختبار التشخيص',exact=True).select_option(tid)
   await page.get_by_label('فصل التشخيص',exact=True).select_option(sec)
   row=page.get_by_test_id('class-outcome').filter(has_text='يصنف المواد')
   await expect(row).to_contain_text('خلل فردي');await expect(row).to_contain_text('خطة علاجية فردية')
   await expect(row).to_contain_text(A['name']);await expect(row).to_contain_text(B['name'])
   await expect(page.get_by_test_id('class-outcome').filter(has_text='يشرح تحولات').get_by_role('button',name='إنشاء إجراء علاجي')).to_have_count(0)
   await page.get_by_role('tab',name='الطالب',exact=True).click()
   await page.get_by_label('طالب التشخيص',exact=True).select_option(A['id'])
   await expect(page.get_by_test_id('student-gap')).to_have_count(1)
   print('check 2 ok: الفصل يصنف الخلل فرديًا بأسماء الطالبين، والطالب يرى الناتج الذي لم يتقنه فقط')
   await page.get_by_role('tab',name='الفصل',exact=True).click()
   await row.get_by_role('button',name='إنشاء إجراء علاجي',exact=True).click()
   dlg=page.get_by_role('dialog',name='إنشاء إجراء علاجي',exact=True)
   await expect(dlg.get_by_label('نوع الإجراء',exact=True)).to_have_value('individual')
   await expect(dlg.get_by_role('checkbox',checked=True)).to_have_count(2)
   await expect(dlg).to_contain_text('يصنف المواد');await expect(dlg).to_contain_text(A['name']);await expect(dlg).to_contain_text('٠٪')
   await dlg.get_by_label('المسؤول',exact=True).fill('معلم تجريبي')
   await dlg.get_by_label('تاريخ البدء',exact=True).fill('2026-12-01');await dlg.get_by_label('تاريخ إعادة القياس',exact=True).fill('2026-12-10')
   await dlg.screenshot(path=OUT/'dialog.png')
   await dlg.get_by_role('button',name='حفظ الإجراء',exact=True).click()
   await expect(row).to_contain_text('١ إجراء قائم')
   print('check 3 ok: الإجراء عُبّئ تلقائيًا بالطالبين والناتج ونسبته ونوعه المقترح، وحُفظ')
   await page.get_by_role('tab',name='العلاج والمتابعة',exact=True).click()
   card=page.get_by_test_id('remedy-action')
   await expect(card).to_have_count(1);await expect(card).to_contain_text('خطة علاجية فردية')
   await expect(page.get_by_test_id('remedy-alert').filter(has_text='تجاوز تاريخ إعادة القياس')).to_have_count(1)
   await card.get_by_label('حالة الإجراء الحالي',exact=True).select_option('active')
   await card.get_by_role('button',name='حفظ التعديل',exact=True).click()
   await expect(card.get_by_role('button',name='حفظ التعديل')).to_have_count(0)
   await card.get_by_role('button',name='اختبار إعادة قياس',exact=True).click()
   await expect(card).to_contain_text('مسودة؛ راجعه واعتمده')
   fu=await rpc('diagnostic_followup',{'_year':1448});act=[a for a in fu['actions'] if a['test_id']==tid][0]
   rid=act['remeasure']['id'];ids['tests'].append(rid);ids['action']=act['id'];(OUT/'ids.json').write_text(json.dumps(ids))
   rd=await rpc('diagnostic_test_detail',{'_id':rid})
   assert rd['test']['kind']=='remeasure' and len(rd['questions'])>=1,rd
   assert all([o['id'] for o in q['outcomes']]==[O1] and q['bank_id'] for q in rd['questions']),rd['questions']
   print('check 4 ok: تنبيه تجاوز تاريخ إعادة القياس ظهر، واختبار إعادة القياس أُنشئ للناتج نفسه بـ',len(rd['questions']),'سؤال مقترح من البنك')
   pay={'list_id':LIST,'grade':5,'kind':'remeasure','occasion':'','title':rd['test']['title'],'academic_year':1448,'sections':rd['test']['sections'],'lessons':[l['id'] for l in rd['lessons']],'include_previous':False,
    'questions':[{'text':q['text'],'marks':str(q['marks']),'qtype':q['qtype'],'bank_id':q['bank_id'],'outcomes':q['outcomes']} for q in rd['questions']]}
   await rpc('save_diagnostic_test',{'_id':rid,'_expected':rd['test']['version'],'_data':pay,'_approve':True})
   rd=await rpc('diagnostic_test_detail',{'_id':rid})
   await rpc('prepare_diagnostic_application',{'_test':rid,'_methods':['manual'],'_config':[{'id':q['id'],'type':'essay'} for q in rd['questions']]})
   rapp=await rpc('diagnostic_application_detail',{'_test':rid})
   assert sorted(s['id'] for s in rapp['students'])==sorted([A['id'],B['id']]),rapp['students']
   rq=rapp['application']['questions']
   await rpc('save_diagnostic_marks',{'_test':rid,'_student':A['id'],'_expected':0,'_scores':{q['id']:q['marks'] for q in rq}})
   await rpc('save_diagnostic_marks',{'_test':rid,'_student':B['id'],'_expected':0,'_scores':{q['id']:q['marks']/4 for q in rq}})
   await page.reload(wait_until='domcontentloaded')
   await page.get_by_role('button',name='التشخيص',exact=True).click()
   await page.get_by_role('tab',name='العلاج والمتابعة',exact=True).click()
   rows=card.get_by_test_id('compare-row')
   await expect(rows.filter(has_text=A['name'])).to_contain_text('متقن بعد العلاج')
   await expect(rows.filter(has_text=B['name'])).to_contain_text('ثابت')
   await expect(card.get_by_test_id('outcome-change')).to_have_text('متقن بعد العلاج')
   await expect(page.get_by_test_id('remedy-alert').filter(has_text='تجاوز تاريخ')).to_have_count(0)
   board=page.get_by_test_id('board-row').filter(has_text='علوم تجريبي للعلاج')
   await expect(board).to_have_count(1)
   await card.screenshot(path=OUT/'compare.png')
   print('check 5 ok: إعادة القياس للطالبين أنفسهما، والمقارنة: متقن بعد العلاج / ثابت، ولوحة الوكيل تعرض المادة:',' | '.join((await board.inner_text()).split()))
   await page.set_viewport_size({'width':393,'height':852})
   assert await page.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')<=1
   await page.screenshot(path=OUT/'mobile.png')
   await page.set_viewport_size({'width':1280,'height':1800})
   print('check 6 ok: شاشة العلاج على الجوال بلا تجاوز أفقي')
   await page.goto('http://localhost:8080/teacher-work/results',wait_until='domcontentloaded')
   await page.get_by_role('button',name='الخطط العلاجية والدعم').click()
   plans=page.get_by_test_id('diagnostic-plan')
   await expect(plans).to_have_count(2)
   pa=plans.filter(has_text=A['name']);await expect(pa).to_contain_text('مصدر التشخيص: اختبار تشخيصي')
   await pa.get_by_role('button',name='إعداد الخطة',exact=True).click()
   ed=page.get_by_role('dialog',name='إعداد واعتماد الخطة العلاجية',exact=True)
   await expect(ed.get_by_role('checkbox',name='اختبار تشخيصي')).to_be_checked()
   await expect(ed).to_contain_text('نسبة إتقان الناتج في الاختبار التشخيصي')
   await ed.screenshot(path=OUT/'plan.png')
   await ed.get_by_role('button',name='حفظ الخطة').click()
   await expect(page.get_by_text('حُفظت الخطة',exact=True)).to_be_visible()
   print('check 7 ok: خطتان فرديتان داخل «الخطط العلاجية» تحت «من الاختبارات التشخيصية» بالنموذج نفسه، وحُفظت إحداهما')
   await page.goto('http://localhost:8080/performance/impact',wait_until='domcontentloaded')
   im=page.get_by_test_id('impact-diagnostic').filter(has_text='يصنف المواد')
   await expect(im).to_contain_text('متقن بعد العلاج')
   await im.get_by_role('button',name='فتح في قياس الأثر',exact=True).click()
   await expect(page.get_by_text('فُتحت نتائج قبل العلاج وبعده')).to_be_visible()
   await page.screenshot(path=OUT/'impact.png')
   print('check 8 ok: نتائج قبل العلاج وبعده ظهرت في صفحة قياس الأثر وفُتحت فيها')
  except Exception:
   print('URL',page.url);print((await page.locator('body').aria_snapshot())[:6000]);await page.screenshot(path=OUT/'failure.png');raise
  finally:
   await browser.close()
asyncio.run(main())
