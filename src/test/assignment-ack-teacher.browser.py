import asyncio,re,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
calls=[]
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser,viewport={'width':393,'height':852})
  page=await context.new_page()
  page.on('pageerror',lambda e: print('PAGEERROR',e))
  # لا تغيير في البيانات الحقيقية: يُعترض طلب الإقرار ويُعاد وقت ثابت (القاعدة نفسها اختُبرت في قاعدة البيانات مع تراجع)
  async def fake(route):
   calls.append(route.request.post_data); await route.fulfill(status=200,content_type='application/json',body=json.dumps('2026-12-28T12:24:00+00:00'))
  await page.route('**/rest/v1/rpc/acknowledge_assignment*',fake)
  try:
   await page.goto('http://localhost:8080/dashboard',wait_until='domcontentloaded')
   link=page.get_by_role('link',name=re.compile('قرار تكليف بانتظار إقرارك'))
   await expect(link).to_be_visible()
   await link.click()
   await expect(page.get_by_role('heading',name='قرارات تكليفي')).to_be_visible()
   btn=page.get_by_role('button',name='اطلعت وأقر',exact=True)
   await expect(btn).to_have_count(1)
   await btn.scroll_into_view_if_needed()
   await page.screenshot(path=str(OUT/'before.png'))
   await btn.click()
   await expect(page.get_by_text(re.compile('أقررت بالقرار: .*١٤٤٨ هـ الموافق ٢٨‏/١٢‏/٢٠٢٦ م، الساعة ٣:٢٤'))).to_be_visible()
   await expect(btn).to_have_count(0)
   print('rpc calls',calls)
   await page.screenshot(path=str(OUT/'after.png'))
   await page.get_by_role('button',name='عرض وطباعة').click()
   doc=page.locator('.print-doc .assignment-decision')
   await expect(doc).to_contain_text('التوقيـــع: اطّلع وأقرّ إلكترونيًا من حسابه')
   await expect(doc).to_contain_text(re.compile('تاريخ الإقرار: .*الساعة ٣:٢٤'))
   print('check ok: teacher acknowledges, printed decision shows date')
  except Exception:
   print('FAILED at',page.url); print((await page.locator('body').aria_snapshot())[:3000]); raise
  finally: await browser.close()
asyncio.run(main())
