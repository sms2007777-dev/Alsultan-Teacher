import asyncio, json, uuid
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
expect.set_options(timeout=20000)
USER='a77e60f2-b013-4b94-ad5d-66f9cc178959'
async def run(browser, viewport, tag):
    ctx=await signed_in_context(browser, viewport=viewport); page=await ctx.new_page()
    items=[dict(id='i%d'%n,title=t) for n,t in enumerate(['سجل الاجتماعات','خطة المتابعة','محضر اللجنة','تقرير الإنجاز'])]
    base=dict(node_id=None,role_id=None,description='',instructions='',review_notes='',kind='internal',source_name='',source_url='',source_date=None,verified_at=None,due_manual=False,priority='medium',archived=False,created_at='2026-12-19T00:00:00Z',updated_at='2026-12-19T00:00:00Z',due_date=None)
    rows=[dict(base,id=str(uuid.uuid4()),title='متطلب بعناصر',status='not_started',accepted_evidence='النص الأصلي القديم',evidence_items=items),
          dict(base,id=str(uuid.uuid4()),title='متطلب بلا عناصر',status='not_started',accepted_evidence='',evidence_items=[])]
    evidence=[]; writes=[]; saved={}
    assignments=[dict(id=str(uuid.uuid4()),req_id=r['id'],user_id=USER,name='مكلف الاختبار',is_primary=True) for r in rows]
    async def guard(route):
        req=route.request; u=req.url
        if '/storage/v1/object/external-eval' in u:
            return await route.fulfill(status=200,content_type='application/json',body=json.dumps({'Key':'external-eval/test','Id':str(uuid.uuid4())}))
        if req.method=='GET':
            for table,data in [('eval_requirements',rows),('eval_assignees',assignments),('eval_evidence',evidence)]:
                if '/rest/v1/'+table+'?' in u:
                    return await route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
            return await route.continue_()
        if '/rest/v1/eval_evidence' in u:
            if req.method=='PATCH':
                eid=u.split('id=eq.')[1].split('&')[0]; body=req.post_data_json; writes.append(body)
                for e in evidence:
                    if e['id']==eid: e.update(body)
                return await route.fulfill(status=204,body='')
            data=req.post_data_json
            for it in data:
                it.update(id=str(uuid.uuid4()),created_at='2026-12-19T09:00:00Z',superseded=False); evidence.insert(0,it)
            return await route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
        if '/rest/v1/eval_requirements' in u and req.method=='PATCH':
            saved.update(req.post_data_json); rid=u.split('id=eq.')[1].split('&')[0]
            return await route.fulfill(status=200,content_type='application/json',body=json.dumps({'id':rid}))
        if '/rest/v1/rpc/' in u and any(k in u for k in ('eval_due_alerts','eval_is_reviewer','eval_can_approve','platform_people_directory','has_role','my_')):
            return await route.continue_()
        if '/rest/v1/' in u: raise AssertionError('Unexpected write '+req.method+' '+u)
        return await route.continue_()
    page.on('pageerror',lambda e: print('PAGEERROR',e)); page.on('dialog',lambda d: asyncio.ensure_future(d.accept()))
    await page.route('**/rest/v1/**',guard); await page.route('**/storage/v1/**',guard)
    try:
        await page.goto('http://localhost:8080/external-eval',wait_until='domcontentloaded')
        await expect(page.get_by_role('button',name='متطلباتي',exact=False)).to_be_visible()
        await page.get_by_role('button',name='متطلباتي',exact=False).click()
        card=page.get_by_role('article',name='متطلب بعناصر',exact=True); plain=page.get_by_role('article',name='متطلب بلا عناصر',exact=True)
        prog=card.get_by_test_id('items-progress')
        await expect(prog).to_have_text('العناصر ٠ من ٤')
        await expect(plain.get_by_test_id('items-progress')).to_have_count(0)
        await expect(plain.get_by_role('combobox')).to_have_count(0)
        # بلا اختيار عنصر لا يبدأ الرفع
        await card.get_by_role('button',name='رفع شاهد',exact=True).click()
        await expect(page.get_by_text('اختر العنصر الذي يغطيه الشاهد أولًا').first).to_be_visible()
        assert not evidence
        sel=card.get_by_label('العنصر الذي يغطيه شاهد متطلب بعناصر')
        f=dict(name='a.pdf',mimeType='application/pdf',buffer=b'%PDF-1.4 test')
        await sel.select_option('i0')
        async with page.expect_file_chooser() as fc:
            await card.get_by_role('button',name='رفع شاهد',exact=True).click()
        await (await fc.value).set_files(f)
        await expect(prog).to_have_text('العناصر ١ من ٤')
        assert evidence[0]['item_id']=='i0'
        await expect(sel).to_have_value('')
        await sel.select_option('__other__')
        async with page.expect_file_chooser() as fc:
            await card.get_by_role('button',name='رفع شاهد',exact=True).click()
        await (await fc.value).set_files(dict(f,name='b.pdf'))
        await expect(card.get_by_text('📎 2 شاهد',exact=True)).to_be_visible()
        await expect(prog).to_have_text('العناصر ١ من ٤')
        assert evidence[0]['item_id'] is None
        # نافذة المتطلب: القائمة والتأشير وتحديد عنصر لشاهد سابق والسحب
        await card.get_by_role('button',name='فتح المتطلب: متطلب بعناصر').click()
        lst=page.get_by_role('list',name='عناصر الشواهد المقبولة')
        await expect(lst.get_by_role('listitem')).to_have_count(4)
        await expect(lst.locator('li[data-done="true"]')).to_have_count(1)
        await page.get_by_label('عنصر الشاهد b.pdf').select_option('i1')
        await expect(lst.locator('li[data-done="true"]')).to_have_count(2)
        assert writes[-1]=={'item_id':'i1'}
        await page.get_by_role('button',name='سحب الشاهد',exact=True).first.click()
        await expect(lst.locator('li[data-done="true"]')).to_have_count(1)
        # المدير: إضافة عنصر مع بقاء النص الأصلي
        await page.get_by_role('button',name='تعديل',exact=True).click()
        await expect(page.get_by_label('عنصر الشاهد 4',exact=True)).to_have_value('تقرير الإنجاز')
        await expect(page.get_by_text('النص الأصلي القديم')).to_be_visible()
        await page.get_by_role('button',name='إضافة عنصر',exact=True).click()
        await page.get_by_label('عنصر الشاهد 5',exact=True).fill('عنصر جديد')
        await page.get_by_role('button',name='حفظ',exact=False).last.click()
        await expect(page.get_by_role('heading',name='تعديل متطلب')).to_have_count(0)
        assert len(saved['evidence_items'])==5
        assert saved['accepted_evidence']=='النص الأصلي القديم' and saved['evidence_items'][4]['title']=='عنصر جديد' and saved['evidence_items'][0]['id']=='i0'
        assert await page.evaluate('document.documentElement.scrollWidth<=document.documentElement.clientWidth')
        print('OK',tag)
    except Exception:
        print((await page.locator('body').aria_snapshot())[:3000]); raise
    finally: await ctx.close()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True)
        await run(b,{'width':1280,'height':1800},'desktop'); await run(b,{'width':393,'height':852},'mobile'); await b.close()
asyncio.run(main())
