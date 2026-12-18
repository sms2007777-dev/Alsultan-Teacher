import asyncio
import json
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

OUT = Path('/tmp/browser/missing-grades')
OUT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=15000)

def analysis(id, subject, period, students):
    return dict(id=id, title='تحليل نتائج ' + subject, subject=subject,
                grade='رابع الكل', section='رابع ١', exam_type='اختبار فتري',
                max_score=100, target_pct=80, thresholds=dict(struggling=50, low=70, mid=90),
                students=[dict(name=n, score=s) for n, s in students],
                wizard=dict(info=dict(year='1448هـ', term='الأول', period=period)),
                created_at='2026-12-01T00:00:00Z')

FIX = [analysis('1', 'العلوم', 'p1', [('طالب تجريبي', None), ('طالب صفر', 0)]),
       analysis('2', 'الرياضيات', 'p1', [('طالب تجريبي', None), ('طالب صفر', 80)]),
       analysis('3', 'العلوم', 'p2', [('طالب تجريبي', 50), ('طالب صفر', 0)]),
       analysis('4', 'العلوم', 'final', [('طالب تجريبي', None), ('طالب صفر', 0)])]

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        ctx = await signed_in_context(browser, viewport={'width': 1280, 'height': 1800})
        page = await ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and print('CONSOLE ERROR:', m.text))
        try:
            await page.goto('http://localhost:8080/teacher-work/results', wait_until='domcontentloaded')
            await expect(page.get_by_role('button', name='تقرير الدرجات المفقودة', exact=True)).to_be_visible()
            await page.get_by_role('button', name='تقرير الدرجات المفقودة', exact=True).click()
            panel = page.get_by_role('region', name='تقرير الدرجات المفقودة', exact=True)
            await expect(panel.get_by_role('status')).to_have_count(0)
            await expect(panel.get_by_role('alert')).to_have_count(0)
            print('check 1 passed: real accessible analyses opened, no writes')
            async def mock(route):
                offset = int(parse_qs(urlparse(route.request.url).query).get('offset', ['0'])[0])
                await route.fulfill(status=200, content_type='application/json', body=json.dumps(FIX if offset == 0 else []))
            await page.route('**/rest/v1/result_analyses?*', mock)
            await page.reload(wait_until='domcontentloaded')
            await page.get_by_role('button', name='تقرير الدرجات المفقودة', exact=True).click()
            await expect(panel.get_by_text('الطلاب: ١ · درجات المواد المفقودة: ٣', exact=True)).to_be_visible()
            await expect(panel.get_by_role('cell', name='طالب صفر', exact=True)).to_have_count(0)
            await expect(panel.get_by_role('cell', name='رابع ١', exact=True)).to_have_count(2)
            select = panel.get_by_role('combobox', name='الفترة أو النهائي', exact=True)
            await select.select_option('p1')
            await expect(panel.get_by_text('الطلاب: ١ · درجات المواد المفقودة: ٢', exact=True)).to_be_visible()
            await expect(panel.get_by_role('cell', name='الرياضيات، العلوم', exact=True)).to_be_visible()
            await panel.screenshot(path=str(OUT / 'desktop.png'))
            await select.select_option('p2')
            await expect(panel.get_by_text('لا توجد درجات مفقودة في التحليلات المحفوظة ضمن الاختيار الحالي.', exact=True)).to_be_visible()
            await select.select_option('final')
            await expect(panel.get_by_text('الطلاب: ١ · درجات المواد المفقودة: ١', exact=True)).to_be_visible()
            await page.reload(wait_until='domcontentloaded')
            await page.get_by_role('button', name='تقرير الدرجات المفقودة', exact=True).click()
            await expect(select).to_have_value('final')
            search = panel.get_by_role('textbox', name='بحث عن طالب أو مادة', exact=True)
            await search.fill('طالب صفر')
            await expect(panel.get_by_text('لا توجد درجات مفقودة في التحليلات المحفوظة ضمن الاختيار الحالي.', exact=True)).to_be_visible()
            await search.fill('طالب تجريبي')
            await expect(panel.get_by_text('الطلاب: ١ · درجات المواد المفقودة: ١', exact=True)).to_be_visible()
            await panel.get_by_role('button', name='طباعة تقرير الدرجات المفقودة', exact=True).click()
            dialog = page.get_by_role('dialog')
            await expect(dialog.get_by_role('heading', name='الختم والتوقيع', exact=True)).to_be_visible()
            await dialog.get_by_role('button', name='إلغاء', exact=True).click()
            await expect(dialog).to_have_count(0)
            await page.emulate_media(media='print')
            doc = page.locator('.rmg-doc')
            await expect(doc.get_by_role('cell', name='طالب تجريبي', exact=True)).to_be_visible()
            await expect(panel).not_to_be_visible()
            await page.pdf(path=str(OUT / 'report.pdf'), format='A4', print_background=True, display_header_footer=False)
            await page.emulate_media(media='screen')
            await page.set_viewport_size({'width': 393, 'height': 852})
            await expect(panel.get_by_role('heading', name='تقرير الدرجات المفقودة', exact=True)).to_be_visible()
            await page.screenshot(path=str(OUT / 'mobile.png'))
            assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'mobile overflow'
            assert not errors, errors
            print('check 2 passed: fixture counts, zero, classes, periods, reload, print chooser, isolated PDF and mobile')
        except Exception:
            print('FAILED at', page.url)
            print(await page.locator('body').aria_snapshot())
            await page.screenshot(path=str(OUT / 'failure.png'))
            raise
        await browser.close()

asyncio.run(main())