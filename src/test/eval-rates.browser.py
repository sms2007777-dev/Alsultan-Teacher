import asyncio, json, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
OUT = Path('/tmp/browser/eval-rates'); expect.set_options(timeout=20000)
st = {'writes': [], 'reqs': [], 'evs': []}
async def guard(route):
    req = route.request; u = req.url
    if req.method == 'GET':
        if '/rest/v1/eval_requirements' in u or '/rest/v1/eval_evidence' in u:
            resp = await route.fetch(); rows = await resp.json()
            st['reqs' if 'eval_requirements' in u else 'evs'] = rows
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
    cov, app = 31, 0  # 37 covered, 0 approved of 121 (database count taken with this check)
    hero = page.get_by_test_id('hero-rates')
    await expect(hero.get_by_role('img', name=f'التغطية بالشواهد {cov}٪', exact=True)).to_be_visible()
    await expect(hero.get_by_role('img', name=f'نسبة الاعتماد {app}٪', exact=True)).to_be_visible()
    await expect(page.get_by_test_id('rate-legend').first).to_contain_text('متطلبات لها شاهد واحد على الأقل')
    await expect(page.get_by_test_id('rate-legend').first).to_contain_text('متطلبات اعتمدها المدير')
    colors = await hero.locator('circle[class*=ee-ring]').evaluate_all('els => els.map(e => getComputedStyle(e).stroke)')
    assert len(set(colors)) == 2, colors
    bars = await page.get_by_test_id('dual-rate').first.locator('i').evaluate_all('els => els.map(e => getComputedStyle(e).backgroundColor)')
    assert len(set(bars)) == 2, bars
    # domain, standard, indicator
    sec = page.get_by_role('region', name='الإنجاز حسب المجال والمعيار والمؤشر')
    await expect(sec.get_by_test_id('dual-rate').first.get_by_role('progressbar', name='التغطية بالشواهد')).to_be_visible()
    await expect(sec.get_by_test_id('dual-rate').first.get_by_role('progressbar', name='نسبة الاعتماد')).to_be_visible()
    std = sec.locator('details').first
    await expect(std.get_by_test_id('dual-rate').first).to_be_visible()
    await std.locator('summary').click()
    n = await std.get_by_test_id('dual-rate').count(); assert n >= 2, n
    await expect(std.get_by_test_id('dual-rate').nth(1)).to_be_visible()
    people = page.get_by_test_id('person-rates'); pc = await people.count(); assert pc > 0
    await expect(people.first.get_by_test_id('dual-rate')).to_be_visible()
    print(tag, 'people', pc, [await people.nth(i).inner_text() for i in range(min(pc, 3))])
    w = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth'); assert w <= 1, w
    await page.screenshot(path=str(OUT / f'{tag}_top.png'))
    await std.scroll_into_view_if_needed(); await page.screenshot(path=str(OUT / f'{tag}_std.png'))
    await people.first.scroll_into_view_if_needed(); await page.screenshot(path=str(OUT / f'{tag}_people.png'))
    # employee record
    sel = page.locator('select').filter(has=page.locator('option', has_text=re.compile('كل الموظفين|كل المسؤولين|الموظف')))
    print(tag, 'user selects', await sel.count(), (await page.locator('select option').all_text_contents())[:12])
    await sel.select_option(label='إبراهيم علي القحطاني')
    rec = page.get_by_role('region', name='جميع سجلات الموظف')
    await expect(rec.get_by_test_id('dual-rate').first.locator('[data-rate=coverage]')).to_have_text('100٪')
    await expect(rec.get_by_test_id('dual-rate').first.locator('[data-rate=approval]')).to_have_text('0٪')
    await expect(rec.get_by_test_id('rate-legend')).to_be_visible()
    await rec.scroll_into_view_if_needed(); await page.screenshot(path=str(OUT / f'{tag}_record.png'))
    assert not st['writes'], st['writes']
    await ctx.close()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        await run(b, {'width': 1280, 'height': 1800}, 'desktop'); await run(b, {'width': 393, 'height': 706}, 'mobile')
        await b.close()
asyncio.run(main())
