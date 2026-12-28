import asyncio,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  page=await context.new_page()
  page.on('pageerror',lambda e: print('PAGEERROR',e))
  try:
   await page.goto('http://localhost:8080/assignments',wait_until='domcontentloaded')
   await page.get_by_role('button',name='متابعة اللجان',exact=True).filter(visible=True).first.click()
   table=page.get_by_role('table')
   await expect(table).to_be_visible()
   print(await table.inner_text())
   print(await page.get_by_text('اجتماعات مفترضة').locator('..').inner_text())
   await table.screenshot(path=str(OUT/'table.png'))
   await page.get_by_role('button',name='اللجنة الإدارية',exact=True).filter(visible=True).click()
   d=page.get_by_role('dialog',name='اللجنة الإدارية',exact=True)
   await d.get_by_role('button',name='الخطة والأهداف',exact=True).click()
   await expect(d.get_by_text(re.compile('يُؤخذ تلقائيًا من التقويم المدرسي'))).to_be_visible()
   print(await d.get_by_text(re.compile('يُؤخذ تلقائيًا')).inner_text())
   await expect(d.get_by_label('بداية التكليف')).to_have_value('')
   await expect(d.get_by_label('دورية الاجتماعات')).to_have_value('monthly')
   print('check ok: editor keeps blank dates, monthly cadence')
   d2=page.get_by_role('dialog')
   await page.keyboard.press('Escape')
   await page.get_by_role('button',name='لجنة الاختبارات المعيارية',exact=True).filter(visible=True).click()
   d=page.get_by_role('dialog',name='لجنة الاختبارات المعيارية',exact=True)
   await d.get_by_role('button',name='الخطة والأهداف',exact=True).click()
   await expect(d.get_by_label('بداية التكليف')).to_have_value('2026-12-01')
   await expect(d.get_by_label('نهاية التكليف')).to_have_value('2027-05-30')
   await expect(d.get_by_label('الاجتماعات المطلوبة')).to_have_value('2')
   print('check ok: manual committee unchanged')
  except Exception:
   print('FAILED at',page.url); print((await page.locator('body').aria_snapshot())[:3000]); raise
  finally: await browser.close()
asyncio.run(main())
