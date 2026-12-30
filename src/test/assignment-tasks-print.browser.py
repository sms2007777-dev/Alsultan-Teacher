import asyncio
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
expect.set_options(timeout=20000)
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  c=await signed_in_context(b,viewport={'width':1280,'height':1800})
  await c.add_init_script("window.print=()=>{window.__printed=(window.__printed||0)+1}")
  page=await c.new_page()
  dialogs=[]
  async def ond(d): dialogs.append(d.message[:80]); await d.dismiss()
  page.on('dialog',ond)
  page.on('pageerror',lambda e: print('PAGEERROR',e))
  try:
   await page.goto('http://localhost:8080/assignments',wait_until='domcontentloaded')
   await page.get_by_role('button',name='قرارات التكليف',exact=True).click()
   await expect(page.get_by_text('حسين علي الشليان').first).to_be_visible()
   card=page.locator('article').filter(has_text='حسين علي الشليان')
   await card.get_by_role('button',name='طباعة',exact=True).click()
   await page.get_by_role('button',name='متابعة بدون ختم أو توقيع').click()
   await expect(page.get_by_role('button',name='طباعة الآن')).to_be_visible()
   for f in page.frames:
    sec=f.locator('section').filter(has=f.locator('h2',has_text='المهام المرفقة'))
    n=await sec.count()
    print('frame',f.url[:40],'sections',n)
    if n:
     print('items',await sec.first.locator('li').count()); print((await sec.first.locator('li').first.text_content())[:90]); print((await sec.first.locator('p').all_text_contents()))
   print('dialogs',dialogs)
   await page.screenshot(path='print.png')
  except Exception:
   print((await page.locator('body').aria_snapshot())[:2500]); raise
  finally: await b.close()
asyncio.run(main())
