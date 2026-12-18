import asyncio
import json
import re
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
from pypdf import PdfReader

OUT = Path('/tmp/browser/teacher-weakness')
OUT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=15000)


def analysis(id, teacher_ids, subject, period, max_score, students, section='رابع ١'):
    return dict(
        id=id,
        title='تحليل نتائج ' + subject,
        subject=subject,
        grade='رابع',
        section=section,
        exam_type='اختبار نهاية الفصل' if period == 'final' else 'اختبار فتري',
        max_score=max_score,
        target_pct=80,
        thresholds=dict(struggling=50, low=70, mid=90),
        students=[dict(name=name, score=value) for name, value in students],
        teacher_ids=teacher_ids,
        wizard=dict(info=dict(year='1448هـ', term='الأول', period=period, teacher='معلم تجريبي', principal='مدير تجريبي')),
        created_at='2026-12-' + id.zfill(2) + 'T00:00:00Z',
    )


FIX = [
    analysis('1', ['t1'], 'العلوم', 'p1', 60, [('أحمد', 39), ('حد الأربعين', 40), ['طالب صفر', 0]]),
    analysis('2', ['t1'], 'العلوم', 'p2', 60, [('أحمد', 35), ('حد الأربعين', 55), ['طالب صفر', 50]]),
    analysis('3', ['t1'], 'العلوم', 'final', 40, [('أحمد', 19), ('حد الأربعين', 30), ['طالب صفر', 20]]),
    analysis('4', ['t1'], 'الرياضيات', 'p1', 100, [('أحمد', 45), ('حد الخمسين', 50)]),
    analysis('5', ['t2'], 'العلوم', 'p1', 100, [('طالب المعلم الآخر', 49)]),
]
TEACHERS = [dict(id='t1', full_name='معلم تجريبي'), dict(id='t2', full_name='معلم آخر')]


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await signed_in_context(browser, viewport={'width': 1280, 'height': 1800})
        page = await context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda message: message.type == 'error' and print('CONSOLE ERROR:', message.text))
        try:
            await page.goto('http://localhost:8080/teacher-work/results', wait_until='domcontentloaded')
            await expect(page.get_by_role('button', name='تقارير الضعف لدى المعلمين', exact=True)).to_be_visible()
            await page.get_by_role('button', name='تقارير الضعف لدى المعلمين', exact=True).click()
            panel = page.get_by_role('region', name='تقارير الضعف لدى المعلمين', exact=True)
            await expect(panel.get_by_role('status')).to_have_count(0)
            await expect(panel.get_by_role('alert')).to_have_count(0)
            await expect(panel.get_by_role('button', name=re.compile('تقرير الضعف —')).first).to_be_visible()
            await page.screenshot(path=str(OUT / 'live-teachers.png'))
            print('check 1 passed: live admin teacher reports opened read-only')

            async def mock_analyses(route):
                offset = int(parse_qs(urlparse(route.request.url).query).get('offset', ['0'])[0])
                await route.fulfill(status=200, content_type='application/json', body=json.dumps(FIX if offset == 0 else []))

            async def mock_teachers(route):
                await route.fulfill(status=200, content_type='application/json', body=json.dumps(TEACHERS))

            await page.route('**/rest/v1/result_analyses?*', mock_analyses)
            await page.route('**/rest/v1/teachers?*', mock_teachers)
            await page.reload(wait_until='domcontentloaded')
            await page.get_by_role('button', name='تقارير الضعف لدى المعلمين', exact=True).click()
            own_card = panel.get_by_role('button', name='تقرير الضعف — معلم تجريبي', exact=True)
            other_card = panel.get_by_role('button', name='تقرير الضعف — معلم آخر', exact=True)
            await expect(own_card).to_contain_text('٢ طالب')
            await expect(other_card).to_contain_text('١ طالب')
            await own_card.click()
            report = page.get_by_role('region', name='تقرير الضعف للمعلم معلم تجريبي', exact=True)
            await expect(report.get_by_text('يوضح هذا التقرير وجود عدد من الطلاب، عددهم ٢،', exact=False)).to_be_visible()
            await expect(report.get_by_text('تكرر الضعف في أكثر من فترة لدى ١ من الطلاب،', exact=False)).to_be_visible()
            science = report.get_by_role('row').filter(has_text='أحمد').filter(has_text='العلوم')
            await expect(science.get_by_role('cell', name='٣٩ / ٦٠', exact=True)).to_be_visible()
            await expect(science.get_by_role('cell', name='٣٥ / ٦٠', exact=True)).to_be_visible()
            await expect(science.get_by_role('cell', name='١٩ / ٤٠', exact=True)).to_be_visible()
            await expect(science.get_by_text('متكرر', exact=True)).to_be_visible()
            zero = report.get_by_role('row').filter(has_text='طالب صفر')
            await expect(zero.get_by_role('cell', name='٠ / ٦٠', exact=True)).to_be_visible()
            await expect(report.get_by_role('cell', name='حد الأربعين', exact=True)).to_have_count(0)
            await expect(report.get_by_role('cell', name='حد الخمسين', exact=True)).to_have_count(0)
            await report.screenshot(path=str(OUT / 'desktop-report.png'))
            print('check 2 passed: thresholds, zero, periods, repetition and teacher isolation')

            await page.get_by_role('button', name='طباعة تقرير المعلم', exact=True).click()
            dialog = page.get_by_role('dialog')
            await expect(dialog.get_by_role('heading', name='الختم والتوقيع', exact=True)).to_be_visible()
            await dialog.get_by_role('button', name='إلغاء', exact=True).click()
            await expect(dialog).to_have_count(0)
            await page.emulate_media(media='print')
            doc = page.locator('.twr-doc')
            await expect(doc).to_be_visible()
            await expect(report).not_to_be_visible()
            await expect(doc.get_by_text('التوقيع بالاطلاع والاستلام: ....................', exact=True)).to_be_visible()
            await expect(doc.get_by_text('مدير المدرسة', exact=True)).to_be_visible()
            await page.pdf(path=str(OUT / 'teacher-weakness.pdf'), format='A4', print_background=True, display_header_footer=False)
            assert len(PdfReader(str(OUT / 'teacher-weakness.pdf')).pages) == 1, 'blank or extra print page'
            await page.emulate_media(media='screen')
            print('check 3 passed: stamp choice, isolated print and both signatures')

            await page.get_by_role('button', name='كل المعلمين', exact=True).click()
            await other_card.click()
            other_report = page.get_by_role('region', name='تقرير الضعف للمعلم معلم آخر', exact=True)
            await expect(other_report.get_by_role('cell', name='طالب المعلم الآخر', exact=True)).to_be_visible()
            await expect(other_report.get_by_role('cell', name='أحمد', exact=True)).to_have_count(0)
            await page.reload(wait_until='domcontentloaded')
            await page.get_by_role('button', name='تقارير الضعف لدى المعلمين', exact=True).click()
            await expect(page.get_by_role('region', name='تقرير الضعف للمعلم معلم آخر', exact=True)).to_be_visible()
            await page.get_by_role('button', name='كل المعلمين', exact=True).click()
            search = panel.get_by_role('textbox', name='بحث عن معلم في تقارير الضعف', exact=True)
            await search.fill('اسم غير موجود')
            await expect(panel.get_by_text('لا توجد أسماء مطابقة للبحث.', exact=True)).to_be_visible()
            await search.fill('معلم تجريبي')
            await expect(own_card).to_be_visible()
            await expect(other_card).to_have_count(0)
            await own_card.click()
            await page.set_viewport_size({'width': 393, 'height': 852})
            await expect(page.get_by_role('region', name='تقرير الضعف للمعلم معلم تجريبي', exact=True)).to_be_visible()
            await page.screenshot(path=str(OUT / 'mobile-report.png'))
            assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'mobile overflow'
            assert not errors, errors
            print('check 4 passed: reload selection, search, second teacher and mobile without overflow')
        except Exception:
            print('FAILED at', page.url)
            print(await page.locator('body').aria_snapshot())
            await page.screenshot(path=str(OUT / 'failure.png'))
            raise
        await browser.close()


asyncio.run(main())
