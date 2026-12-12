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
  page.on('pageerror',lambda e:print('PAGEERROR',e))
  page.on('console',lambda m:print('CONSOLE',m.text) if m.type=='error' else None)
  try:
   await page.goto('http://localhost:8080/users',wait_until='domcontentloaded')
   await page.get_by_role('link',name='الطلاب أسماء الطلاب حسب الصف والفصل',exact=True).click()
   grades=page.get_by_role('region',name='الصفوف',exact=True)
   await expect(grades).to_be_visible()
   await grades.get_by_role('link').filter(has_text='خامس').click()
   classes=page.get_by_role('region',name='فصول الصف',exact=True)
   await expect(classes).to_be_visible()
   await expect(grades).to_have_count(0)
   for name in ['خامس ١','خامس ٢','خامس ٣','خامس ٤']:
    await expect(classes.get_by_role('link').filter(has_text=name)).to_be_visible()
   await page.screenshot(path=str(OUT/'classes.png'))
   await classes.get_by_role('link').filter(has_text='خامس ١').click()
   await expect(classes).to_have_count(0)
   await expect(page.get_by_role('button',name='طباعة الفصل',exact=True)).to_be_visible()
   assert await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
   print('check 1 ok: grade opens four class choices, class opens names on mobile')
   await page.get_by_role('button',name='طباعة الفصل',exact=True).click()
   options=page.get_by_role('dialog',name='طباعة سجل الطلاب',exact=True)
   await expect(options).to_be_visible()
   await options.get_by_role('textbox',name='عنوان السجل',exact=True).fill('بيان أسماء طلاب خامس ١')
   await options.get_by_role('checkbox',name='جوال ولي الأمر',exact=True).check()
   await options.get_by_role('checkbox',name='المتابعة',exact=True).uncheck()
   await options.get_by_role('textbox',name='أعمدة متابعة إضافية',exact=True).fill('الأسبوع الأول، الأسبوع الثاني')
   await options.get_by_role('button',name='معاينة السجل',exact=True).click()
   preview=page.get_by_role('dialog',name='معاينة سجل الطلاب',exact=True)
   await expect(preview).to_be_visible()
   await expect(preview.get_by_role('columnheader',name='الأسبوع الأول',exact=True)).to_be_visible()
   await expect(preview.get_by_role('columnheader',name='المتابعة',exact=True)).to_have_count(0)
   count=await preview.get_by_role('row').count()-await preview.get_by_role('table').count()
   await preview.get_by_role('button',name='طباعة المستند',exact=True).click()
   chooser=page.get_by_role('dialog',name='الختم والتوقيع',exact=True)
   await expect(chooser).to_be_visible()
   await chooser.get_by_role('button',name='إلغاء',exact=True).click()
   await expect(chooser).to_have_count(0)
   await preview.get_by_role('button',name='طباعة المستند',exact=True).click()
   async with context.expect_page() as pi:
    await chooser.get_by_role('button',name='متابعة بدون ختم أو توقيع',exact=True).click()
   popup=await pi.value
   await expect(popup.get_by_role('columnheader',name='الأسبوع الأول',exact=True)).to_be_visible()
   await popup.emulate_media(media='print')
   await popup.pdf(path=str(OUT/'class.pdf'),format='A4')
   n=len(PdfReader(OUT/'class.pdf').pages)
   assert n==(count+39)//40,(n,count)
   print('check 2 ok: selected title/columns, cancel, class PDF',count,'students',n,'pages')
   await popup.close()
   # Read-only DOM fixture: exercise exactly forty rows without saving any student.
   await preview.get_by_role('table').evaluate('table => { const body=table.tBodies[0]; while(body.rows.length<40) body.append(body.rows[0].cloneNode(true)); }')
   await expect(preview.get_by_role('row')).to_have_count(41)
   await preview.get_by_role('button',name='طباعة المستند',exact=True).click()
   await expect(chooser).to_be_visible()
   await chooser.get_by_role('button',name='ختم المدرسة المعتمد ختم المدرسة',exact=True).click()
   await chooser.get_by_role('button',name='توقيع مدير المدرسة توقيع المدير',exact=True).click()
   async with context.expect_page() as pi:
    await chooser.get_by_role('button',name='متابعة مع المحدد',exact=True).click()
   popup=await pi.value
   await expect(popup.get_by_role('img',name='ختم المدرسة',exact=True)).to_be_visible()
   await popup.emulate_media(media='print')
   await popup.pdf(path=str(OUT/'forty-sealed.pdf'),format='A4')
   assert len(PdfReader(OUT/'forty-sealed.pdf').pages)==1
   print('check 4 ok: forty rows with seal and signature fit one full-width A4 page')
   await popup.close()
   await preview.get_by_role('button',name='إغلاق المعاينة',exact=True).click()
   await page.get_by_role('link',name='العودة إلى الفصول',exact=True).click()
   await expect(classes).to_be_visible()
   await classes.get_by_role('link').filter(has_text='خامس الكل').click()
   await page.set_viewport_size({'width':1280,'height':1800})
   await page.get_by_role('button',name='طباعة الصف كاملًا',exact=True).click()
   await options.get_by_role('button',name='معاينة السجل',exact=True).click()
   await expect(preview).to_be_visible()
   count=await preview.get_by_role('row').count()-await preview.get_by_role('table').count()
   await preview.get_by_role('button',name='طباعة المستند',exact=True).click()
   async with context.expect_page() as pi:
    await chooser.get_by_role('button',name='متابعة بدون ختم أو توقيع',exact=True).click()
   popup=await pi.value
   await expect(popup.get_by_role('table').first).to_be_visible()
   await popup.emulate_media(media='print')
   await popup.pdf(path=str(OUT/'all.pdf'),format='A4')
   n=len(PdfReader(OUT/'all.pdf').pages)
   assert n==(count+39)//40,(n,count)
   print('check 3 ok: all grade students, desktop PDF',count,'students',n,'pages')
   await popup.screenshot(path=str(OUT/'print.png'))
   await popup.close()
  except Exception:
   print(await page.locator('body').aria_snapshot())
   await page.screenshot(path=str(OUT/'failure.png'))
   raise
  await browser.close()
asyncio.run(main())
