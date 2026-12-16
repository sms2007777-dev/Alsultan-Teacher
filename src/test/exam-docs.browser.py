import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
async def run(p,size,tag):
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport=size)
  page=await context.new_page()
  errors=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  records=[]
  async def intercept(route):
   req=route.request
   if req.method=='GET': await route.fulfill(json=records)
   elif req.method=='POST':
    payload=req.post_data_json
    assert payload['kind']=='exam_doc'
    rec={'id':f'fixture-{len(records)+1}','kind':'exam_doc','created_at':'2026-12-15','data':payload['data']}
    records.append(rec); await route.fulfill(status=201,json=rec)
   elif req.method=='PATCH':
    rec=records[0]; rec['data']=req.post_data_json['data']; await route.fulfill(status=200,json=rec)
   else: raise AssertionError('Unexpected write')
  await page.route('**/rest/v1/exam_records**',intercept)
  try:
   await page.goto('http://localhost:8080/exams',wait_until='domcontentloaded')
   await page.get_by_role('button',name='المحاضر والنماذج',exact=True).click()
   form=page.get_by_label('النموذج',exact=True)
   await expect(form.get_by_role('option')).to_have_count(46)
   await form.select_option(label='محضر غياب طالب عن الاختبار')
   await page.get_by_role('button',name='حفظ النموذج',exact=True).click()
   await expect(page.get_by_text('أدخل اسم الطالب',exact=True)).to_be_visible()
   print(tag,'check 1 ok: required student name enforced')
   await page.get_by_label('اسم الطالب *',exact=True).fill('طالب تجريبي')
   await page.get_by_label('اليوم والتاريخ *',exact=True).fill('2026-12-15')
   await page.get_by_label('الفترة',exact=True).select_option(label='الأولى')
   await page.get_by_label('المادة',exact=True).fill('الرياضيات')
   await page.get_by_label('الاسم 1',exact=True).fill('ملاحظ تجريبي')
   await page.get_by_role('button',name='حفظ وطباعة',exact=True).click()
   doc=page.locator('.ex-preview-document')
   await expect(doc).to_contain_text('محضر غياب طالب عن الاختبار')
   await expect(doc).to_contain_text('طالب تجريبي')
   await expect(doc).to_contain_text('ملاحظ تجريبي')
   await expect(doc).to_contain_text('رئيس لجنة الإشراف والملاحظة')
   await expect(doc).to_contain_text('☑ الأولى')
   await expect(doc).to_contain_text('١٤٤٨')
   await expect(doc).not_to_contain_text('1447')
   await expect(doc).not_to_contain_text('المطيري')
   assert records[0]['data']['form']=='absence' and records[0]['data']['auth_0_name']=='ملاحظ تجريبي'
   await doc.screenshot(path=str(OUT/f'{tag}-absence.png'))
   print(tag,'check 2 ok: saved and print preview shows filled values, 1448')
   await page.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
   await expect(page.get_by_test_id('exam-doc-fixture-1')).to_contain_text('طالب تجريبي')
   await page.get_by_test_id('exam-doc-fixture-1').get_by_role('button',name='تعديل النموذج').click()
   await expect(page.get_by_label('اسم الطالب *',exact=True)).to_have_value('طالب تجريبي')
   await page.get_by_label('المادة',exact=True).fill('العلوم')
   await page.get_by_role('button',name='حفظ التعديلات',exact=True).click()
   await expect(page.get_by_test_id('exam-doc-fixture-1')).to_contain_text('العلوم')
   assert len(records)==1
   print(tag,'check 3 ok: reopened and edited the same record')
   for title in ['محضر تأخر طالب عن الاختبار أكثر من خمس عشرة دقيقة وبما لا يتجاوز نصف الزمن/ تكرار تأخر','محضر فتح مظروف أسئلة','محضر غش طالب','محضر الإخلال بسرية الأسئلة']:
    await form.select_option(label=title)
    await page.get_by_role('button',name='طباعة فارغ',exact=True).click()
    await expect(doc).to_contain_text(title)
    box=await doc.locator('.ex-doc').bounding_box()
    print(tag,'sheet height mm',round(box['height']/3.7795),title[:25])
    await doc.screenshot(path=str(OUT/f'{tag}-{title[:12]}.png'))
    await page.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
   overflow=await page.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')
   assert overflow<=1,overflow
   assert not errors,errors
   print(tag,'check 4 ok: blank prints render, no page overflow or errors')
  except Exception:
   print(page.url); print(await page.locator('body').aria_snapshot()); await page.screenshot(path=str(OUT/'failure.png')); raise
  finally: await browser.close()
async def main():
 async with async_playwright() as p:
  await run(p,{'width':1280,'height':1800},'desktop')
  await run(p,{'width':390,'height':844},'mobile')
asyncio.run(main())
