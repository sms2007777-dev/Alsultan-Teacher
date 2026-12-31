import asyncio, json
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
NAMES=['طالب جديد','طالب ثان','طالب معتمد']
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


OUT=Path(__file__).parent
expect.set_options(timeout=15000)
A='11111111-1111-4111-8111-111111111111'
T='22222222-2222-4222-8222-222222222222'
B='33333333-3333-4333-8333-333333333333'

async def run(browser, mobile=False):
 context=await signed_in_context(browser,viewport={'width':393 if mobile else 1280,'height':852 if mobile else 1800})
 errors=[]; writes=[]
 def attach(p):
  p.on('pageerror', lambda e: errors.append(str(e)))
  p.on('console', lambda m: m.type == 'error' and print('CONSOLE ERROR:', m.text.split('\n')[0]))
  p.on('response', lambda r: errors.append(f'HTTP {r.status}: {r.url}') if r.status >= 400 and urlsplit(r.url).netloc == 'localhost:8080' else None)
  p.on('requestfailed', lambda r: errors.append(f'REQFAIL: {r.url}') if urlsplit(r.url).netloc == 'localhost:8080' and 'ERR_ABORTED' not in (r.failure or '') else None)
 context.on('page', attach)
 page=await context.new_page()
 pending=plan('new','طالب جديد'); pending['official']['goals'][0]['current']='40'
 pending2=plan('second','طالب ثان'); pending2['official']['goals'][0]['current']='40'
 row=analysis(A,'تحليل اختبار التوقيع','p1',[30,30,30],[pending,pending2,plan('approved','طالب معتمد'),dict(plan('support','طالب دعم'),title='خطة دعم — طالب'),dict(plan('closed','طالب متحسن'),closureDecision='تحققت الأهداف')],'2026-12-01T08:00:00Z')
 row['teacher_ids']=[T]
 other=analysis(B,'تحليل معلم آخر','p1',[30,30,30],[plan('other','طالب معلم آخر')],'2026-12-01T08:00:00Z');other['teacher_ids']=['other-teacher']
 approvals=[{'analysis_id':A,'plan_id':'approved','teacher_name':'معلم اختبار','approved_at':'2026-12-02','snapshot':{}}]
 async def mock(route):
  req=route.request; path=urlsplit(req.url).path; q=parse_qs(urlsplit(req.url).query)
  single='vnd.pgrst.object' in req.headers.get('accept','')
  payload=json.loads(req.post_data or '{}') if req.method=='POST' else {}
  data=[]
  if path.endswith('/rpc/has_role'): data=payload.get('_role')=='teacher'
  elif path.endswith('/rpc/save_remedial_steps'):
   writes.append(payload); assert payload['_approve'] and payload['_plan_id']=='new'
   pending['official']=payload['_official']; snapshot={k:v for k,v in pending.items() if k not in ['sessions','post','parentCards','status','periodFollowups','continuityKey','originAnalysisId','continuedFromPeriod','closureDecision']}
   approvals.append({'analysis_id':A,'plan_id':'new','teacher_name':'معلم اختبار','approved_at':'2026-12-31','snapshot':snapshot})
   data=pending
  elif req.method not in ['GET','HEAD','POST']: raise AssertionError('Unexpected write '+path)
  elif path.endswith('/teachers'): data={'id':T,'full_name':'معلم اختبار'} if single else [{'id':T,'full_name':'معلم اختبار'}]
  elif path.endswith('/profiles'): data={'display_name':'معلم اختبار','job_title':'معلم','is_active':True} if single else [{'display_name':'معلم اختبار','job_title':'معلم','is_active':True}]
  elif path.endswith('/staff'): data=None if single else []
  elif path.endswith('/result_analyses'):
   rows=[row,other]
   if 'teacher_ids' in q: rows=[row]
   if 'id' in q: rows=[r for r in rows if 'eq.'+r['id'] in q['id']]
   if int(q.get('offset',['0'])[0])>0: rows=[]
   data=rows[0] if single and rows else (None if single else rows)
  elif path.endswith('/remedial_plan_approvals'):
   rows=approvals
   for col in ['analysis_id','plan_id']:
    if col in q and q[col][0].startswith('eq.'): rows=[r for r in rows if r[col]==q[col][0][3:]]
   if int(q.get('offset',['0'])[0])>0: rows=[]
   data=rows[0] if single and rows else (None if single else rows)
  elif path.endswith('/rpc/platform_people_directory'): data=[]
  else: data=None if single else []
  await route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
 await page.route('**/rest/v1/**',mock)
 try:
  await page.goto('http://localhost:8080/dashboard',wait_until='domcontentloaded')
  card=page.get_by_role('region',name='خطط علاجية تنتظر توقيعك',exact=True)
  await expect(card).to_be_visible(); await expect(card.get_by_role('heading')).to_contain_text('٢')
  await card.screenshot(path=str(OUT/('mobile-card.png' if mobile else 'desktop-card.png')))
  await card.get_by_role('link',name='فتح الخطط للتوقيع',exact=True).click()
  dialog=page.get_by_role('dialog',name='إعداد واعتماد الخطة العلاجية',exact=True)
  await expect(dialog).to_be_visible(); await expect(dialog.get_by_text('خطة علاجية — طالب جديد — رياضيات · طالب جديد',exact=True)).to_be_visible()
  await expect(dialog.get_by_role('button',name='اعتماد وإظهار للمشرف',exact=True)).to_be_visible()
  await dialog.get_by_role('button',name='إغلاق',exact=True).click()
  await expect(dialog).to_have_count(0)
  await expect(page.get_by_role('heading',name='خطط تنتظر توقيعك',exact=True)).to_be_visible()
  await expect(page.get_by_role('link',name='فتح للتوقيع',exact=True)).to_have_count(2)
  await expect(page.get_by_text('خطة علاجية — طالب معتمد — رياضيات',exact=True)).to_have_count(0)
  await expect(page.get_by_text('خطة علاجية — طالب معلم آخر — رياضيات',exact=True)).to_have_count(0)
  await page.reload(wait_until='domcontentloaded')
  await expect(page.get_by_role('link',name='فتح للتوقيع',exact=True)).to_have_count(2)
  target=page.locator('[data-plan-id="new"]')
  await target.get_by_role('link',name='فتح للتوقيع',exact=True).click(); await expect(dialog).to_be_visible()
  await page.reload(wait_until='domcontentloaded'); await expect(dialog).to_be_visible()
  await dialog.get_by_role('combobox',name='اسم المعلم المعِد للخطة',exact=True).select_option('me')
  canvas=dialog.get_by_label('لوحة التوقيع',exact=True); await expect(canvas).to_be_visible(); await canvas.scroll_into_view_if_needed()
  box=await canvas.bounding_box(); x=box['x']+20;y=box['y']+30
  await page.mouse.move(x,y); await page.mouse.down(); await page.mouse.move(x+160,y+45,steps=15);await page.mouse.up()
  approve=dialog.get_by_role('button',name='اعتماد وإظهار للمشرف',exact=True); await expect(approve).to_be_enabled(); await approve.click()
  await expect(dialog).to_have_count(0); await expect(page.get_by_role('link',name='فتح للتوقيع',exact=True)).to_have_count(1)
  assert len(writes)==1
  await page.goto('http://localhost:8080/dashboard',wait_until='domcontentloaded')
  await expect(card).to_be_visible();await expect(card.get_by_role('heading')).to_contain_text('١')
  approvals.append({'analysis_id':A,'plan_id':'second','teacher_name':'معلم اختبار','approved_at':'2026-12-31','snapshot':{}})
  await page.goto('http://localhost:8080/teacher-work/results?plans=pending&openAnalysis='+A+'&openPlan=new',wait_until='domcontentloaded')
  await expect(page.get_by_text('لا توجد خطط تنتظر توقيعك حاليًا.',exact=True)).to_be_visible()
  await expect(dialog).to_have_count(0)
  await expect(page.get_by_role('link',name='فتح للتوقيع',exact=True)).to_have_count(0)
  await page.goto('http://localhost:8080/dashboard',wait_until='domcontentloaded')
  await expect(page.get_by_text('اعتمدت جميع خططك المسندة إليك (٣) — لا توجد خطط تنتظر توقيعك.',exact=True)).to_be_visible()
  if errors: raise AssertionError(errors)
  print(('mobile' if mobile else 'desktop')+' OK: own 2 pending, direct editor, reload, close, simulated signature -> 1 pending; zero and stale deep link; no real writes')
 except Exception:
  print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
 finally: await context.close()

async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  await run(b); await run(b,True);await b.close()
asyncio.run(main())
