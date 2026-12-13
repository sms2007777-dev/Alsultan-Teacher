import asyncio
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  page=await ctx.new_page()
  page.on('pageerror',lambda e:print('PAGEERROR:',e))
  page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR:',m.text))
  try:
   await page.goto('http://localhost:8080/teacher-work/results',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='تحليلات الصف الأول',exact=False)).to_be_visible()
   await page.get_by_role('button',name='تحليلات الصف الأول',exact=False).click()
   panel=page.get_by_role('region',name='لوحة متابعة المواد غير المحللة',exact=True)
   await expect(panel).to_be_visible()
   first=panel.get_by_role('group',name='تحليل الفترة الأولى — الفصل الأول',exact=True)
   await expect(first.get_by_text('محللة: ١',exact=True)).to_be_visible()
   await expect(first.get_by_text('متبقية: ١',exact=True)).to_be_visible()
   await expect(first.get_by_text('العلوم',exact=True)).to_be_visible()
   await expect(panel.get_by_text('التربية الفنية',exact=True)).to_have_count(0)
   await panel.screenshot(path=str(OUT/'first.png'))
   print('check 1 ok: first grade tracks mathematics and science only')
   await page.get_by_role('button',name='كل الصفوف',exact=True).click()
   await expect(page.get_by_role('button',name='تحليلات الصف الرابع',exact=False)).to_be_visible()
   await page.get_by_role('button',name='تحليلات الصف الرابع',exact=False).click()
   await expect(panel).to_be_visible()
   first=panel.get_by_role('group',name='تحليل الفترة الأولى — الفصل الأول',exact=True)
   await expect(first.get_by_text('محللة: ٨',exact=True)).to_be_visible()
   await expect(first.get_by_text('متبقية: ٢',exact=True)).to_be_visible()
   await expect(first.get_by_text('التربية البدنية',exact=True)).to_be_visible()
   await expect(first.get_by_text('التربية الفنية',exact=True)).to_be_visible()
   second=panel.get_by_role('group',name='تحليل الفترة الثانية — الفصل الأول',exact=True)
   await expect(second.get_by_text('متبقية: ١٠',exact=True)).to_be_visible()
   await panel.screenshot(path=str(OUT/'fourth.png'))
   print('check 2 ok: fourth grade has 8 completed and PE/art remaining; second period has 10 remaining')
   await page.get_by_role('button',name='الفصل الدراسي الأول',exact=False).filter(visible=True).click()
   await expect(page.get_by_role('button',name='تحليل الفترة الثانية',exact=False)).to_be_visible()
   await page.get_by_role('button',name='تحليل الفترة الثانية',exact=False).click()
   await expect(panel.get_by_role('group')).to_have_count(1)
   await expect(panel.get_by_text('متبقية: ١٠',exact=True)).to_be_visible()
   await page.reload(wait_until='domcontentloaded')
   await expect(panel.get_by_text('متبقية: ١٠',exact=True)).to_be_visible()
   print('check 3 ok: selected period and reload retain correct scope')
   await page.set_viewport_size({'width':390,'height':844})
   await expect(panel).to_be_visible()
   await panel.screenshot(path=str(OUT/'mobile.png'))
   assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'mobile overflow'
   print('check 4 ok: mobile panel without horizontal overflow')
  except Exception:
   print('FAILED',page.url)
   await page.screenshot(path=str(OUT/'failure.png'))
   raise
  await browser.close()
asyncio.run(main())
