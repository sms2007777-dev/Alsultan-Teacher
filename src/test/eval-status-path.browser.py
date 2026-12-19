import asyncio, json
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
OUT = Path('/tmp/browser/eval-status/shots'); OUT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=20000)
st = {'writes': [], 'title': None, 'side': None}
async def guard(route):
    req = route.request; u = req.url
    if req.method == 'GET':
        if '/rest/v1/eval_requirements' in u:
            resp = await route.fetch(); rows = await resp.json()
            live = [r for r in rows if not r['archived']]
            for r in live:
                if r['status'] == 'in_progress': r['status'] = 'needs_completion'; r['review_notes'] = 'ينقص محضر'
            return await route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))
        return await route.continue_()
    if '/rest/v1/rpc/' in u and any(k in u for k in ('eval_due_alerts', 'eval_is_reviewer', 'eval_can_approve', 'platform_people_directory', 'has_role', 'my_')):
        return await route.continue_()
    if '/rest/v1/' in u:
        st['writes'].append(req.method + ' ' + u); return await route.abort()
    return await route.continue_()
async def run(browser, vp, tag):
    ctx = await signed_in_context(browser, viewport=vp); page = await ctx.new_page()
    page.on('pageerror', lambda e: print('PAGEERROR:', e))
    await page.route('**/rest/v1/**', guard)
    await page.goto('http://localhost:8080/external-eval', wait_until='domcontentloaded')
    await expect(page.get_by_role('button', name='تحديد المواعيد بالجملة', exact=True)).to_be_visible()
    body = page.locator('body')
    await expect(body).not_to_contain_text('رُفعت الشواهد')
    await expect(body).not_to_contain_text('مرفوع للمراجعة')
    await expect(page.get_by_text('بانتظار الاعتماد').first).to_be_visible()
    await expect(page.get_by_text('يحتاج إلى استكمال').first).to_be_visible()
    opts = await page.locator('select option').all_text_contents()
    for l in ['لم يبدأ', 'قيد التنفيذ', 'بانتظار الاعتماد', 'يحتاج إلى استكمال', 'معتمد', 'متأخر']:
        assert l in opts, (l, opts[:40])
    assert 'رُفعت الشواهد' not in opts and 'مكتمل' not in opts
    await page.screenshot(path=str(OUT / f'{tag}_board.png'))
    for key, cur, side in [('submitted', 'بانتظار الاعتماد', False), ('needs_completion', None, True)]:
        await page.locator('select').filter(has_text='كل الحالات').select_option(key)
        await page.locator('[role=button][tabindex="0"]').filter(visible=True).first.click()
        path = page.get_by_test_id('eval-status-path')
        await expect(path.locator('li')).to_have_text(['لم يبدأ', 'قيد التنفيذ', 'بانتظار الاعتماد', 'معتمد'])
        if side:
            await expect(path).to_contain_text('يحتاج إلى استكمال')
            await expect(page.get_by_role('button', name='إرسال للمراجعة', exact=True)).to_be_visible()
        else:
            await expect(path.locator('li[aria-current=step]')).to_have_text(cur)
            await expect(page.get_by_role('button', name='إرسال للمراجعة', exact=True)).to_have_count(0)
        w = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        assert w <= 1, w
        await page.screenshot(path=str(OUT / f'{tag}_{"side" if side else "sub"}.png'))
        await page.keyboard.press('Escape')
        await page.reload(wait_until='domcontentloaded')
        await expect(page.get_by_role('button', name='تحديد المواعيد بالجملة', exact=True)).to_be_visible()
    print(tag, 'ok; blocked writes:', st['writes'])
    await ctx.close()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        try:
            await run(b, {'width': 1280, 'height': 1800}, 'desk')
            await run(b, {'width': 393, 'height': 852}, 'mob')
        finally:
            await b.close()
asyncio.run(main())
