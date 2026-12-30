import asyncio
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
expect.set_options(timeout=20000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':393,'height':852})
  context.on('console',lambda m: m.type=='error' and print('CONSOLE',m.text[:1500]))
  context.on('response',lambda r: r.status>=400 and print('HTTP',r.status,r.url[:300]))
  page=await context.new_page()
  page.on('pageerror',lambda e: print('PAGEERROR',e, getattr(e,'stack','')))
  try:
   await page.goto('http://localhost:8080/assignments',wait_until='domcontentloaded')
   await page.get_by_role('button',name='متابعة اللجان',exact=True).filter(visible=True).first.click()
   await expect(page.get_by_text('اجتماعات مفترضة')).to_be_visible()
   print('opened ok')
   posts=[]
   async def stub(route):
    if route.request.method=='POST': posts.append(route.request.post_data); await route.fulfill(status=400,content_type='application/json',body='{"message":"stub"}')
    else: await route.continue_()
   await page.route('**/rest/v1/committee_cycles*',stub)
   await page.get_by_role('button',name='لجنة جديدة').click()
   d=page.get_by_role('dialog',name='إضافة لجنة مدرسية')
   await d.get_by_label('اسم اللجنة الجديدة').fill('لجنة تجربة')
   await d.get_by_role('button',name='إنشاء اللجنة').click()
   await expect(page.get_by_text('تعذر إضافة اللجنة')).to_be_visible()
   print('create request sent:',posts)
   await page.screenshot(path=str(OUT/'open.png'))
  except Exception:
   print('FAILED at',page.url); print((await page.locator('body').aria_snapshot())[:3000]); await page.screenshot(path=str(OUT/'failure.png')); raise
  finally: await browser.close()
asyncio.run(main())
