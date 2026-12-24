# اختبار عرض محاكى: شغّل بعد تجهيز payload.json من buildStudentLevelPayload. لا يتحقق من تسجيل الدخول أو حفظ Cloud.
import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
OUT=Path("/tmp/browser/results-parent"); OUT.mkdir(parents=True,exist_ok=True)
async def main():
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(headless=True)
  ctx=await browser.new_context(viewport={'width':393,'height':852})
  async def mock(route):
   await route.fulfill(status=200,content_type='application/json',body=Path('/root/results-check/payload.json').read_text())
  await ctx.route('**/api/public/student-level',mock)
  p=await ctx.new_page()
  try:
   await p.goto('http://localhost:8080/student-level',wait_until='domcontentloaded')
   sel=p.get_by_label('اختيار الابن',exact=True)
   await expect(sel.locator('option')).to_have_count(2)
   print('check 1 ok: خيار الابن يعرض الاسمين')
   science=p.get_by_role('row').filter(has_text='العلوم')
   await expect(science.get_by_role('cell',name='٥٨ / ٦٠',exact=True)).to_be_visible()
   await expect(p.get_by_role('row').filter(has_text='الدراسات الإسلامية').get_by_role('cell',name='١٠٠ / ١٠٠',exact=True)).to_have_count(3)
   print('check 2 ok: معدل المواد ٥٨/٦٠ و١٠٠/١٠٠ دون تحويل إلى ١٠٠')
   await p.screenshot(path=str(OUT/'card.png'))
   choices=await sel.locator('option').evaluate_all('(xs)=>xs.map(x=>({v:x.value,t:x.textContent}))')
   target=next(x['v'] for x in choices if 'ريان' in x['t'])
   await sel.select_option(target)
   await expect(p.locator('strong').filter(has_text='ريان مصطفى عبدالله الهتلان')).to_be_visible()
   print('check 3 ok: فتح بطاقة ريان من اختيار الابن')
   await p.screenshot(path=str(OUT/'ryan.png'))
   await p.set_viewport_size({'width':1280,'height':1800})
   await expect(science.get_by_role('cell',name='٥٨ / ٦٠',exact=True)).to_be_visible()
   await p.screenshot(path=str(OUT/'desktop.png'))
   print('check 4 ok: بطاقة الكمبيوتر تعرض معدل المادة ونهايتها')
  except Exception:
   print(await p.locator('body').aria_snapshot());raise
  await browser.close()
asyncio.run(main())
