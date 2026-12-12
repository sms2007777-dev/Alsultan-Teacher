import asyncio
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
from pypdf import PdfReader
OUT=Path(__file__).parent
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
  page=await context.new_page()
  page.on('pageerror',lambda e: print('PAGEERROR',e))
  try:
   await page.goto('http://localhost:8080/assignments',wait_until='domcontentloaded')
   await page.get_by_role('button',name='متابعة اللجان',exact=True).filter(visible=True).click()
   await page.get_by_role('button',name='التقارير والإنجاز',exact=True).click()
   await page.get_by_role('button',name='التقرير الشامل / PDF',exact=True).click()
   dialog=page.get_by_role('dialog',name='التقرير الختامي وملف الإنجاز',exact=True)
   await expect(dialog).to_be_visible()
   await dialog.get_by_role('button',name='طباعة',exact=True).click()
   choice=page.get_by_role('dialog',name='الختم والتوقيع',exact=True)
   await expect(choice).to_be_visible()
   await choice.get_by_role('button',name='ختم المدرسة المعتمد ختم المدرسة',exact=True).click()
   async with context.expect_page() as info: await choice.get_by_role('button',name='متابعة مع المحدد',exact=True).click()
   popup=await info.value
   await expect(popup.get_by_role('button',name='طباعة الآن',exact=True)).to_be_visible()
   await expect(popup.get_by_role('img',name='ختم المدرسة',exact=True)).to_be_visible()
   await popup.evaluate('() => {window.__calls=[];window.print=()=>{window.__calls.push(navigator.userActivation.isActive)};}')
   await popup.get_by_role('button',name='طباعة الآن',exact=True).click()
   assert await popup.evaluate('window.__calls.length===1 && window.__calls[0]===true')
   await popup.emulate_media(media='print')
   await popup.pdf(path=str(OUT/'committee.pdf'),prefer_css_page_size=True)
   pdf=PdfReader(OUT/'committee.pdf');assert len(pdf.pages)>0 and sum(len(p.extract_text()) for p in pdf.pages)>30
   print('committee standalone report: seal, active print and populated PDF OK')
   await popup.close()
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally: await browser.close()
asyncio.run(main())
