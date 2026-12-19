import asyncio, json, uuid
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/eval-card-upload'); expect.set_options(timeout=20000)
USER='a77e60f2-b013-4b94-ad5d-66f9cc178959'
async def run(browser, viewport, tag):
    ctx=await signed_in_context(browser, viewport=viewport); page=await ctx.new_page()
    rows=[]; evidence=[]; writes=[]; failed={'value':False}
    for title,status,due in [('الأقرب موعدًا','not_started','2027-01-01'),('الاستكمال','needs_completion',None),('لم يبدأ','not_started',None),('قيد التنفيذ','in_progress',None),('بانتظار الاعتماد','submitted',None),('معتمد','completed',None)]:
        rows.append(dict(id=str(uuid.uuid4()),title=title,status=status,due_date=due,node_id=None,role_id=None,description='',instructions='',accepted_evidence='',review_notes='',kind='internal',source_name='',source_url='',source_date=None,verified_at=None,due_manual=False,priority='medium',archived=False,created_at='2026-12-19T00:00:00Z',updated_at='2026-12-19T00:00:00Z'))
    assignments=[dict(id=str(uuid.uuid4()),req_id=r['id'],user_id=USER,name='مكلف الاختبار',is_primary=True) for r in rows]
    async def guard(route):
        req=route.request; u=req.url
        if '/storage/v1/object/external-eval' in u:
            writes.append('storage')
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
        cards=page.get_by_role('article')
        await expect(cards).to_have_count(6)
        assert (await cards.evaluate_all('(els)=>els.map(e=>e.getAttribute("aria-label"))'))[:3]==['الأقرب موعدًا','الاستكمال','لم يبدأ']
        approved=page.get_by_role('article',name='معتمد',exact=True)
        await expect(approved.get_by_role('button',name='رفع شاهد',exact=True)).to_have_count(0)
        card=page.get_by_role('article',name='الأقرب موعدًا',exact=True)
        async with page.expect_file_chooser() as fc:
            await card.get_by_role('button',name='رفع شاهد',exact=True).click()
        await (await fc.value).set_files([{'name':'شاهد.doc','mimeType':'application/msword','buffer':b'evidence test'}])
        await expect(card.get_by_text('📎 1 شاهد',exact=True)).to_be_visible()
        await expect(card.get_by_role('button',name='إرسال للمراجعة',exact=True)).to_be_enabled()
        await expect(page.get_by_role('button',name='إغلاق',exact=True)).to_have_count(0)
        await card.get_by_role('button',name='إرسال للمراجعة',exact=True).click()
        await expect(card.get_by_role('button',name='إرسال للمراجعة',exact=True)).to_have_count(0)
        await expect(card.get_by_text('بانتظار الاعتماد',exact=True)).to_be_visible()
        side=page.get_by_role('article',name='الاستكمال',exact=True)
        await side.evaluate('''el=>{const dt=new DataTransfer(); dt.items.add(new File(['test'], 'شاهد-مسحوب.doc', {type:'application/msword'}));el.dispatchEvent(new DragEvent('dragover',{bubbles:true,dataTransfer:dt}));el.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt}));}''')
        await expect(side.get_by_text('📎 1 شاهد',exact=True)).to_be_visible()
        await expect(side.get_by_role('button',name='إرسال للمراجعة',exact=True)).to_be_enabled()
        await expect(side.get_by_text('يحتاج إلى استكمال',exact=True)).to_be_visible()
        # ربط الشاهد بمتطلب آخر: ملف واحد وسجلان، والسحب من متطلب لا يمس الآخر
        page.on('dialog',lambda d: asyncio.ensure_future(d.accept()))
        src=page.get_by_role('article',name='لم يبدأ',exact=True); other=page.get_by_role('article',name='قيد التنفيذ',exact=True)
        await src.get_by_role('button',name='ربطه بمتطلبات أخرى').click()
        group=src.get_by_role('group')
        assert sorted(await group.locator('label').all_inner_texts())==sorted(['الأقرب موعدًا','الاستكمال','قيد التنفيذ','بانتظار الاعتماد'])
        await group.get_by_label('قيد التنفيذ',exact=True).check()
        stored=writes.count('storage')
        async with page.expect_file_chooser() as fc:
            await src.get_by_role('button',name='رفع شاهد',exact=True).click()
        await (await fc.value).set_files([{'name':'مشترك.doc','mimeType':'application/msword','buffer':b'shared evidence'}])
        await expect(src.get_by_text('📎 1 شاهد',exact=True)).to_be_visible()
        await expect(other.get_by_text('📎 1 شاهد',exact=True)).to_be_visible()
        assert writes.count('storage')==stored+1
        shared=[e for e in evidence if e['file_name']=='مشترك.doc']
        assert len(shared)==2 and len({e['path'] for e in shared})==1 and len({e['req_id'] for e in shared})==2
        await other.get_by_role('button',name='فتح المتطلب: قيد التنفيذ',exact=True).click()
        await expect(page.get_by_text('مرتبط بـ 1 متطلب آخر',exact=True)).to_be_visible()
        await page.get_by_role('button',name='سحب الشاهد',exact=True).click()
        await expect(page.get_by_text('لا توجد شواهد مرفوعة.',exact=True)).to_be_visible()
        await page.get_by_role('button',name='إغلاق',exact=True).click()
        await expect(other.get_by_text('📎 0 شاهد',exact=True)).to_be_visible()
        await expect(src.get_by_text('📎 1 شاهد',exact=True)).to_be_visible()
        assert writes.count('withdraw')==1 and writes.count('storage')==stored+1
        failed['value']=True
        async with page.expect_file_chooser() as fc:
            await side.get_by_role('button',name='رفع شاهد',exact=True).click()
        await (await fc.value).set_files({'name':'فشل.doc','mimeType':'application/msword','buffer':b'failed upload'})
        await expect(page.get_by_text('تعذّر حفظ الشاهد؛ حاول مجددًا',exact=True)).to_be_visible()
        await expect(side.get_by_text('📎 1 شاهد',exact=True)).to_be_visible()
        await expect(side.get_by_role('button',name='رفع شاهد',exact=True)).to_be_enabled()
        assert writes.count('submitted')==1 and len(evidence)==4
        await page.reload(wait_until='domcontentloaded')
        await expect(page.get_by_role('button',name='متطلباتي',exact=False)).to_be_visible()
        await page.get_by_role('button',name='متطلباتي',exact=False).click()
        await expect(page.get_by_role('article',name='الاستكمال',exact=True).get_by_text('📎 1 شاهد',exact=True)).to_be_visible()
        assert await page.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')<=1
        await page.screenshot(path=str(OUT/(tag+'.png')))
        print(tag,'passed: link, single file, withdraw-one, order, chooser, drag-drop, count, submit, approved, failure, reload; all writes intercepted')
    except Exception:
        print(await page.locator('body').aria_snapshot()); await page.screenshot(path=str(OUT/'failure.png')); raise
    finally: await ctx.close()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True)
        try:
            await run(b,{'width':1280,'height':1800},'desktop')
            await run(b,{'width':393,'height':852},'mobile')
        finally: await b.close()
asyncio.run(main())
