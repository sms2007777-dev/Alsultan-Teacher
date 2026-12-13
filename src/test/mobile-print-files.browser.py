# Read-only checks of prepared-file printing on a phone. Copy to its own /tmp/browser folder and run after auth-session.
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
from pypdf import PdfReader
OUT=Path(__file__).parent
expect.set_options(timeout=20000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
  page=await context.new_page()
  page.on('pageerror',lambda e: print('PAGEERROR',e))
  try:
   # Library: a PDF source prints from this same page after a fresh tap.
   await page.goto('http://localhost:8080/educational-library',wait_until='domcontentloaded')
   btn=page.locator('button[aria-label^="طباعة "]').first
   await expect(btn).to_be_visible()
   before=len(context.pages)
   await btn.click()
   ready=page.get_by_role('button',name='طباعة الآن',exact=True)
   await expect(ready).to_be_visible()
   assert len(context.pages)==before, 'opened a new tab'
   await page.evaluate('() => {window.__calls=[];window.print=()=>{window.__calls.push(navigator.userActivation.isActive)};}')
   await ready.click()
   assert await page.evaluate('window.__calls.length===1 && window.__calls[0]===true')
   await page.emulate_media(media='print')
   await page.pdf(path=str(OUT/'library.pdf'),prefer_css_page_size=True)
   n=len(PdfReader(OUT/'library.pdf').pages); assert n>0; print('library same-page print OK pages',n)
   await page.screenshot(path=str(OUT/'library-print.png'))
   await page.emulate_media(media='screen')
   close=page.get_by_role('button',name='إغلاق الطباعة',exact=True)
   if await close.count(): await close.click()
   await expect(page.locator('#sultan-print-root')).to_have_count(0)
   # Library open: a ready button, then the tab opens from that tap.
   ob=page.locator('button[aria-label^="فتح "]').first
   if await ob.count():
    await ob.click()
    openb=page.get_by_role('button',name='فتح المصدر',exact=True)
    await expect(openb).to_be_visible()
    async with context.expect_page() as newp: await openb.click()
    np=await newp.value; await expect(np).to_have_url(lambda u: 'educational-library' in u); print('library open OK'); await np.close()
   # Accountability: the PDF is built in this page, then opened by a fresh tap.
   await page.goto('http://localhost:8080/discipline/accountability',wait_until='domcontentloaded')
   await page.get_by_role('button',name='السجلات',exact=False).click()
   pb=page.get_by_role('button',name='طباعة',exact=True).first
   await expect(pb).to_be_visible()
   await pb.click()
   openb=page.get_by_role('button',name='فتح المستند للطباعة',exact=True)
   await expect(openb).to_be_visible()
   assert len(context.pages)==before
   async with context.expect_page() as newp: await openb.click()
   np=await newp.value; await expect(np).to_have_url(lambda u: u.startswith('blob:')); print('accountability open OK'); await np.close()
  except Exception:
   print(await page.locator('body').aria_snapshot()); raise
  await browser.close()
asyncio.run(main())
