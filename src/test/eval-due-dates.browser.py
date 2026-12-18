import asyncio, json, re
from datetime import date, timedelta
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

OUT = Path('/tmp/browser/eval-due/screenshots'); OUT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=20000)
URL = 'http://localhost:8080/external-eval'
TODAY = date.today()
VISIT = (TODAY + timedelta(days=10)).isoformat()
PAST = (TODAY - timedelta(days=3)).isoformat()
state = {'visit': None, 'rpc': [], 'patch': [], 'fake': False, 'manual_id': None, 'writes': []}

async def guard(route):
    req = route.request
    u = req.url
    if req.method == 'GET':
        if state['fake'] and '/rest/v1/eval_settings' in u:
            return await route.fulfill(status=200, content_type='application/json', body=json.dumps({'visit_date': state['visit']}))
        if state['fake'] and '/rest/v1/eval_requirements' in u:
            resp = await route.fetch(); rows = await resp.json()
            target = next(r for r in rows if not r['archived'] and r['status'] != 'completed')
            target['due_date'] = PAST; target['due_manual'] = True; state['manual_id'] = target['id']; state['manual_title'] = target['title']
            return await route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))
        return await route.continue_()
    if '/rest/v1/rpc/eval_set_due_dates' in u:
        state['rpc'].append(json.loads(req.post_data)); n = len(state['rpc'][-1]['_ids'])
        return await route.fulfill(status=200, content_type='application/json', body=str(n))
    if req.method == 'PATCH' and '/rest/v1/eval_settings' in u:
        body = json.loads(req.post_data); state['patch'].append(body); state['visit'] = body['visit_date']; state['fake'] = True
        return await route.fulfill(status=200, content_type='application/json', body=json.dumps([{'visit_date': body['visit_date']}]))
    if '/rest/v1/rpc/' in u and any(k in u for k in ('eval_due_alerts', 'eval_is_reviewer', 'eval_can_approve', 'platform_people_directory', 'has_role', 'my_')):
        return await route.continue_()
    if '/rest/v1/' in u:
        state['writes'].append(req.method + ' ' + u)
        return await route.abort()
    return await route.continue_()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await signed_in_context(browser, viewport={'width': 1280, 'height': 1800})
        page = await context.new_page()
        page.on('pageerror', lambda e: print('PAGEERROR:', e))
        await page.route('**/rest/v1/**', guard)
        try:
            await page.goto(URL, wait_until='domcontentloaded')
            bulk_btn = page.get_by_role('button', name='تحديد المواعيد بالجملة', exact=True)
            await expect(bulk_btn).to_be_visible()
            banner = page.get_by_role('region', name='موعد زيارة التقويم')
            await expect(banner.get_by_text('لم يُحدد موعد الزيارة بعد')).to_be_visible()
            await expect(page.get_by_text('121 متطلب بلا موعد استحقاق من 121')).to_be_visible()
            print('check 1 ok: real page shows no visit date, 121 without due date, bulk button')

            await bulk_btn.click()
            summary = page.get_by_test_id('bulk-due-summary')
            await expect(summary).to_contain_text('المختار: 121 متطلب')
            await page.get_by_label(re.compile('^المجال(?!ات)')).select_option(label='المجال ٢: التعليم والتعلم')
            await expect(summary).to_contain_text('المختار: 8 متطلب')
            await page.get_by_label(re.compile('^المعيار')).select_option(label='٢-٢')
            await expect(summary).to_contain_text('المختار: 3 متطلب')
            await page.get_by_label(re.compile('^المجال(?!ات)')).select_option(label='غير مصنف')
            await expect(summary).to_contain_text('المختار: 69 متطلب')
            await page.get_by_role('button', name='إلغاء التحديد', exact=True).click()
            await expect(summary).to_contain_text('المختار: 0 متطلب')
            save = page.get_by_role('button', name='حفظ المواعيد', exact=True)
            await expect(save).to_be_disabled()
            await page.get_by_label(re.compile('^المجال(?!ات)')).select_option(label='المجال ٣: نواتج التعلم')
            await expect(summary).to_contain_text('المختار: 2 متطلب')
            await page.get_by_label(re.compile('^موعد الاستحقاق')).fill(PAST)
            await expect(page.get_by_text('هذا الموعد مضى')).to_be_visible()
            await page.get_by_label(re.compile('^موعد الاستحقاق')).fill(VISIT)
            await page.screenshot(path=str(OUT / '1_bulk.png'))
            await save.click()
            await expect(page.get_by_text('حُدد الموعد لـ 2 متطلب')).to_be_visible()
            assert len(state['rpc']) == 1 and len(state['rpc'][0]['_ids']) == 2 and state['rpc'][0]['_date'] == VISIT and state['rpc'][0]['_manual_ids'] == [], state['rpc']
            print('check 2 ok: scope by domain/standard/unclassified, deselect, save sends 2 ids and no manual ids')

            await banner.get_by_role('button', name='تحديد الموعد', exact=True).click()
            await banner.get_by_label(re.compile('^موعد الزيارة')).fill(VISIT)
            await banner.get_by_role('button', name='حفظ موعد الزيارة', exact=True).click()
            await expect(page.get_by_test_id('visit-countdown')).to_have_text('باقي 10 أيام')
            assert state['patch'][0]['visit_date'] == VISIT
            await banner.screenshot(path=str(OUT / '2_banner.png'))
            print('check 3 ok: visit date saved and countdown shows 10 days')

            await page.reload(wait_until='domcontentloaded')
            await expect(page.get_by_test_id('visit-countdown')).to_have_text('باقي 10 أيام')
            await expect(page.get_by_text('120 متطلب بلا موعد استحقاق من 121')).to_be_visible()
            late = page.locator('div.text-center').filter(has=page.get_by_text('متأخرة', exact=True))
            await expect(late).to_contain_text('1')
            print('check 4 ok: countdown survives reload; a past due date shows 1 late')

            await page.get_by_role('button', name='تحديد المواعيد بالجملة', exact=True).click()
            await expect(summary).to_contain_text('المختار: 120 متطلب')
            await expect(page.get_by_role('heading', name='متطلبات لها موعد يدوي (1)')).to_be_visible()
            await page.get_by_label(re.compile('^موعد الاستحقاق')).fill((TODAY + timedelta(days=20)).isoformat())
            await expect(page.get_by_text('هذا الموعد بعد موعد الزيارة')).to_be_visible()
            await page.get_by_role('button', name='حفظ المواعيد', exact=True).click()
            await expect(page.get_by_text('حُدد الموعد لـ 120 متطلب')).to_be_visible()
            assert state['manual_id'] not in state['rpc'][1]['_ids'] and state['rpc'][1]['_manual_ids'] == []
            print('check 5 ok: manual-dated requirement is left out by default')

            await page.get_by_role('button', name='تحديد المواعيد بالجملة', exact=True).click()
            manual_box = page.locator('div.border-gold\\/60').get_by_role('checkbox')
            await expect(manual_box).not_to_be_checked()
            await manual_box.check()
            await expect(summary).to_contain_text('منها 1 بموعد يدوي سيتغير')
            await page.get_by_label(re.compile('^موعد الاستحقاق')).fill(VISIT)
            await page.screenshot(path=str(OUT / '3_manual.png'))
            await page.get_by_role('button', name='حفظ المواعيد', exact=True).click()
            await expect(page.get_by_text('حُدد الموعد لـ 121 متطلب')).to_be_visible()
            assert state['rpc'][2]['_manual_ids'] == [state['manual_id']] and state['manual_id'] in state['rpc'][2]['_ids']
            print('check 6 ok: manual one is sent only after explicit selection')

            await page.set_viewport_size({'width': 393, 'height': 706})
            await page.get_by_role('button', name='تحديد المواعيد بالجملة', exact=True).click()
            await expect(summary).to_be_visible()
            wide = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
            assert wide <= 1, wide
            await page.screenshot(path=str(OUT / '4_mobile_modal.png'))
            await page.get_by_role('button', name='إلغاء', exact=True).last.click()
            await banner.scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT / '5_mobile_banner.png'))
            assert not state['writes'], state['writes']
            print('check 7 ok: mobile fits without overflow; no real writes were sent')
        except Exception:
            print('FAILED at', page.url); print((await page.locator('body').aria_snapshot())[:6000])
            await page.screenshot(path=str(OUT / 'failure.png')); raise
        finally:
            await browser.close()
asyncio.run(main())
