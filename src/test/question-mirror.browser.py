import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  page=await context.new_page()
  errors=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  records=[{'id':'fixture-decision','kind':'questions','created_at':'2026-12-13','data':{'record_type':'question_decision','teacher':'معلم المصدر','sem':'الأول','yr':'١٤٤٨هـ','items':json.dumps([{'subject':'مادة المصدر','grade':'أول','examTypes':['نهاية فصل']}])}}]
  async def intercept(route):
   req=route.request
   if req.method=='GET': await route.fulfill(json=records)
   elif req.method in ('POST','PATCH'):
    payload=req.post_data_json
    assert payload.get('kind','question_mirror')=='question_mirror'
    record=next((r for r in records if r['kind']=='question_mirror'),None)
    if record: record['data']=payload['data']
    else: records.append({'id':'fixture-mirror','kind':'question_mirror','created_at':'2026-12-13','data':payload['data']})
    await route.fulfill(status=200,json=[])
   else: raise AssertionError('Unexpected write')
  await page.route('**/rest/v1/exam_records**',intercept)
  try:
   await page.goto('http://localhost:8080/exams',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='تكليف الأسئلة',exact=True)).to_be_visible()
   await page.get_by_role('button',name='تكليف الأسئلة',exact=True).click()
   mirror=page.get_by_role('region',name='مرآة تسليم الأسئلة',exact=True)
   await expect(mirror.get_by_test_id('mirror-row-مادة المصدر|أول')).to_be_visible()
   await mirror.get_by_role('button',name='إضافة مادة للمرآة',exact=True).click()
   await expect(page.get_by_text('أدخل المادة واختر الصف والمعلم المكلف',exact=True)).to_be_visible()
   await mirror.get_by_label('مادة المرآة الجديدة',exact=True).fill('مادة تجريبية')
   await mirror.get_by_label('صف المادة الجديدة',exact=True).select_option(label='رابع')
   teacher_select=mirror.get_by_label('معلم المادة الجديدة',exact=True)
   await expect(teacher_select.get_by_role('option').filter(has_text='عبدالسلام')).to_have_count(1)
   teacher=await teacher_select.get_by_role('option').filter(has_text='عبدالسلام').inner_text()
   await teacher_select.select_option(label=teacher)
   await mirror.get_by_role('button',name='إضافة مادة للمرآة',exact=True).click()
   row=mirror.get_by_test_id('mirror-row-مادة تجريبية|رابع')
   await expect(row).to_contain_text(teacher)
   await row.get_by_label('الدور الأول — مادة تجريبية رابع',exact=True).select_option(label='تم التسليم')
   await mirror.get_by_role('button',name='حذف مادة المصدر أول من المرآة',exact=True).click()
   await mirror.get_by_role('button',name='إلغاء الحذف',exact=True).click()
   await expect(mirror.get_by_test_id('mirror-row-مادة المصدر|أول')).to_be_visible()
   await mirror.get_by_role('button',name='حذف مادة المصدر أول من المرآة',exact=True).click()
   await mirror.get_by_role('button',name='تأكيد حذف المادة',exact=True).click()
   await expect(mirror.get_by_test_id('mirror-row-مادة المصدر|أول')).to_have_count(0)
   await mirror.get_by_role('button',name='حفظ المرآة',exact=True).click()
   await expect(mirror.get_by_role('button',name='حفظ المرآة',exact=True)).to_be_disabled()
   await page.reload(wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='تكليف الأسئلة',exact=True)).to_be_visible()
   await page.get_by_role('button',name='تكليف الأسئلة',exact=True).click()
   await expect(row).to_contain_text(teacher)
   await expect(row.get_by_label('الدور الأول — مادة تجريبية رابع',exact=True)).to_have_value('تم التسليم')
   await expect(mirror.get_by_test_id('mirror-row-مادة المصدر|أول')).to_have_count(0)
   assert len(records)==2 and json.loads(records[0]['data']['items'])[0]['subject']=='مادة المصدر'
   print('check 1 ok: addition, validation, assigned teacher, deletion cancellation, saved fixture reload and status')
   await mirror.get_by_role('button',name='طباعة المرآة',exact=True).click()
   preview=page.get_by_role('dialog',name='معاينة الطباعة',exact=True)
   await expect(preview).to_be_visible()
   await expect(preview.get_by_role('cell').filter(has_text='مادة تجريبية')).to_contain_text(teacher)
   await expect(preview.get_by_role('cell',name='مادة المصدر',exact=True)).to_have_count(0)
   await preview.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
   await page.set_viewport_size({'width':390,'height':844})
   await mirror.get_by_label('مادة المرآة الجديدة',exact=True).fill('مادة جوال')
   await expect(mirror.get_by_role('button',name='إضافة مادة للمرآة',exact=True)).to_be_visible()
   await mirror.screenshot(path=str(OUT/'mirror-mobile.png'))
   assert not errors,errors
   print('check 2 ok: print preview reflects additions, teacher and exclusions; mobile controls visible, no runtime errors. Writes mocked, real records unchanged.')
  except Exception:
   print(await page.locator('body').aria_snapshot()); await page.screenshot(path=str(OUT/'failure.png')); raise
  finally: await browser.close()
asyncio.run(main())
