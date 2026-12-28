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
  page.on('dialog',lambda d: asyncio.ensure_future(d.accept()))
  try:
   await page.goto('http://localhost:8080/assignments',wait_until='domcontentloaded')
   await page.get_by_role('button',name='قرارات التكليف',exact=True).filter(visible=True).first.click()
   s=page.get_by_test_id('ack-summary')
   await expect(s).to_contain_text('قرارات لم يُقرّ بها: ٣٩ من ٣٩')
   names=s.get_by_role('listitem')
   n=await names.count(); print('pending names',n, await names.first.inner_text())
   await s.screenshot(path=str(OUT/'summary.png'))
   print('check 1 ok')
   cards=page.locator('article')
   await expect(cards).to_have_count(39)
   first=cards.first
   await expect(first.get_by_text('لم يُقر بعد',exact=True)).to_be_visible()
   await first.get_by_role('button',name='توقيع يدوي',exact=True).click()
   await expect(first.get_by_role('button',name='موقَّع يدويًا',exact=True)).to_be_visible()
   await expect(s).to_contain_text('قرارات لم يُقرّ بها: ٣٨ من ٣٩')
   await s.get_by_role('button',name='لم يُقر بعد',exact=True).click()
   await expect(cards).to_have_count(38)
   print('check 2 ok: manual sign + filter')
   await s.get_by_role('button',name='لم يُقر بعد',exact=True).click()
   await cards.first.get_by_role('button',name='موقَّع يدويًا',exact=True).click()
   await expect(s).to_contain_text('قرارات لم يُقرّ بها: ٣٩ من ٣٩')
   print('check 3 ok: restored')
   await page.screenshot(path=str(OUT/'list.png'))
  except Exception:
   print('FAILED at',page.url); print((await page.locator('body').aria_snapshot())[:3000]); raise
  finally: await browser.close()
asyncio.run(main())
