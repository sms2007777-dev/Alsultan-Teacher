import asyncio
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
expect.set_options(timeout=15000)
FLOW={'card_needs','card_before','card_during','card_after','grade_edit_closed','meeting_first','meeting_second'}
async def run(p,size,tag):
 browser=await p.chromium.launch(headless=True)
 context=await signed_in_context(browser,viewport=size)
 page=await context.new_page(); records=[]; errors=[]
 page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGEERROR',str(e))))
 page.on('dialog',lambda d:asyncio.ensure_future(d.accept()))
 async def intercept(route):
  req=route.request
  if req.method=='GET': await route.fulfill(json=records)
  elif req.method=='POST':
   data=req.post_data_json; assert data['kind']=='exam_doc'
   rec={'id':f'fixture-{len(records)+1}','kind':'exam_doc','created_at':'2026-12-16','data':data['data']}; records.append(rec); await route.fulfill(status=201,json=rec)
  else: raise AssertionError('Unexpected write')
 await page.route('**/rest/v1/exam_records**',intercept)
 try:
  await page.goto('http://localhost:8080/exams',wait_until='domcontentloaded')
  await expect(page.get_by_role('button',name='المحاضر والنماذج',exact=True)).to_be_visible()
  await page.get_by_role('button',name='المحاضر والنماذج',exact=True).click()
  form=page.get_by_label('النموذج',exact=True)
  await expect(form.get_by_role('option')).to_have_count(46)
  doc=page.locator('.ex-preview-document')
  # بطاقة متابعة: تم + ملاحظة
  await form.select_option(value='card_needs')
  await page.get_by_label('التنفيذ (1)',exact=True).select_option('تم')
  await page.get_by_label('التنفيذ (2)',exact=True).select_option('لا')
  await page.get_by_label('ملاحظات على التنفيذ (2)',exact=True).fill('تحت التأمين')
  await page.get_by_role('button',name='حفظ وطباعة',exact=True).click()
  await expect(doc).to_contain_text('تحت التأمين')
  first=doc.get_by_role('row').filter(has_text='تخصيص مكان آمن خاص لإدارة أعمال الاختبارات')
  await expect(first.get_by_role('cell').nth(1)).to_have_text('✓')
  await expect(first.get_by_role('cell').nth(2)).to_have_text('')
  second=doc.get_by_role('row').filter(has_text='تأمين ماكينة تصوير جيدة')
  await expect(second.get_by_role('cell').nth(2)).to_have_text('✓')
  assert records[0]['data']['m_0_st']=='تم' and records[0]['data']['m_1_note']=='تحت التأمين'
  await doc.screenshot(path=str(OUT/f'{tag}-card.png'))
  await page.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
  await page.get_by_test_id('exam-doc-fixture-1').get_by_role('button',name='تعديل النموذج',exact=True).click()
  await expect(page.get_by_label('التنفيذ (2)',exact=True)).to_have_value('لا')
  await page.get_by_role('button',name='إلغاء التعديل',exact=True).click()
  print(tag,'check 1: follow-up card saved, printed with marks, reopened')
  # محضر الاجتماع الأول: التاريخ إلزامي والحضور
  await form.select_option(value='meeting_first')
  await page.get_by_label('تاريخ الاجتماع *',exact=True).fill('')
  await page.get_by_role('button',name='حفظ النموذج',exact=True).click()
  await expect(page.get_by_text('أدخل تاريخ الاجتماع')).to_be_visible()
  assert len(records)==1
  await page.get_by_label('تاريخ الاجتماع *',exact=True).fill('2026-12-13')
  await page.get_by_label('موعد نهاية تدريس المناهج',exact=True).fill('2026-12-10')
  await page.get_by_role('button',name='إضافة صف',exact=True).click()
  await page.get_by_label('الاسم (1)',exact=True).fill('حاضر تجريبي')
  await page.get_by_role('button',name='حفظ وطباعة',exact=True).click()
  await expect(doc).to_contain_text('حاضر تجريبي')
  await expect(doc).to_contain_text('يُستكمل تدريس المناهج لجميع المواد في موعده المحدد بنهاية يوم ( الخميس )')
  await expect(doc).to_contain_text('١٤٤٨')
  await expect(doc.locator('.ex-doc')).to_have_count(1)
  await doc.screenshot(path=str(OUT/f'{tag}-meeting.png'))
  await page.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
  print(tag,'check 2: meeting requires date, saves attendance, prints one flowing document')
  # جدول الاختبارات
  await form.select_option(value='schedule_primary')
  await page.get_by_label('بداية الأسبوع (الأحد) *',exact=True).fill('2026-12-20')
  await page.get_by_label('الصف الثالث الابتدائي — المادة (1)',exact=True).fill('لغتي')
  await page.get_by_label('الصف السادس الابتدائي — من (10)',exact=True).fill('07:30')
  await page.get_by_role('button',name='حفظ وطباعة',exact=True).click()
  await expect(doc).to_contain_text('لغتي')
  await expect(doc).to_contain_text('٠٧:٣٠')
  await expect(doc.get_by_role('row').filter(has_text='الخميس')).to_contain_text('١٤٤٨')
  await doc.screenshot(path=str(OUT/f'{tag}-schedule.png'))
  await page.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
  print(tag,'check 3: exam schedule saved and printed with week dates')
  options=await form.get_by_role('option').evaluate_all('(els)=>els.map(e=>({value:e.value,text:e.textContent}))')
  for option in options[24:]:
   await form.select_option(value=option['value'])
   await page.get_by_role('button',name='طباعة فارغ',exact=True).click()
   await expect(doc).to_contain_text(option['text'])
   sheets=doc.locator('.ex-doc')
   await expect(doc.locator('.ph-title')).to_have_count(await sheets.count())
   await expect(doc).not_to_contain_text('1447')
   await expect(doc).not_to_contain_text('المطيري')
   limit=197 if await doc.locator('.ex-doc-landscape').count() else 277
   for sheet in await sheets.all():
    box=await sheet.bounding_box(); mm=box['height']/3.7795
    print(tag,option['value'],'height mm',round(mm))
    assert option['value'] in FLOW or mm<=limit,(option['value'],mm)
    assert await sheet.evaluate('e=>e.scrollWidth-e.clientWidth')<=1,option['value']
   if option['value'] in ['paper_header','grade_edit_closed','card_during','grade_edit_open']:
    await doc.screenshot(path=str(OUT/f'{tag}-{option["value"]}.png'))
   await page.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
  assert await page.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')<=1
  print(tag,'check 4: all 22 new blank forms render with header, year, no author name')
  # قرارات اللجان
  await page.get_by_role('button',name='رجوع',exact=True).click()
  await page.get_by_role('button',name='قرارات تشكيل اللجان',exact=True).click()
  await page.get_by_label('اسم اللجنة',exact=True).select_option('لجنة التحكم والضبط')
  await page.get_by_role('button',name='تعبئة العبارة والمهام من ملف الاختبارات',exact=True).click()
  tasks=await page.get_by_label('مهام اللجنة',exact=True).input_value()
  assert tasks.startswith('1. تحديد عدد الطلبة في كل لجنة') and '17. القيام بأي مهام أخرى' in tasks,tasks[:200]
  assert 'يقرر تشكيل لجنة التحكم والضبط' in await page.get_by_label('عبارة هذا القرار',exact=True).input_value()
  print(tag,'check 5: committee phrase and tasks filled from the file')
  # تكليف الأسئلة
  await page.get_by_role('button',name='رجوع',exact=True).click()
  await page.get_by_role('button',name='تكليف الأسئلة',exact=True).click()
  await page.get_by_role('button',name='تعبئة المعايير من ملف الاختبارات',exact=True).click()
  await expect(page.get_by_placeholder('الصق المعايير والشروط هنا ثم اضغط «حفظ النص»')).to_have_value(__import__('re').compile('تطبيق جدول مواصفات كل مادة دراسية\\.'))
  await expect(page.get_by_text('تعديلات غير محفوظة')).to_be_visible()
  assert len(records)==3
  assert not errors,errors
  print(tag,'check 6: question criteria filled from the file without saving')
 except Exception:
  print((await page.locator('body').aria_snapshot())[-3500:]); await page.screenshot(path=str(OUT/'failure.png')); raise
 finally: await browser.close()
async def main():
 async with async_playwright() as p:
  await run(p,{'width':1280,'height':1800},'desktop')
  await run(p,{'width':390,'height':844},'mobile')
asyncio.run(main())
