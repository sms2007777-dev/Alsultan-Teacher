import asyncio
import json
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

OUT = Path(__file__).parent
expect.set_options(timeout=15000)
OLD = '11111111-1111-4111-8111-111111111111'
CURRENT = '22222222-2222-4222-8222-222222222222'
NAMES = ['طالب مستمر', 'طالب متحسن', 'طالب جديد']

def official(name):
    return {
        'sources': ['اختبار تشخيصي'], 'diagnosis': 'ملاحظة تشخيصية قديمة محفوظة', 'causes': 'سبب محفوظ', 'baseline': '40',
        'goals': [{'skill': 'مهارة القراءة', 'current': '', 'target': 'إتقان المهارة'}],
        'steps': [{'action': 'إجراء أصلي', 'owner': 'معلم المادة', 'duration': 'أسبوع'}],
        'weekly': [{'week': 'الأسبوع الأول', 'work': 'متابعة قديمة', 'notes': 'ملاحظة قديمة', 'date': '2026-01-02', 'status': 'نُفذ'}],
        'evaluations': [{'indicator': 'مهارة القراءة', 'before': 'مستوى قبلي محفوظ', 'after': 'مستوى بعدي محفوظ'}],
        'decision': '', 'next': '', 'recommendations': '', 'counselor': '', 'evaluationDate': '', 'subjectReviewed': 'رياضيات',
    }

def plan(pid, name):
    return {
        'id': pid, 'type': 'rem', 'title': f'خطة علاجية — {name} — رياضيات', 'students': [name],
        'skills': 'مهارة القراءة', 'strategy': 'التعليم المصغر', 'activities': 'نشاط محفوظ', 'tool': 'اختبار قصير',
        'weeks': 4, 'sessionsPlanned': 4, 'start': '2026-01-01', 'end': '2026-01-28', 'status': 'active', 'notes': '',
        'sessions': [], 'post': {}, 'official': official(name),
    }

def wizard(period, scores, plans):
    return {
        'info': {'region': '', 'office': '', 'school': 'مدرسة اختبار', 'subject': 'رياضيات', 'grade': 'الرابع الابتدائي', 'testType': 'اختبار فتري', 'term': 'الأول', 'year': '1448هـ', 'teacher': 'معلم اختبار', 'principal': 'مدير اختبار', 'period': period},
        'set': {'mode': 'single', 'max': 100, 'pass': 50, 'near': 10, 'count': 1, 't1': 'الأول', 't2': 'الثاني'},
        'classes': [{'name': 'الرابع / ١', 'st': [{'n': n, 'a': s, 'b': None} for n, s in zip(NAMES, scores)]}],
        'notes': '', 'recs': '', 'plans': plans,
    }

def analysis(aid, title, period, scores, plans, created):
    return {
        'id': aid, 'title': title, 'plan_title': '', 'subject': 'رياضيات', 'grade': 'الرابع الابتدائي', 'section': 'الرابع / ١', 'exam_type': 'اختبار فتري',
        'exam_date': created[:10], 'max_score': 100, 'target_pct': 80, 'thresholds': {'struggling': 50, 'low': 65, 'mid': 85},
        'students': [{'name': n, 'score': s} for n, s in zip(NAMES, scores)], 'ai': None, 'baseline_id': None,
        'created_at': created, 'updated_at': created, 'created_by': None, 'teacher_ids': [], 'wizard': wizard(period, scores, plans),
    }

OLD_ROW = analysis(OLD, 'تحليل الفترة الأولى — بيانات اختبار', 'p1', [40, 40, 80], [plan('continued', NAMES[0]), plan('improved', NAMES[1])], '2026-01-01T08:00:00Z')
CURRENT_ROW = analysis(CURRENT, 'تحليل الفترة الثانية — بيانات اختبار', 'p2', [45, 55, 30], [], '2026-02-01T08:00:00Z')

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await signed_in_context(browser, viewport={'width': 1280, 'height': 1800}, is_mobile=True, has_touch=True)
        page = await context.new_page()
        page.on('pageerror', lambda e: print('PAGEERROR:', e))
        page.on('console', lambda m: m.type == 'error' and print('CONSOLE ERROR:', m.text))
        saved_payloads = []

        async def mock_data(route):
            request = route.request
            url = request.url
            if '/rest/v1/result_analyses' in url and request.method in ('PATCH', 'POST'):
                payload = json.loads(request.post_data or '{}')
                CURRENT_ROW.update(payload)
                await route.fulfill(status=200, content_type='application/json', body=json.dumps(CURRENT_ROW))
                return
            if '/rest/v1/result_analyses' in url and request.method == 'GET':
                single = 'vnd.pgrst.object' in request.headers.get('accept', '')
                row = CURRENT_ROW if 'id=eq.' + CURRENT in url else OLD_ROW
                await route.fulfill(status=200, content_type='application/json', body=json.dumps(row if single else [CURRENT_ROW, OLD_ROW]))
                return
            if '/rest/v1/remedial_plan_approvals' in url and request.method == 'GET':
                await route.fulfill(status=200, content_type='application/json', body='null' if 'vnd.pgrst.object' in request.headers.get('accept', '') else '[]')
                return
            await route.continue_()

        async def mock_save(route):
            payload = json.loads(route.request.post_data or '{}')
            saved_payloads.append(payload)
            updated = plan('continued', NAMES[0])
            updated['continuityKey'] = OLD + ':continued'
            updated['originAnalysisId'] = OLD
            updated['continuedFromPeriod'] = 'p1'
            updated['periodFollowups'] = [{'period': 'p1', 'analysisId': OLD, 'score': 40, 'max': 100, 'actions': '', 'notes': '', 'entries': []}, payload['_period_followup']]
            await route.fulfill(status=200, content_type='application/json', body=json.dumps(updated))

        await page.route('**/rest/v1/result_analyses**', mock_data)
        await page.route('**/rest/v1/remedial_plan_approvals**', mock_data)
        await page.route('**/rest/v1/rpc/save_remedial_steps', mock_save)
        try:
            await page.goto('http://localhost:8080/teacher-work/results', wait_until='domcontentloaded')
            await page.get_by_role('button', name='تحليلات الصف الرابع', exact=False).click()
            await page.get_by_role('button', name='الفصل الدراسي الأول', exact=False).click()
            await page.get_by_role('button', name='تحليل الفترة الثانية', exact=False).click()
            await page.get_by_text('تحليل الفترة الثانية — بيانات اختبار', exact=True).click()
            await page.get_by_role('button', name='7 الخطط العلاجية والدعم', exact=True).click()
            await page.get_by_role('button', name='توليد تلقائي من التحليل', exact=True).click()
            continued = page.get_by_test_id('remedial-plan-continued')
            improved = page.get_by_test_id('remedial-plan-improved')
            await expect(continued.get_by_text('مستمرة من الفترة الأولى', exact=True)).to_be_visible()
            await expect(improved.get_by_text('تحققت الأهداف', exact=True)).to_be_visible()
            await expect(page.get_by_test_id('remedial-plan-continued')).to_have_count(1)
            await expect(page.get_by_test_id('remedial-plan-improved')).to_have_count(1)
            await expect(continued).to_be_visible()
            print('check 1 ok: continued, improved-closed and new plans appear once')

            await continued.get_by_role('button', name='خطوات الخطة واعتمادها', exact=True).click()
            dialog = page.get_by_role('dialog', name='إعداد واعتماد الخطة العلاجية', exact=True)
            await expect(dialog.get_by_text('أولًا: التشخيص', exact=True)).to_be_visible()
            await expect(dialog.get_by_text('ثانيًا: المهارات والأهداف', exact=True)).to_be_visible()
            await expect(dialog.get_by_text('ثالثًا: الإجراءات والمتابعة', exact=True)).to_be_visible()
            await expect(dialog.get_by_text('رابعًا: القرار والاعتماد', exact=True)).to_be_visible()
            await expect(dialog.get_by_text('خامسًا:', exact=False)).to_have_count(0)
            await expect(dialog.get_by_label('المستوى الحالي 1', exact=True)).to_have_value('مستوى قبلي محفوظ')
            await expect(dialog.get_by_label('المستوى الحالي 1', exact=True)).to_have_attribute('readonly', '')
            await expect(dialog.get_by_text('متابعة قديمة', exact=True)).to_be_visible()
            await dialog.get_by_label('الإجراءات المنفذة في الفترة الثانية', exact=True).fill('إجراءات الفترة الثانية الاختبارية')
            await dialog.get_by_label('ملاحظات الفترة', exact=True).fill('ملاحظة متابعة اختبارية')
            await dialog.get_by_role('button', name='إضافة متابعة للفترة', exact=True).click()
            await dialog.get_by_label('الإجراء period-0', exact=True).fill('تدريب الفترة الثانية')
            await dialog.get_by_label('المسؤول period-0', exact=True).fill('معلم المادة')
            await dialog.get_by_label('التاريخ period-0', exact=True).fill('2026-02-02')
            await dialog.get_by_label('الحالة period-0', exact=True).select_option(label='نُفذ')
            await dialog.screenshot(path=str(OUT / 'editor.png'))
            await dialog.get_by_role('button', name='حفظ متابعة الفترة', exact=True).click()
            await expect(dialog).to_have_count(0)
            assert len(saved_payloads) == 1
            sent = saved_payloads[0]
            assert sent['_period_followup']['score'] == 45
            assert sent['_period_followup']['entries'][0]['status'] == 'نُفذ'
            assert sent['_official'] == official(NAMES[0])
            print('check 2 ok: four sections, legacy read-only values and isolated mocked period save')

            await continued.get_by_role('button', name='طباعة', exact=True).click()
            chooser = page.get_by_role('dialog', name='الختم والتوقيع', exact=True)
            await chooser.get_by_role('button', name='متابعة بدون ختم أو توقيع', exact=True).click()
            await expect(page.get_by_role('button', name='طباعة الآن', exact=True)).to_be_visible()
            await page.emulate_media(media='print')
            printed = page.locator('.rw-print').filter(visible=True)
            await expect(printed.get_by_role('heading', name='أولًا التشخيص', exact=True)).to_be_visible()
            await expect(printed.get_by_text('المستوى بعد الخطة', exact=True)).to_be_visible()
            await expect(printed.get_by_text('متابعة الفترة الثانية', exact=True)).to_be_visible()
            await expect(printed.get_by_text('الفترة الأولى', exact=True)).to_be_visible()
            await expect(printed.get_by_text('الفترة الثانية', exact=True)).to_be_visible()
            visible_text = await printed.inner_text()
            assert 'المستوى بعد الخطة' in visible_text
            assert 'الفترة الأولى' in visible_text and 'الفترة الثانية' in visible_text
            assert 'التقييم البعدي' not in visible_text
            await printed.screenshot(path=str(OUT / 'print.png'))
            print('check 3 ok: visible print keeps four sections and both period scores')
            assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
        except Exception:
            print('FAILED at', page.url)
            print(await page.locator('body').aria_snapshot())
            await page.screenshot(path=str(OUT / 'failure.png'))
            raise
        await browser.close()

asyncio.run(main())
