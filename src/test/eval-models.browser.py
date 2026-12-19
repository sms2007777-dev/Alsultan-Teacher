import asyncio,json,uuid
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
USER='a77e60f2-b013-4b94-ad5d-66f9cc178959'
async def run(browser,viewport,tag):
 ctx=await signed_in_context(browser,viewport=viewport); page=await ctx.new_page()
 rid=str(uuid.uuid4()); writes=[]; fail=False
 row=dict(id=rid,title='متطلب النموذج التجريبي',status='not_started',due_date=None,node_id=None,role_id=None,description='',instructions='',accepted_evidence='',evidence_items=[],review_notes='',kind='internal',source_name='',source_url='',source_date=None,verified_at=None,due_manual=False,priority='medium',archived=False,created_at='2026-12-19T00:00:00Z',updated_at='2026-12-19T00:00:00Z',model_file=None)
 asg=[dict(id=str(uuid.uuid4()),req_id=rid,user_id=USER,name='مكلف الاختبار',is_primary=True)]
 async def guard(route):
  req=route.request; u=req.url
  if '/storage/v1/' in u:
   writes.append(req.method+' storage')
   if '/object/sign/' in u: return await route.fulfill(status=200,content_type='application/json',body=json.dumps({'signedURL':'/object/sign/eval-models/test?token=mock'}))
   return await route.fulfill(status=200,content_type='application/json',body=json.dumps({'Key':'eval-models/test','Id':str(uuid.uuid4())}))
  if req.method=='GET':
   for table,data in [('eval_requirements',[row]),('eval_assignees',asg),('eval_evidence',[]),('eval_events',[])]:
    if '/rest/v1/'+table+'?' in u: return await route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
   return await route.continue_()
  if '/rest/v1/eval_requirements?' in u and req.method=='PATCH':
   data=req.post_data_json; assert list(data)==['model_file']; writes.append('metadata')
   if fail: return await route.fulfill(status=200,content_type='application/json',body='null')
   row.update(data); row['updated_at']='2026-12-19T09:37:00Z'
   return await route.fulfill(status=200,content_type='application/json',body=json.dumps({'updated_at':row['updated_at']}))
  if '/rest/v1/rpc/' in u: return await route.continue_()
  if '/rest/v1/' in u: raise AssertionError('Unexpected write '+req.method)
  return await route.continue_()
 await page.route('**/rest/v1/**',guard); await page.route('**/storage/v1/**',guard)
 page.on('pageerror',lambda e: print('PAGEERROR',e))
 page.on('dialog',lambda d: asyncio.ensure_future(d.accept()))
 try:
  await page.goto('http://localhost:8080/external-eval',wait_until='domcontentloaded')
  await expect(page.get_by_role('button',name='متطلباتي',exact=False)).to_be_visible()
  await page.get_by_role('button',name='متطلباتي',exact=False).click()
  card=page.get_by_role('article',name=row['title'],exact=True)
  await expect(card).to_be_visible()
  await card.get_by_role('button',name='فتح المتطلب: '+row['title'],exact=True).click()
  section=page.get_by_role('region',name='نموذج المتطلب',exact=True)
  await expect(section.get_by_role('button',name='إرفاق النموذج',exact=True)).to_be_visible()
  await section.get_by_label('نوع الملف التوضيحي',exact=True).select_option('example')
  async with page.expect_file_chooser() as fc: await section.get_by_role('button',name='إرفاق النموذج',exact=True).click()
  await (await fc.value).set_files({'name':'مثال.docx','mimeType':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','buffer':b'model test'})
  await expect(section.get_by_role('button',name='عرض النموذج',exact=True)).to_be_visible()
  await expect(section.get_by_text('مثال شاهد: مثال.docx',exact=True)).to_be_visible()
  assert row['status']=='not_started' and writes.count('metadata')==1
  assert await section.evaluate("el=>!!(el.compareDocumentPosition(document.querySelector('input[placeholder]')) & Node.DOCUMENT_POSITION_FOLLOWING)")
  async with page.expect_response(lambda r: '/object/sign/' in r.url): await section.get_by_role('button',name='عرض النموذج',exact=True).click()
  await page.get_by_role('button',name='إغلاق',exact=True).click()
  await expect(card.get_by_text('لم يبدأ',exact=True)).to_be_visible()
  await expect(card.get_by_role('button',name='إرسال للمراجعة',exact=True)).to_have_count(0)
  await card.get_by_role('button',name='فتح المتطلب: '+row['title'],exact=True).click()
  await expect(section.get_by_role('button',name='عرض النموذج',exact=True)).to_be_visible()
  fail=True
  async with page.expect_file_chooser() as fc: await section.get_by_role('button',name='استبدال النموذج',exact=True).click()
  await (await fc.value).set_files({'name':'بديل.docx','mimeType':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','buffer':b'replacement test'})
  await expect(page.get_by_text('تغيّر المتطلب؛ أعد فتحه قبل إرفاق النموذج',exact=True)).to_be_visible()
  await expect(section.get_by_text('مثال شاهد: مثال.docx',exact=True)).to_be_visible()
  assert 'DELETE storage' in writes
  fail=False
  await section.get_by_role('button',name='إزالة النموذج',exact=True).click()
  await expect(section.get_by_role('button',name='عرض النموذج',exact=True)).to_have_count(0)
  assert row['model_file'] is None and row['status']=='not_started'
  print(tag+' OK: model upload, view, persistence, no evidence/status, conflict rollback, remove')
 except:
  print(await page.locator('body').aria_snapshot()); raise
 finally: await ctx.close()
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  await run(b,{'width':1280,'height':1800},'desktop'); await run(b,{'width':393,'height':852},'mobile'); await b.close()
asyncio.run(main())
