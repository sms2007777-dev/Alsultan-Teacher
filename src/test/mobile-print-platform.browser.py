# Read-only checks. Copy to its own /tmp/browser folder and run after auth-session.
import asyncio,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
from pypdf import PdfReader
OUT=Path(__file__).parent
expect.set_options(timeout=15000)
async def print_check(page,context,button,slug,sealed=True):
 # Phones print in the same page (no new tab); custom HTML reports may still open their own tab.
 await expect(button).to_be_enabled()
 before=len(context.pages)
 if sealed:
  await button.click()
  chooser=page.get_by_role('dialog',name='الختم والتوقيع',exact=True)
  await expect(chooser).to_be_visible()
  if slug == 'hadouri':
   await page.clock.install()
   await page.clock.fast_forward(16000)
   assert await page.evaluate("document.body.classList.contains('printing-hadouri')")
   await expect(chooser).to_be_visible()
  await chooser.get_by_role('button',name='متابعة بدون ختم أو توقيع',exact=True).click()
 else:
  await button.click()
 await page.wait_for_function('() => !!document.getElementById("sultan-print-controls")', timeout=8000) if len(context.pages)==before else None
 target=page if len(context.pages)==before else context.pages[-1]
 try:
  ready=target.get_by_role('button',name='طباعة الآن',exact=True)
  await expect(ready).to_be_visible()
  await target.evaluate('() => {window.__calls=[];window.print=()=>{window.__calls.push(navigator.userActivation.isActive)};}')
  await ready.click()
  assert await target.evaluate('window.__calls.length===1 && window.__calls[0]===true')
  await target.screenshot(path=str(OUT/f'{slug}-ready.png'))
  await target.emulate_media(media='print')
  await target.pdf(path=str(OUT/f'{slug}.pdf'),prefer_css_page_size=True)
  pdf=PdfReader(OUT/f'{slug}.pdf')
  assert len(pdf.pages)>0
  assert sum(len(p.extract_text()) for p in pdf.pages)>30
  print(slug,'OK: active native print, populated PDF',len(pdf.pages),'pages', 'same page' if target is page else 'own tab')
 except Exception:
  print('TARGET',await target.locator('body').aria_snapshot());raise
 finally:
  if target is page:
   await page.emulate_media(media='screen')
   close=page.get_by_role('button',name='إغلاق الطباعة',exact=True)
   if await close.count(): await close.click()
  else: await target.close()
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
  page=await context.new_page()
  page.on('pageerror',lambda e: print('PAGEERROR',e))
  page.on('console',lambda m:print('CONSOLE',m.text) if m.type=='error' else None)
  async def go(path): await page.goto('http://localhost:8080'+path,wait_until='domcontentloaded')
  async def click(name): await page.get_by_role('button',name=name,exact=True).click()
  async def check(name,slug,sealed=True): await print_check(page,context,page.get_by_role('button',name=name,exact=True),slug,sealed)
  try:
   await go('/discipline/attendance'); await click('حضوري والسجل اليومي')
   await page.get_by_label('تاريخ كشف حضوري',exact=True).fill('2026-12-09')
   await check('طباعة سجل اليوم / PDF','hadouri')
   await go('/discipline/attendance'); await click('التقارير')
   await page.get_by_role('combobox',name='المعلم',exact=True).select_option('all')
   await check('طباعة التقرير','absence-report')
   await go('/discipline/assembly'); await click('التقرير الأسبوعي')
   await check('طباعة التقرير الأسبوعي','assembly')
   await go('/discipline/supervision'); await check('طباعة','supervision')
   await go('/madrasati'); await check('طباعة التقرير الأسبوعي','madrasati')
   await go('/discipline/duty'); await click('الجدول الشهري'); await check('طباعة الشهر','duty')
   await go('/schedule'); await click('خريطة توزيع الأنصبة'); await check('طباعة','schedule',False)
   await go('/growth/volunteering'); await click('طباعة / PDF'); await check('طباعة / PDF','volunteering')
   await go('/admin-followup'); await click('تقرير شامل'); await check('طباعة / حفظ PDF','admin-followup')
   await go('/discipline/emergency-leave')
   combo=page.get_by_role('combobox',name='المنسوب',exact=True)
   await expect(combo.get_by_role('option',name=re.compile('— معلم')).first).to_be_attached()
   await combo.select_option(index=1); await check('طباعة التقرير','emergency-leave')
  except Exception:
   print('FAIL URL',page.url,await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally: await browser.close()
asyncio.run(main())
