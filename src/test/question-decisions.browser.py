# Run after lovable auth-session --json --self; copy into /tmp/browser/question-mobile/ before execution. Read-only checks: never saves original decisions.
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
  page=await context.new_page()
  page.on('pageerror',lambda e: print('PAGEERROR',e))
  page.on('console',lambda m: print('CONSOLE',m.text) if m.type=='error' else None)
  try:
   await page.goto('http://localhost:8080/exams',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='تكليف الأسئلة',exact=True)).to_be_visible()
   await page.get_by_role('button',name='تكليف الأسئلة',exact=True).click()
   region=page.get_by_role('region',name='سجلات قرارات الأسئلة',exact=True)
   await expect(region).to_be_visible()
   await expect(region.get_by_role('button',name='فتح وتعديل القرار',exact=True).first).to_be_visible()
   await region.get_by_role('button',name='فتح وتعديل القرار',exact=True).first.click()
   heading=page.get_by_role('heading',name='تعديل قرار تكليف معلم',exact=True)
   await expect(heading).to_be_in_viewport()
   await expect(page.get_by_role('button',name='حفظ تعديلات القرار',exact=True)).to_be_enabled()
   print('check 1 ok: edit visible and enabled, no save performed')
   await page.screenshot(path=str(OUT/'edit-after.png'))
   await region.get_by_role('button',name='إعادة طباعة القرار',exact=True).first.click()
   preview=page.get_by_role('dialog',name='معاينة الطباعة',exact=True)
   await expect(preview).to_be_visible()
   await expect(preview.get_by_role('cell',name='المادة',exact=True)).to_have_count(0)
   await expect(preview.get_by_role('columnheader',name='المادة',exact=True)).to_be_visible()
   await preview.get_by_role('button',name='طباعة المستند',exact=True).click()
   chooser=page.get_by_role('dialog',name='الختم والتوقيع',exact=True)
   await expect(chooser).to_be_visible()
   await chooser.get_by_role('button',name='إلغاء',exact=True).click()
   await expect(chooser).to_have_count(0)
   print('check 2 ok: preview and stamp chooser, cancellation')
   await preview.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
   count=await region.get_by_role('button',name='إعادة طباعة القرار',exact=True).count()
   await region.get_by_role('button',name='طباعة السجل',exact=True).click()
   await expect(preview).to_be_visible()
   await expect(preview.get_by_role('columnheader',name='المعلم المكلف',exact=True)).to_be_visible()
   await expect(preview.get_by_role('columnheader',name='الأسئلة المطلوبة',exact=True)).to_be_visible()
   await expect(preview.get_by_role('columnheader',name='التوقيع',exact=True)).to_be_visible()
   await expect(preview.get_by_role('row')).to_have_count(count+1)
   await preview.get_by_role('button',name='طباعة المستند',exact=True).click()
   await expect(chooser).to_be_visible()
   async with context.expect_page() as popup_info:
    await chooser.get_by_role('button',name='متابعة بدون ختم أو توقيع',exact=True).click()
   popup=await popup_info.value
   await expect(popup.get_by_role('columnheader',name='الأسئلة المطلوبة',exact=True)).to_be_visible()
   await popup.emulate_media(media='print')
   await popup.pdf(path=str(OUT/'register.pdf'),format='A4')
   print('check 3 ok: register rows match, separate print window and PDF')
   await popup.close()
   await page.screenshot(path=str(OUT/'register-after.png'))
   await preview.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
   await region.get_by_role('textbox',name='بحث في قرارات الأسئلة',exact=True).fill('عبدالسلام السماعيل')
   await expect(region.get_by_role('button',name='إعادة طباعة القرار',exact=True)).to_have_count(1)
   await region.get_by_role('button',name='طباعة السجل',exact=True).click()
   await expect(preview.get_by_role('row')).to_have_count(2)
   print('check 4 ok: filtered register respects displayed records')
   await preview.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
   await page.set_viewport_size({'width':1280,'height':1800})
   await region.get_by_role('button',name='إعادة طباعة القرار',exact=True).click()
   await expect(preview).to_be_visible()
   await preview.get_by_role('button',name='طباعة المستند',exact=True).click()
   await expect(chooser).to_be_visible()
   async with context.expect_page() as popup_info:
    await chooser.get_by_role('button',name='متابعة بدون ختم أو توقيع',exact=True).click()
   popup=await popup_info.value
   await expect(popup.get_by_role('dialog',name='معاينة الطباعة',exact=True).get_by_role('columnheader',name='نوع الأسئلة',exact=True)).to_be_visible()
   await popup.emulate_media(media='print')
   await popup.pdf(path=str(OUT/'decision.pdf'),format='A4')
   print('check 5 ok: individual saved decision desktop PDF')
  except Exception:
   print(await page.locator('body').aria_snapshot()); raise
  finally: await browser.close()
asyncio.run(main())
