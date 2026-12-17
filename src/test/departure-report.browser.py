import asyncio,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
expect.set_options(timeout=15000)
async def run(p,size,tag):
 browser=await p.chromium.launch(headless=True)
 context=await signed_in_context(browser,viewport=size)
 page=await context.new_page(); errors=[]
 page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGEERROR',str(e))))
 page.on('console',lambda m:(errors.append(m.text),print('CONSOLE',m.text[:300])) if m.type=='error' else None)
 try:
  await page.goto('http://localhost:8080/discipline/attendance',wait_until='domcontentloaded')
  card=page.get_by_role('button',name='تقرير الانصراف',exact=True)
  await expect(card).to_be_visible(); await card.click()
  await expect(page.get_by_role('heading',name='تقرير الانصراف',exact=True)).to_be_visible()
  await page.get_by_label('من تاريخ',exact=True).fill('2026-11-29')
  await page.get_by_label('إلى تاريخ',exact=True).fill('2026-12-17')
  table=page.locator('table').filter(visible=True)
  await expect(table.get_by_role('columnheader',name='اليوم التالي')).to_be_visible()
  await expect(page.get_by_text(re.compile('عدد المنسوبين')).filter(visible=True)).to_be_visible()
  print(tag,'all:',await page.get_by_text(re.compile('عدد المنسوبين')).filter(visible=True).inner_text())
  kind=page.get_by_label('نوع تقرير الانصراف',exact=True)
  for v in ['same','missing','next']:
   await kind.select_option(v)
   await expect(page.get_by_text(re.compile('عدد المنسوبين')).filter(visible=True)).to_be_visible()
   print(tag,v,await table.locator('tbody tr').count(),'rows')
  await page.locator('section').filter(has=kind).screenshot(path=str(OUT/f'{tag}-next.png'))
  first=await table.locator('tbody tr').first.locator('td').nth(1).inner_text()
  await kind.select_option('all')
  await page.get_by_label('المنسوب في تقرير الانصراف',exact=True).select_option(label=first)
  await expect(page.get_by_text(re.compile('انصرافات في اليوم التالي')).filter(visible=True)).to_be_visible()
  await expect(table.get_by_role('columnheader',name='وقت الانصراف')).to_be_visible()
  await expect(page.get_by_role('button',name='طباعة التقرير الفردي')).to_be_enabled()
  print(tag,'single:',(await page.get_by_text(re.compile('انصرافات في اليوم التالي')).filter(visible=True).inner_text()).split('—')[1])
  await page.locator('section').filter(has=kind).screenshot(path=str(OUT/f'{tag}-single.png'))
  await page.emulate_media(media='print')
  doc=page.locator('.nodep-doc'); await expect(doc).to_be_visible()
  await expect(doc.get_by_text('توقيع المنسوب')).to_be_visible()
  box=await doc.bounding_box(); sw=await doc.evaluate('e=>e.scrollWidth-e.clientWidth'); assert sw<=1,sw
  await doc.screenshot(path=str(OUT/f'{tag}-print.png'))
  assert not errors,errors
  print(tag,'ok')
 except Exception:
  print(page.url); print((await page.locator('body').aria_snapshot())[:3000]); await page.screenshot(path=str(OUT/'failure.png')); raise
 finally: await browser.close()
async def main():
 async with async_playwright() as p:
  await run(p,{'width':1280,'height':1800},'desktop'); await run(p,{'width':390,'height':844},'mobile')
asyncio.run(main())
