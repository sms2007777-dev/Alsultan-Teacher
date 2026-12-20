import asyncio, json
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
OUT = Path('/tmp/browser/eval-review'); expect.set_options(timeout=20000)
async def run(browser, vp, tag):
    st = {'writes': [], 'calls': [], 'done': {}, 'fail': True}
    async def guard(route):
        req = route.request; u = req.url
        if req.method == 'GET':
            if '/rest/v1/eval_requirements?' in u and 'select=*' in u:
                resp = await route.fetch(); rows = await resp.json()
                for r in rows:
                    if r['id'] in st['done']: r['status'] = st['done'][r['id']]
                return await route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))
            return await route.continue_()
        if '/rest/v1/rpc/eval_review_many' in u:
            body = req.post_data_json
            if st['fail']:
                st['fail'] = False
                return await route.fulfill(status=400, content_type='application/json', body=json.dumps({'code': '40001', 'message': 'تغيّرت حالة بعض المتطلبات المحددة؛ لم يُحفظ شيء. حدّث الصفحة ثم أعد المحاولة'}))
            st['calls'].append(body)
            for i in body['_ids']: st['done'][i] = body['_status']
            return await route.fulfill(status=200, content_type='application/json', body=str(len(body['_ids'])))
        if '/rest/v1/rpc/' in u and any(k in u for k in ('eval_due_alerts', 'eval_is_reviewer', 'eval_can_approve', 'platform_people_directory', 'has_role', 'my_')):
            return await route.continue_()
        if '/rest/v1/' in u:
            st['writes'].append(req.method + ' ' + u); return await route.abort()
        return await route.continue_()
    ctx = await signed_in_context(browser, viewport=vp); page = await ctx.new_page()
    page.on('pageerror', lambda e: print('PAGEERROR:', e))
    page.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await page.route('**/rest/v1/**', guard)
    await page.goto('http://localhost:8080/external-eval', wait_until='domcontentloaded')
    await expect(page.get_by_role('button', name='تحديد المواعيد بالجملة', exact=True)).to_be_visible()
    await expect(page.get_by_test_id('review-badge')).to_have_text('11')
    await page.get_by_role('button', name='بانتظار المراجعة').click()
    sec = page.get_by_role('region', name='بانتظار المراجعة', exact=True)
    items = sec.get_by_test_id('review-item')
    await expect(items).to_have_count(11)
    approve = sec.get_by_role('button', name='اعتماد المحدد', exact=True); back = sec.get_by_role('button', name='إعادة المحدد للاستكمال', exact=True)
    await expect(approve).to_be_disabled(); await expect(back).to_be_disabled()
    img = sec.locator('img').first
    await expect(img).to_be_visible()
    await page.wait_for_function('el => el.complete && el.naturalWidth > 0', arg=await img.element_handle())
    print(tag, 'thumbnails', await sec.locator('img').count(), 'file chips', await sec.get_by_role('button', name='فتح الشاهد').count())
    await page.screenshot(path=str(OUT / f'{tag}_queue.png'))
    await items.nth(0).get_by_role('checkbox').check(); await items.nth(1).get_by_role('checkbox').check()
    await expect(sec.get_by_test_id('review-count')).to_contain_text('٢ محدد من ١١')
    await back.click()
    await expect(page.get_by_text('اكتب ملاحظة الاستكمال قبل الإعادة')).to_be_visible()
    assert not st['calls']
    await sec.get_by_label('ملاحظة المراجعة').fill('ينقص محضر الاجتماع')
    await back.click()  # simulated conflict: nothing saved, selection kept
    await expect(page.get_by_text('تغيّرت حالة بعض المتطلبات المحددة')).to_be_visible()
    await expect(items).to_have_count(11); await expect(sec.get_by_test_id('review-count')).to_contain_text('٢ محدد')
    await back.click()
    await expect(items).to_have_count(9)
    c = st['calls'][0]; assert len(c['_ids']) == 2 and c['_status'] == 'needs_completion' and c['_note'] == 'ينقص محضر الاجتماع', c
    await expect(sec.get_by_label('ملاحظة المراجعة')).to_have_value('')
    await expect(page.get_by_test_id('review-badge')).to_have_text('9')
    await sec.get_by_label('تحديد الكل').check()
    await expect(sec.get_by_test_id('review-count')).to_contain_text('٩ محدد من ٩')
    w = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'); assert w <= 1, w
    await approve.click()
    await expect(page.get_by_text('لا توجد متطلبات بانتظار المراجعة حاليًا.')).to_be_visible()
    c = st['calls'][1]; assert len(c['_ids']) == 9 and c['_status'] == 'completed' and c['_note'] == '', c
    assert not set(c['_ids']) & set(st['calls'][0]['_ids'])
    assert not st['writes'], st['writes']
    print(tag, 'OK: badge, 11 items, thumbnails, note required, conflict keeps selection, return 2, approve 9, no other writes')
    await ctx.close()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        await run(b, {'width': 1280, 'height': 1800}, 'desktop'); await run(b, {'width': 393, 'height': 706}, 'mobile')
        await b.close()
asyncio.run(main())
