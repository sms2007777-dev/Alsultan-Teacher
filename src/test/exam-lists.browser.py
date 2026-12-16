import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
expect.set_options(timeout=15000)
async def run(p,size,tag):
 browser=await p.chromium.launch(headless=True)
 context=await signed_in_context(browser,viewport=size)
 page=await context.new_page(); records=[]; errors=[]
 page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGEERROR',str(e))))
 async def intercept(route):
  req=route.request
  if req.method=='GET': await route.fulfill(json=records)
  elif req.method=='POST':
   data=req.post_data_json; assert data['kind']=='exam_doc'
   rec={'id':'fixture-1','kind':'exam_doc','created_at':'2026-12-15','data':data['data']}; records.append(rec); await route.fulfill(status=201,json=rec)
  elif req.method=='PATCH':
   records[0]['data']=req.post_data_json['data']; await route.fulfill(json=records[0])
  else: raise AssertionError('Unexpected write')
 await page.route('**/rest/v1/exam_records**',intercept)
 try:
  await page.goto('http://localhost:8080/exams',wait_until='domcontentloaded')
  await expect(page.get_by_role('button',name='المحاضر والنماذج',exact=True)).to_be_visible()
  await page.get_by_role('button',name='المحاضر والنماذج',exact=True).click()
  form=page.get_by_label('النموذج',exact=True)
  await expect(form.get_by_role('option')).to_have_count(46)
  await form.select_option(value='absence_by_subject')
  for i,subject in enumerate(['العلوم','الرياضيات','العلوم'],1):
   await page.get_by_role('button',name='إضافة صف',exact=True).click()
   await page.get_by_label(f'اسم الطالب ({i})',exact=True).fill(f'طالب تجريبي {i}')
   await page.get_by_label(f'المادة ({i})',exact=True).fill(subject)
   await page.get_by_label(f'الصف/ المستوى ({i})',exact=True).fill('الأول')
  await page.get_by_role('button',name='حفظ وطباعة',exact=True).click()
  doc=page.locator('.ex-preview-document')
  await expect(doc).to_contain_text('طالب تجريبي 3')
  await expect(doc.get_by_role('row').filter(has_text='عدد الطلبة الغائبين')).to_contain_text('٢')
  assert len(json.loads(records[0]['data']['rows']))==3
  await doc.screenshot(path=str(OUT/f'{tag}-absence.png'))
  await page.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
  await page.get_by_test_id('exam-doc-fixture-1').get_by_role('button',name='تعديل النموذج',exact=True).click()
  await expect(page.get_by_label('المادة (2)',exact=True)).to_have_value('الرياضيات')
  await page.get_by_label('اسم الطالب (2)',exact=True).fill('اسم معدّل')
  await page.get_by_role('button',name='حفظ التعديلات',exact=True).click()
  await expect(page.get_by_role('button',name='حفظ النموذج',exact=True)).to_be_enabled()
  assert json.loads(records[0]['data']['rows'])[1]['student']=='اسم معدّل'
  await page.reload(wait_until='domcontentloaded')
  await expect(page.get_by_role('button',name='المحاضر والنماذج',exact=True)).to_be_visible()
  await page.get_by_role('button',name='المحاضر والنماذج',exact=True).click()
  await form.select_option(value='absence_by_subject')
  await page.get_by_test_id('exam-doc-fixture-1').get_by_role('button',name='تعديل النموذج',exact=True).click()
  await expect(page.get_by_label('اسم الطالب (2)',exact=True)).to_have_value('اسم معدّل')
  await page.get_by_role('button',name='إلغاء التعديل',exact=True).click()
  print(tag,'check 1: saved, counted, edited and reopened after reload')
  options=await form.get_by_role('option').evaluate_all('(els)=>els.map(e=>({value:e.value,text:e.textContent}))')
  for option in options[9:24]:
   await form.select_option(value=option['value'])
   await page.get_by_role('button',name='طباعة فارغ',exact=True).click()
   await expect(doc).to_contain_text(option['text'])
   sheets=doc.locator('.ex-doc')
   await expect(doc.locator('.ph-title')).to_have_count(await sheets.count())
   await expect(doc).not_to_contain_text('1447')
   await expect(doc).not_to_contain_text('خالد شاكر المطيري')
   limit=197 if await doc.locator('.ex-doc-landscape').count() else 277
   for sheet in await sheets.all():
    box=await sheet.bounding_box()
    print(tag,option['value'],'height mm',round(box['height']/3.7795))
    assert box['height']/3.7795<=limit,(option['value'],box['height']/3.7795)
   if option['value'] in ['proctor_plan','papers_flow','markers']:
    await doc.screenshot(path=str(OUT/f'{tag}-{option["value"]}.png'))
   await page.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
  assert await page.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')<=1
  assert not errors,errors
  print(tag,'check 2: all fifteen blank forms render with headers; fit A4; no page overflow/errors')
 except Exception:
  print(await page.locator('body').aria_snapshot()); await page.screenshot(path=str(OUT/'failure.png')); raise
 finally: await browser.close()
async def main():
 async with async_playwright() as p:
  await run(p,{'width':1280,'height':1800},'desktop')
  await run(p,{'width':390,'height':844},'mobile')
asyncio.run(main())
