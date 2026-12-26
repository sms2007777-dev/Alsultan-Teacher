# Read-only: certificate rows are network fixtures; no school data is saved.
import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
from pypdf import PdfReader
OUT=Path(__file__).parent
expect.set_options(timeout=15000)
rows=[{'id':f'fixture-{i}','serial':i,'recipient_name':f'مكرم التحقق {i}','teacher_id':None,'title':'شهادة شكر وتقدير','body':'شكرًا على الجهود المتميزة والعطاء في خدمة المدرسة.','design':'royal','signers':[{'title':'مدير المدرسة','name':'اسم المدير غير المطبوع'},{'title':'وكيل شؤون الطلاب','name':'اسم الوكيل المحفوظ'}],'cert_date':'2026-12-24'} for i in [1,2]]
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await signed_in_context(browser,viewport={'width':1280,'height':1800},is_mobile=True,has_touch=True)
  page=await ctx.new_page();page.on('pageerror',lambda e:print('PAGEERROR',e));page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR',m.text))
  async def fixture(route):
   assert route.request.method=='GET'
   await route.fulfill(status=200,content_type='application/json',body=json.dumps(rows))
  await page.route('**/rest/v1/recognition_certificates*',fixture)
  async def select_signature(stamp=False,html=None):
   dialog=page.get_by_role('dialog',name='الختم والتوقيع',exact=True)
   await expect(dialog).to_be_visible()
   if html is not None:await page.evaluate('''html=>{const sheets=document.querySelectorAll('.cert-page');const original=Array.from(sheets[0].childNodes);const parent=sheets[1].parentNode;const sibling=sheets[1].nextSibling;sheets[0].innerHTML='<div style="padding:50px">'+html+'</div>';sheets[1].remove();window.addEventListener('afterprint',()=>{sheets[0].replaceChildren(...original);parent.insertBefore(sheets[1],sibling);},{once:true,capture:true});}''',html)
   await dialog.get_by_role('button',name='توقيع مدير المدرسة توقيع المدير',exact=True).click()
   if stamp:await dialog.get_by_role('button',name='ختم المدرسة المعتمد ختم المدرسة',exact=True).click()
   await dialog.get_by_role('button',name='متابعة مع المحدد',exact=True).click()
   await expect(page.get_by_role('button',name='طباعة الآن',exact=True)).to_be_visible()
  async def finish():
   await page.emulate_media(media='screen')
   await expect(page.get_by_role('button',name='إغلاق الطباعة',exact=True)).to_have_count(0)
  async def pdf(slug,n):
   await page.emulate_media(media='print');await page.pdf(path=str(OUT/f'{slug}.pdf'),prefer_css_page_size=True,print_background=True)
   doc=PdfReader(OUT/f'{slug}.pdf');assert len(doc.pages)==n,(slug,len(doc.pages));assert all(len(s.extract_text().strip())>25 for s in doc.pages)
  try:
   await page.goto('http://localhost:8080/recognition/certificates',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='السجل (٢)',exact=True)).to_be_visible()
   await page.get_by_role('button',name='السجل (٢)',exact=True).click()
   await page.evaluate('window.print=()=>{}')
   await page.get_by_role('button',name='طباعة كل النتائج (٢)',exact=True).click()
   await select_signature(stamp=True)
   await expect(page.get_by_text('اسم المدير غير المطبوع',exact=True)).to_have_count(0)
   await expect(page.get_by_text('اسم الوكيل المحفوظ',exact=True)).to_have_count(2)
   await expect(page.get_by_role('img',name='توقيع مدير المدرسة',exact=True)).to_have_count(2)
   await page.emulate_media(media='print')
   positions=await page.evaluate('''() => Array.from(document.querySelectorAll('.cert-page')).map(sheet=>{let slot=sheet.querySelector('[data-principal-signature]'),sig=slot.querySelector('.school-document-signature'),title=slot.previousElementSibling; let a=sig.getBoundingClientRect(), b=title.getBoundingClientRect(), r=sheet.getBoundingClientRect();return {below:a.top>=b.bottom-1,inside:a.bottom<=r.bottom,labels:sheet.innerText.match(/مدير المدرسة/g)?.length}})''')
   assert all(x['below'] and x['inside'] and x['labels']==1 for x in positions),positions
   await page.screenshot(path=str(OUT/'certificates-signed.png'))
   await pdf('certificates-signed',2)
   await finish();await expect(page.get_by_role('img',name='توقيع مدير المدرسة',exact=True)).to_have_count(0)
   print('check 1 ok: certificate signature below existing title; no principal name or duplicate title; exactly two populated pages')
   # Exercise the shared inserter with the existing structures used across official reports.
   structures={
    'named': '<h1>تقرير التحقق الرسمي</h1><p>محتوى محفوظ في الورقة</p><div style="margin-top:50px;text-align:center;width:220px"><b>مدير المدرسة</b><p>اسم المدير الموجود</p><p style="margin-top:20px">التوقيع: ....................</p></div>',
    'breaks': '<h1>قرار التحقق الرسمي</h1><div style="margin-top:80px;text-align:center;width:220px"><b>مدير المدرسة</b><br/>اسم المدير الموجود<br/>التوقيع: ................</div>',
    'inline': '<h1>محضر التحقق الرسمي</h1><div style="margin-top:80px;width:220px">مدير المدرسة / اسم المدير الموجود<div style="margin-top:30px">التوقيع</div></div>',
    'table': '<h1>كشف التحقق الرسمي</h1><table style="width:80%;margin-top:80px;border-collapse:collapse"><thead><tr><th>معلم المادة</th><th>مدير المدرسة</th></tr></thead><tbody><tr><td>اسم المعلم</td><td>اسم المدير الموجود</td></tr><tr style="height:80px"><td>التوقيع: ................</td><td>التوقيع: ................</td></tr></tbody></table>',
    'no-title': '<h1>سجل التحقق الرسمي</h1><p>محتوى محفوظ بلا اسم أو صفة مدير</p>',
   }
   for slug,html in structures.items():
    await page.get_by_role('button',name='السجل (٢)',exact=True).click()
    await page.get_by_role('button',name='طباعة كل النتائج (٢)',exact=True).click();await select_signature(html=html)
    await expect(page.get_by_role('img',name='توقيع مدير المدرسة',exact=True)).to_have_count(1)
    if slug!='no-title':
     assert await page.evaluate('document.querySelector(".cert-page").textContent.split("اسم المدير الموجود").length-1')==1
     geometry=await page.evaluate('''()=>{const sig=document.querySelector('.school-document-signature').getBoundingClientRect();const walk=document.createTreeWalker(document.querySelector('.cert-page'),NodeFilter.SHOW_TEXT);while(walk.nextNode()){if(walk.currentNode.textContent.includes('اسم المدير الموجود')){let range=document.createRange();range.selectNodeContents(walk.currentNode);let name=range.getBoundingClientRect();return {below:sig.top>=name.bottom-1};}}}''')
     assert geometry['below'],(slug,geometry)
    await pdf(slug,1);await finish()
    print('check 2 ok:',slug,'uses existing name area without a blank signature page')
   await page.get_by_role('button',name='السجل (٢)',exact=True).click()
   await page.get_by_role('button',name='طباعة كل النتائج (٢)',exact=True).click();await select_signature(html='<style>.empty{height:100px}</style><div class=empty></div>')
   await expect(page.get_by_role('img',name='توقيع مدير المدرسة',exact=True)).to_have_count(0)
   await page.get_by_role('button',name='إغلاق الطباعة',exact=True).click();print('check 3 ok: no signature is inserted on an empty document')
  except Exception:
   print('FAILED',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally:await browser.close()
asyncio.run(main())
