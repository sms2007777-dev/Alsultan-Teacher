import asyncio, json, uuid
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/eval-photos'); expect.set_options(timeout=20000)
USER='a77e60f2-b013-4b94-ad5d-66f9cc178959'
async def run(browser, viewport, tag):
    ctx=await signed_in_context(browser, viewport=viewport); page=await ctx.new_page()
    rows=[]; evidence=[]; writes=[]; failed={'value':False}
    for title,status,due in [('الأقرب موعدًا','not_started','2027-01-01'),('الاستكمال','needs_completion',None),('لم يبدأ','not_started',None),('قيد التنفيذ','in_progress',None),('بانتظار الاعتماد','submitted',None),('معتمد','completed',None)]:
        rows.append(dict(id=str(uuid.uuid4()),title=title,status=status,due_date=due,node_id=None,role_id=None,description='',instructions='',accepted_evidence='',review_notes='',kind='internal',source_name='',source_url='',source_date=None,verified_at=None,due_manual=False,priority='medium',archived=False,created_at='2026-12-19T00:00:00Z',updated_at='2026-12-19T00:00:00Z'))
    assignments=[dict(id=str(uuid.uuid4()),req_id=r['id'],user_id=USER,name='مكلف الاختبار',is_primary=True) for r in rows]
    async def guard(route):
        req=route.request; u=req.url
        if '/storage/v1/object/sign/external-eval' in u:
            if req.method=='POST': return await route.fulfill(status=200,content_type='application/json',body=json.dumps({'signedURL':'/object/sign/external-eval/test.pdf?token=test'}))
            return await route.fulfill(status=200,content_type='application/pdf',body=(OUT/(tag+'.pdf')).read_bytes())
        if '/storage/v1/object/external-eval' in u:
            writes.append('storage')
            if req.method == 'POST':
                from email.parser import BytesParser
                from email.policy import default
                raw=req.post_data_buffer
                if raw:
                    msg=BytesParser(policy=default).parsebytes(('Content-Type: '+req.headers.get('content-type','')+'\r\nMIME-Version: 1.0\r\n\r\n').encode()+raw)
                    for part in msg.walk():
                        data=part.get_payload(decode=True)
                        if data and data.startswith(b'%PDF'): (OUT/(tag+'.pdf')).write_bytes(data)
            return await route.fulfill(status=200,content_type='application/json',body=json.dumps({'Key':'external-eval/test','Id':str(uuid.uuid4())}))
        if req.method=='GET':
            for table,data in [('eval_requirements',rows),('eval_assignees',assignments),('eval_evidence',evidence)]:
                if '/rest/v1/'+table+'?' in u:
                    return await route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
            return await route.continue_()
        if '/rest/v1/eval_evidence' in u:
            if req.method=='PATCH':
                eid=u.split('id=eq.')[1].split('&')[0]; assert req.post_data_json=={'superseded':True}; writes.append('withdraw')
                for e in evidence:
                    if e['id']==eid: e['superseded']=True
                return await route.fulfill(status=204,body='')
            writes.append('evidence'); items=req.post_data_json; assert isinstance(items,list)
            if failed['value']:
                return await route.fulfill(status=400,content_type='application/json',body=json.dumps({'message':'test failure','code':'23514'}))
            for item in items:
                item.update(id=str(uuid.uuid4()),created_at='2026-12-19T09:00:00Z',superseded=False)
                evidence.insert(0,item)
                for r in rows:
                    if r['id']==item['req_id'] and r['status']=='not_started': r['status']='in_progress'
            return await route.fulfill(status=200,content_type='application/json',body=json.dumps(items))
        if '/rest/v1/rpc/eval_set_status' in u:
            data=req.post_data_json; assert data['_status']=='submitted'; writes.append('submitted')
            for r in rows:
                if r['id']==data['_id']: r['status']='submitted'
            return await route.fulfill(status=204,body='')
        if '/rest/v1/rpc/' in u and any(k in u for k in ('eval_due_alerts','eval_is_reviewer','eval_can_approve','platform_people_directory','has_role','my_')):
            return await route.continue_()
        if '/rest/v1/' in u: raise AssertionError('Unexpected write '+req.method+' '+u)
        return await route.continue_()
    page.on('pageerror',lambda e: print('PAGEERROR',e)); page.on('console',lambda m: m.type=='error' and print('CONSOLE',m.text))
    await page.route('**/rest/v1/**',guard); await page.route('**/storage/v1/**',guard)
    try:
        await page.goto('http://localhost:8080/external-eval',wait_until='domcontentloaded')
        await expect(page.get_by_role('button',name='متطلباتي',exact=False)).to_be_visible()
        await page.get_by_role('button',name='متطلباتي',exact=False).click()
        card=page.get_by_role('article',name='الأقرب موعدًا',exact=True)
        await expect(card.get_by_role('button',name='تصوير شاهد',exact=True)).to_be_visible()
        async with page.expect_file_chooser() as fc:
            await card.get_by_role('button',name='تصوير شاهد',exact=True).click()
        chooser=await fc.value
        await expect(card.get_by_label('كاميرا الشاهد',exact=True)).to_have_attribute('capture','environment')
        await chooser.set_files(str(OUT/'red.png'))
        await expect(card.get_by_role('img',name='الصورة 1',exact=True)).to_be_visible()
        assert writes.count('storage')==0
        async with page.expect_file_chooser() as fc:
            await card.get_by_role('button',name='تصوير صورة أخرى',exact=True).click()
        await (await fc.value).set_files(str(OUT/'blue.png'))
        await expect(card.get_by_role('img',name='الصورة 2',exact=True)).to_be_visible()
        await card.get_by_role('button',name='تقديم الصورة 2',exact=True).click()
        async with page.expect_file_chooser() as fc:
            await card.get_by_role('button',name='إضافة صور من الجهاز',exact=True).click()
        await (await fc.value).set_files(str(OUT/'red.png'))
        await expect(card.get_by_role('img',name='الصورة 3',exact=True)).to_be_visible()
        await card.get_by_role('button',name='حذف الصورة 3',exact=True).click()
        await expect(card.get_by_role('img')).to_have_count(2)
        await card.get_by_role('button',name='دمج الصور في PDF',exact=True).click()
        await expect(card.get_by_text('ملف PDF جاهز:',exact=False)).to_be_visible()
        await card.screenshot(path=str(OUT/(tag+'-ready.png')))
        failed['value']=True
        await card.get_by_role('button',name='رفع ملف PDF',exact=True).click()
        await expect(page.get_by_text('تعذّر حفظ الشاهد؛ حاول مجددًا',exact=True)).to_be_visible()
        await expect(card.get_by_role('button',name='رفع ملف PDF',exact=True)).to_be_enabled()
        await expect(card.get_by_role('img')).to_have_count(2)
        failed['value']=False
        await card.get_by_role('button',name='رفع ملف PDF',exact=True).click()
        await expect(card.get_by_text('📎 1 شاهد',exact=True)).to_be_visible()
        await expect(card.get_by_role('img')).to_have_count(0)
        assert len(evidence)==1 and evidence[0]['mime']=='application/pdf'
        assert evidence[0]['file_name']=='شاهد-مصوّر.pdf'
        from pypdf import PdfReader
        pdf=PdfReader(OUT/(tag+'.pdf'))
        assert len(pdf.pages)==2
        assert pdf.pages[0].mediabox.width > pdf.pages[0].mediabox.height
        assert pdf.pages[1].mediabox.width < pdf.pages[1].mediabox.height
        await card.get_by_role('button',name='فتح المتطلب: الأقرب موعدًا',exact=True).click()
        # Detail offers the same native camera and retains photos until upload.
        detail=page.get_by_role('heading',name='الأقرب موعدًا',exact=True).locator('../..')
        await expect(detail.get_by_role('button',name='تصوير شاهد',exact=True)).to_be_visible()
        async with page.expect_file_chooser() as fc:
            await detail.get_by_role('button',name='تصوير شاهد',exact=True).click()
        await (await fc.value).set_files(str(OUT/'red.png'))
        await expect(detail.get_by_role('img',name='الصورة 1',exact=True)).to_be_visible()
        await detail.get_by_role('button',name='إلغاء الصور',exact=True).click()
        await expect(detail.get_by_role('button',name='تصوير شاهد',exact=True)).to_be_visible()
        assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        print(tag+' OK: camera chooser, ordering, removal, PDF 2 pages, failed upload retained, single evidence, detail camera')
    except Exception:
        print(await page.locator('body').aria_snapshot())
        await page.screenshot(path=str(OUT/(tag+'-failure.png')))
        raise
    finally: await ctx.close()
async def main():
    from PIL import Image
    OUT.mkdir(parents=True,exist_ok=True)
    Image.new('RGB',(500,800),'red').save(OUT/'red.png')
    Image.new('RGB',(900,400),'blue').save(OUT/'blue.png')
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True)
        await run(b,{'width':393,'height':852},'mobile')
        await run(b,{'width':1280,'height':1800},'desktop')
        await b.close()
asyncio.run(main())
