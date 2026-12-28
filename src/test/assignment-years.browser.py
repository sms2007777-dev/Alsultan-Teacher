import asyncio,re,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
posted=[]
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  page=await context.new_page()
  page.on('pageerror',lambda e: print('PAGEERROR',e))
  page.on('dialog',lambda d: asyncio.ensure_future(d.accept()))
  # النقل لا يُنفَّذ فعليًا في الفحص: يُعترض طلب الإنشاء ويُفحص محتواه فقط
  async def fake(route):
   if route.request.method=='POST': posted.append(json.loads(route.request.post_data)); await route.fulfill(status=201,content_type='application/json',body='[]')
   else: await route.continue_()
  await page.route('**/rest/v1/assignments*',fake)
  try:
   await page.goto('http://localhost:8080/assignments',wait_until='domcontentloaded')
   await page.get_by_role('button',name='قرارات التكليف',exact=True).filter(visible=True).first.click()
   year=page.get_by_role('combobox',name='العام الدراسي',exact=True)
   await expect(year).to_have_value('1448')
   cards=page.locator('article')
   await expect(cards).to_have_count(39)
   await expect(cards.get_by_text('ساري',exact=True)).to_have_count(37)
   await expect(cards.get_by_text('لم يبدأ بعد',exact=True)).to_have_count(2)
   await expect(cards.get_by_text('منتهي',exact=True)).to_have_count(0)
   await expect(cards.get_by_text(re.compile(r'ينتهي في .*١٤٤٩ هـ \(نهاية العام الدراسي\)'))).to_have_count(38)
   print('check 1 ok: year filter default 1448, statuses shown, 38 end with the school year')
   await page.get_by_role('button',name='نقل التكليفات للعام الجديد',exact=True).click()
   new=page.get_by_role('combobox',name='العام الجديد',exact=True)
   await expect(new).to_have_value('')
   go=page.get_by_role('button',name=re.compile('^إنشاء .* قرار للعام الجديد$'))
   await go.click()
   await expect(page.get_by_text('اختر العام الجديد وتأكد من تاريخي بدايته ونهايته')).to_be_visible()
   assert posted==[]
   await new.select_option('1449')
   await expect(page.get_by_label('بداية العام الجديد')).to_have_value('2027-08-23')
   await expect(page.get_by_label('نهاية العام الجديد')).to_have_value('2028-06-24')
   boxes=page.get_by_role('list',name='تكليفات العام الحالي').get_by_role('checkbox')
   await expect(boxes).to_have_count(39)
   await page.get_by_role('button',name='إلغاء التحديد',exact=True).click()
   await boxes.nth(0).check(); await boxes.nth(1).check()
   await expect(go).to_have_text('إنشاء ٢ قرار للعام الجديد')
   await page.get_by_role('list',name='تكليفات العام الحالي').screenshot(path=str(OUT/'transfer.png'))
   await go.click()
   await expect(page.get_by_text('أُنشئ ٢ قرار تكليف لعام 1449هـ')).to_be_visible()
   assert len(posted)==1 and len(posted[0])==2, posted
   for d in posted[0]:
    assert d['academic_year']==1449 and d['start_date']=='2027-08-23' and d['end_date']=='2028-06-24' and d['expires_on']=='2028-06-24' and 'id' not in d and 'signed' not in d, d
    assert '١٤٤٨' not in d['body'], d['body']
   print('BODY', posted[0][0]['body'][:300])
   print('check 2 ok: asks for the new year, creates only chosen decisions with new dates')
  except Exception:
   print('FAILED at',page.url); print((await page.locator('body').aria_snapshot())[-1500:]); raise
  finally: await browser.close()
asyncio.run(main())
