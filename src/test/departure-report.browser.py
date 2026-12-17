import asyncio,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/departure')
expect.set_options(timeout=15000)
async def run(p,size,tag):
 browser=await p.chromium.launch(headless=True)
 context=await signed_in_context(browser,viewport=size)
 page=await context.new_page(); errors=[]
 page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGEERROR',str(e))))
 page.on('console',lambda m:(errors.append(m.text),print('CONSOLE',m.text[:300])) if m.type=='error' else None)
 await page.add_init_script('window.print=()=>{window.__printed=(window.__printed||0)+1; window.__doc=document.querySelector(".nodep-doc")?.innerText||""}')
 try:
  await page.goto('http://localhost:8080/discipline/attendance',wait_until='domcontentloaded')
  card=page.get_by_role('button',name='تقرير الانصراف',exact=True)
  await expect(card).to_be_visible(); await card.click()
  await expect(page.get_by_role('heading',name='تقرير الانصراف',exact=True)).to_be_visible()
  await page.get_by_label('من تاريخ',exact=True).fill('2026-11-29')
  await page.get_by_label('إلى تاريخ',exact=True).fill('2026-12-17')
  table=page.locator('table').filter(visible=True)
  totals=page.get_by_text(re.compile('عدد المنسوبين')).filter(visible=True)
  await expect(table.get_by_role('columnheader',name='غير صحيح')).to_be_visible()
  await expect(totals).to_contain_text('خروج مبكر')
  print(tag,'all:',await totals.inner_text())
  kind=page.get_by_label('نوع تقرير الانصراف',exact=True)
  for v in ['same','missing','invalid','next','early']:
   await kind.select_option(v)
   await expect(totals).to_be_visible()
   print(tag,v,await table.locator('tbody tr').count(),'rows')
  end=page.get_by_label('نهاية الدوام لحساب الخروج المبكر',exact=True)
  await end.fill('11:30'); await expect(totals).to_be_visible()
  print(tag,'early@11:30',await table.locator('tbody tr').count(),'rows')
  await end.fill('')
  await kind.select_option('missing')
  await page.get_by_label('خطاب التنبيه بعد عدد مرات',exact=True).fill('1')
  first=await table.locator('tbody tr').first.locator('td').nth(1).inner_text()
  await page.get_by_role('button',name=f'طباعة خطاب تنبيه {first}',exact=True).click()
  await page.wait_for_function('window.__printed>=1')
  doc=await page.evaluate('window.__doc')
  assert 'خطاب تنبيه عدم تسجيل الانصراف' in doc and first in doc and 'توقيع المنسوب بالاطلاع' in doc and 'المعلم' not in doc,doc[:600]
  print(tag,'letter:',[l for l in doc.split('\n') if 'تكرر' in l][0][:120])
  await page.get_by_label('خطاب التنبيه بعد عدد مرات',exact=True).fill('99')
  await expect(page.get_by_role('button',name=re.compile('طباعة خطاب تنبيه'))).to_have_count(0)
  await kind.select_option('all')
  await page.get_by_label('المنسوب في تقرير الانصراف',exact=True).select_option(label=first)
  await expect(page.get_by_text(re.compile('انصرافات غير صحيحة')).filter(visible=True)).to_be_visible()
  await expect(table.get_by_role('columnheader',name='خروج مبكر (دقيقة)')).to_be_visible()
  await page.emulate_media(media='print')
  d=page.locator('.nodep-doc'); await expect(d).to_be_visible()
  await expect(d.get_by_text('توقيع المنسوب')).to_be_visible()
  await d.screenshot(path=str(OUT/f'{tag}-print.png'))
  await page.emulate_media(media='screen')
  await page.get_by_label('المنسوب في تقرير الانصراف',exact=True).select_option('all')
  await page.emulate_media(media='print')
  sw=await d.evaluate('e=>e.scrollWidth-e.clientWidth'); assert sw<=1,sw
  await d.screenshot(path=str(OUT/f'{tag}-print-all.png'))
  await page.emulate_media(media='screen')
  await page.goto('http://localhost:8080/dashboard',wait_until='domcontentloaded')
  tile=page.get_by_role('button',name=re.compile('لم يسجّل الانصراف'))
  await expect(tile).to_be_visible(); await tile.click()
  det=page.locator('#daily-followup-details')
  await expect(det.get_by_text(re.compile('بحسب آخر كشف حضوري'))).to_be_visible()
  print(tag,'dashboard:',(await tile.inner_text()).replace('\n',' | '),'rows',await det.locator('li').count())
  await det.screenshot(path=str(OUT/f'{tag}-dash.png'))
  assert not errors,errors
  print(tag,'ok')
 except Exception:
  print(page.url); print((await page.locator('body').aria_snapshot())[:3000]); await page.screenshot(path=str(OUT/'failure.png')); raise
 finally: await browser.close()
async def main():
 async with async_playwright() as p:
  await run(p,{'width':1280,'height':1800},'desktop'); await run(p,{'width':390,'height':844},'mobile')
asyncio.run(main())
