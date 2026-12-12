# Local DOM fixture only: no writes, no saved student changes.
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
  try:
   await page.goto('http://localhost:8080/users/students',wait_until='domcontentloaded')
   await expect(page.get_by_role('heading',name='الطلاب',exact=True)).to_be_visible()
   await page.evaluate("() => {const f=document.createElement('iframe');f.dataset.testid='mobile-print-frame';f.src='/users/students?grade=خامس&className=خامس%20١';f.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:999999;background:white';document.body.append(f);}")
   frame=page.get_by_test_id('mobile-print-frame').content_frame
   await frame.get_by_role('button',name='طباعة الفصل',exact=True).click()
   await frame.get_by_role('dialog',name='طباعة سجل الطلاب',exact=True).get_by_role('button',name='معاينة السجل',exact=True).click()
   preview=frame.get_by_role('dialog',name='معاينة سجل الطلاب',exact=True)
   choice=frame.get_by_role('dialog',name='الختم والتوقيع',exact=True)
   await preview.get_by_role('button',name='طباعة المستند',exact=True).click()
   await expect(choice).to_be_visible();await choice.get_by_role('button',name='إلغاء',exact=True).click()
   await expect(choice).to_have_count(0);assert len(context.pages)==1
   await preview.get_by_role('button',name='طباعة المستند',exact=True).click()
   async with context.expect_page() as info: await choice.get_by_role('button',name='متابعة بدون ختم أو توقيع',exact=True).click()
   popup=await info.value
   await expect(popup.get_by_role('button',name='طباعة الآن',exact=True)).to_be_visible()
   await popup.evaluate('() => {window.__calls=[];window.print=()=>{window.__calls.push(navigator.userActivation.isActive)};}')
   await popup.get_by_role('button',name='طباعة الآن',exact=True).click()
   assert await popup.evaluate('window.__calls.length===1 && window.__calls[0]===true')
   await popup.screenshot(path=str(OUT/'ready.png'));await popup.emulate_media(media='print')
   await popup.pdf(path=str(OUT/'embedded.pdf'),prefer_css_page_size=True)
   assert len(PdfReader(OUT/'embedded.pdf').pages)==1;await popup.close()
   inner=next(f for f in page.frames if '/users/students?grade=' in f.url)
   await inner.evaluate('() => {window.open=()=>null;window.__printed=false;window.print=()=>{window.__printed=true};}')
   await preview.get_by_role('button',name='طباعة المستند',exact=True).click()
   await choice.get_by_role('button',name='متابعة بدون ختم أو توقيع',exact=True).click()
   await expect(frame.get_by_text('حجب المتصفح نافذة الطباعة. اسمح بالنوافذ المنبثقة لهذا الموقع ثم أعد الطباعة.',exact=True)).to_be_visible()
   assert not await inner.evaluate('window.__printed')
   print('embedded mobile print, cancellation, one-page PDF and blocked-popup explanation OK')
   await inner.goto('http://localhost:8080/recognition',wait_until='domcontentloaded')
   await frame.get_by_role('button',name='سجل التكريم',exact=True).click()
   await frame.get_by_role('button',name='طباعة',exact=True).click()
   await expect(choice).to_be_visible()
   async with context.expect_page() as info: await choice.get_by_role('button',name='متابعة بدون ختم أو توقيع',exact=True).click()
   popup=await info.value
   await expect(popup.get_by_role('button',name='طباعة الآن',exact=True)).to_be_visible()
   await expect(popup.get_by_role('heading',name='سجل التحفيز والتكريم',exact=True)).to_be_visible()
   await popup.evaluate('() => {window.__calls=[];window.print=()=>{window.__calls.push(navigator.userActivation.isActive)};}')
   await popup.get_by_role('button',name='طباعة الآن',exact=True).click()
   assert await popup.evaluate('window.__calls.length===1 && window.__calls[0]===true')
   await popup.emulate_media(media='print')
   await popup.pdf(path=str(OUT/'recognition.pdf'),prefer_css_page_size=True)
   assert sum(len(p.extract_text()) for p in PdfReader(OUT/'recognition.pdf').pages)>30
   await popup.close()
   print('recognition inside mobile iframe mounts the actual register before printing OK')
  except Exception:
   print(await page.locator('body').aria_snapshot())
   for f in page.frames[1:]: print(await f.locator('body').aria_snapshot())
   raise
  finally: await browser.close()
asyncio.run(main())
