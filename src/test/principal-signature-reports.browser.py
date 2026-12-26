# Read-only checks of actual report paths with the shared signature chooser.
import asyncio
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
from pypdf import PdfReader
OUT=Path(__file__).parent
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await signed_in_context(browser,viewport={'width':393,'height':852},is_mobile=True,has_touch=True)
  page=await ctx.new_page();page.on('pageerror',lambda e:print('PAGEERROR',e));page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR',m.text))
  async def go(url):await page.goto('http://localhost:8080'+url,wait_until='domcontentloaded')
  async def click(name):await page.get_by_role('button',name=name,exact=True).click()
  async def check(button,slug):
   await expect(page.get_by_role('button',name=button,exact=True)).to_be_enabled()
   await page.evaluate('window.print=()=>{}');await click(button)
   chooser=page.get_by_role('dialog',name='الختم والتوقيع',exact=True);await expect(chooser).to_be_visible()
   await chooser.get_by_role('button',name='توقيع مدير المدرسة توقيع المدير',exact=True).click()
   await chooser.get_by_role('button',name='متابعة مع المحدد',exact=True).click()
   await expect(page.get_by_role('button',name='طباعة الآن',exact=True)).to_be_visible()
   await page.emulate_media(media='print')
   await expect(page.get_by_role('img',name='توقيع مدير المدرسة',exact=True,include_hidden=True).filter(visible=True)).to_have_count(1)
   await page.pdf(path=str(OUT/(slug+'.pdf')),prefer_css_page_size=True)
   pdf=PdfReader(OUT/(slug+'.pdf'));assert all(len(s.extract_text().strip())>35 for s in pdf.pages),(slug,len(pdf.pages))
   await page.screenshot(path=str(OUT/(slug+'.png')))
   print('check ok:',slug,len(pdf.pages),'populated pages with signature')
   await page.emulate_media(media='screen')
  try:
   await go('/discipline/attendance');await click('حضوري والسجل اليومي');await page.get_by_label('تاريخ كشف حضوري',exact=True).fill('2026-12-23');await check('طباعة سجل اليوم / PDF','hadouri')
   await go('/discipline/attendance');await click('التقارير');await page.get_by_role('combobox',name='المعلم',exact=True).select_option('all');await check('طباعة التقرير','absence-report')
   await go('/discipline/assembly');await click('التقرير الأسبوعي');await check('طباعة التقرير الأسبوعي','assembly')
   await go('/discipline/supervision');await check('طباعة','supervision')
   await go('/madrasati');await check('طباعة التقرير الأسبوعي','madrasati')
   await go('/admin-followup');await click('تقرير شامل');await check('طباعة / حفظ PDF','admin-followup')
   await go('/discipline/attendance');await click('تقرير الانصراف');await check('طباعة تقرير الجميع','departure')
  except Exception:
   print('FAILED',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally:await browser.close()
asyncio.run(main())
