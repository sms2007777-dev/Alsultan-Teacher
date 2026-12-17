import asyncio, re, json
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/game-competitions'); OUT.mkdir(parents=True,exist_ok=True)
expect.set_options(timeout=15000)
IDS=[]
ID_LOG=Path('/mnt/documents/.lovable/game-test-ids.json')
ID_LOG.parent.mkdir(parents=True,exist_ok=True)
def record_id(id):
    IDS.append(id)
    previous=json.loads(ID_LOG.read_text()) if ID_LOG.exists() else []
    ID_LOG.write_text(json.dumps(previous+[id]))
def ar(v): return str(v).translate(str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩'))
def num(v): return int(v.translate(str.maketrans('٠١٢٣٤٥٦٧٨٩','0123456789')))
async def play_wrong(page, challenge):
    await page.get_by_role('button',name=re.compile('^تحدي الأسئلة' if challenge=='questions' else '^تحدي الشفرات')).click()
    kinds=['compass']*3+['sun']*3+['path']*2+['rotate']*2 if challenge=='questions' else ['numberCipher','caesar','coordinate','arrows']
    for index,kind in enumerate(kinds):
        await expect(page.get_by_text(f'السؤال {ar(index+1)} من {ar(len(kinds))}',exact=True)).to_be_visible()
        q=page.get_by_test_id('question-'+kind); await expect(q).to_be_visible()
        if kind in ('compass','sun'):
            if kind=='compass': angle=num(re.search(r'زاوية ([٠-٩]+)',await q.get_by_role('img').get_attribute('aria-label')).group(1))
            else:
                title=await q.get_by_role('heading').inner_text()
                sun=90 if '٦ صباحًا' in title else 135 if '٩ صباحًا' in title else 180 if '١٢ ظهرًا' in title else 225 if '٣ عصرًا' in title else 270
                angle=sun if 'تواجه الشمس' in title else (sun+180)%360
            for b in await q.get_by_role('button').all():
                if num(re.search(r'([٠-٩]+)°',await b.inner_text()).group(1)) != angle: await b.click(); break
        elif kind in ('path','arrows'):
            start=await q.locator('svg g[pointer-events="none"] circle').evaluate('(e)=>({x:(+e.getAttribute("cx")-30)/60,y:(+e.getAttribute("cy")-30)/60})')
            await page.get_by_test_id(f'grid-cell-{start["x"]}-{start["y"]}').click()
        elif kind=='rotate':
            target=num(re.search(r'\(([٠-٩]+)°',await q.get_by_role('heading').inner_text()).group(1))
            await page.get_by_label('زاوية السهم',exact=True).fill(str((target+180)%360)); await page.get_by_role('button',name='تأكيد',exact=True).click()
        else:
            await page.get_by_label('إجابة الشفرة',exact=True).fill('إجابة خاطئة'); await page.get_by_role('button',name='تحقق',exact=True).click()
            await expect(page.get_by_text(re.compile('حاول مرة أخيرة'))).to_be_visible()
            if index==0:
                async with page.expect_request(lambda r:r.method=='POST' and '_serverFn' in r.url) as answer_req: await page.get_by_role('button',name='تحقق',exact=True).click()
                answer_request=await answer_req.value
            else: await page.get_by_role('button',name='تحقق',exact=True).click()
        next_name='اعرض النتيجة' if index+1==len(kinds) else 'السؤال التالي'
        await expect(page.get_by_role('button',name=next_name,exact=True)).to_be_enabled()
        if index==0 and challenge=='ciphers':
            headers={k:val for k,val in answer_request.headers.items() if k in ('content-type','x-tsr-serverfn','x-tsr-serverfn-context','origin','referer')}
            replay=await page.request.post(answer_request.url,data=answer_request.post_data,headers=headers)
            replay_body=await replay.text()
            assert replay.status==200 and 'score' in replay_body and 'Unauthorized' not in replay_body,(replay.status,replay_body[:300])
        await page.get_by_role('button',name=next_name,exact=True).click()
    await expect(page.get_by_text('انتهى التحدي',exact=True)).to_be_visible()
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await browser.new_context(viewport={'width':393,'height':706}); page=await ctx.new_page()
  try:
    await page.goto('http://localhost:8080/play/directions',wait_until='domcontentloaded'); await expect(page.get_by_label('اسم المشارك',exact=True)).to_be_enabled()
    await page.get_by_role('button',name=re.compile('^تحدي الأسئلة')).click(); await expect(page.get_by_role('alert')).to_have_text('اكتب اسمك قبل المشاركة')
    await page.get_by_label('اسم المشارك',exact=True).fill('مشارك المؤقت')
    await page.evaluate('() => { window.soundStarts=0; const original=OscillatorNode.prototype.start; OscillatorNode.prototype.start=function(...args){window.soundStarts++;return original.apply(this,args)}; }')
    await page.clock.install(); await page.get_by_role('button',name=re.compile('^تحدي الأسئلة')).click()
    await expect(page.get_by_role('progressbar',name='الوقت المتبقي')).to_be_visible(); await expect(page.get_by_text('السؤال ١ من ١٠',exact=True)).to_be_visible()
    await page.clock.fast_forward(16000); await expect(page.get_by_text('السؤال ٢ من ١٠',exact=True)).to_be_visible()
    assert await page.evaluate('window.soundStarts')==3
    await page.screenshot(path=str(OUT/'timer-mobile.png'))
    await page.goto('http://localhost:8080/play/directions?timer=off',wait_until='domcontentloaded'); await page.get_by_label('اسم المشارك',exact=True).fill('بدون مؤقت')
    await page.get_by_role('button',name=re.compile('^تحدي الأسئلة')).click(); await expect(page.get_by_text('السؤال ١ من ١٠',exact=True)).to_be_visible()
    await expect(page.get_by_role('progressbar',name='الوقت المتبقي')).to_have_count(0); await page.clock.fast_forward(60000); await expect(page.get_by_text('السؤال ١ من ١٠',exact=True)).to_be_visible()
    print('local: required name, visible timer, automatic next, three audio tones, unlimited no-timer play on mobile')
  except Exception:
    print(await page.locator('body').aria_snapshot()); await page.screenshot(path=str(OUT/'local-failure.png')); raise
  finally: await ctx.close()
  owner=await signed_in_context(browser,viewport={'width':1280,'height':1800}); page=await owner.new_page(); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
  try:
    await page.goto('http://localhost:8080/games',wait_until='domcontentloaded'); await expect(page.get_by_role('heading',name='الألعاب',exact=True)).to_be_visible()
    await page.get_by_label('اسم المسابقة',exact=True).fill('مسابقة اختبار المؤقت')
    async with page.expect_request(lambda r:r.method=='POST' and '_serverFn' in r.url) as req: await page.get_by_role('button',name='إنشاء مسابقة جديدة',exact=True).click()
    request=await req.value; field=page.get_by_label('رابط تحدي الاتجاهات',exact=True); await expect(field).to_be_visible()
    timed_url=await field.input_value(); timed_id=parse_qs(urlparse(timed_url).query)['competition'][0]; record_id(timed_id)
    await page.get_by_role('button',name='إنشاء الباركود',exact=True).click(); await expect(page.get_by_role('img',name='باركود تحدي الاتجاهات',exact=True)).to_be_visible()
    async with page.expect_download() as d: await page.get_by_role('link',name='تنزيل الباركود',exact=True).click()
    download=await d.value; await download.save_as(str(OUT/'qr.png')); assert (OUT/'qr.png').stat().st_size>1000
    await page.get_by_label('اسم المسابقة',exact=True).fill('مسابقة اختبار بلا مؤقت'); await page.get_by_role('checkbox',name='بمؤقت لكل سؤال وصوت عند انتهاء الوقت',exact=True).uncheck(); await expect(field).to_have_count(0)
    await page.get_by_role('button',name='إنشاء مسابقة جديدة',exact=True).click(); await expect(field).to_be_visible(); url=await field.input_value(); id=parse_qs(urlparse(url).query)['competition'][0]; record_id(id); assert id!=timed_id
    await page.screenshot(path=str(OUT/'owner-competition.png')); await page.reload(wait_until='domcontentloaded'); await expect(page.get_by_role('button',name='مسابقة اختبار بلا مؤقت — بدون مؤقت',exact=True)).to_be_visible()
    await page.get_by_role('button',name='مسابقة اختبار بلا مؤقت — بدون مؤقت',exact=True).click(); await expect(field).to_have_value(url)
    print('owner: independent competitions, saved timer choice, QR download, reopening after reload')
    for name,size,challenge in [('مشارك ألف',{'width':1280,'height':1800},'ciphers'),('مشارك باء',{'width':393,'height':706},'ciphers'),('مشارك الأسئلة',{'width':393,'height':706},'questions')]:
      ctx=await browser.new_context(viewport=size); player=await ctx.new_page(); player.on('pageerror',lambda e:errors.append(str(e)))
      try:
        await player.goto(f'http://localhost:8080/play/directions?competition={id}',wait_until='domcontentloaded'); await expect(player.get_by_text('مسابقة اختبار بلا مؤقت',exact=True)).to_be_visible()
        await expect(player.get_by_label('اسم المشارك',exact=True)).to_be_enabled(); await player.get_by_label('اسم المشارك',exact=True).fill(name); await play_wrong(player,challenge)
        if challenge=='ciphers': await player.get_by_role('button',name='نتائج الشفرات',exact=True).click()
        await expect(player.get_by_role('cell',name=name,exact=True)).to_be_visible(); await player.screenshot(path=str(OUT/f'player-{challenge}-{name}.png'))
        assert await player.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')<=1
      except Exception: print(await player.locator('body').aria_snapshot()); raise
      finally: await ctx.close()
    viewer=await browser.new_context(viewport={'width':1280,'height':1800}); v=await viewer.new_page()
    await v.goto(f'http://localhost:8080/play/directions?competition={id}',wait_until='domcontentloaded'); await expect(v.get_by_role('heading',name='النتائج والمتصدرون',exact=True)).to_be_visible()
    await v.get_by_role('button',name='نتائج الشفرات',exact=True).click(); await expect(v.get_by_role('cell',name='مشارك ألف',exact=True)).to_be_visible(); await expect(v.get_by_role('cell',name='مشارك باء',exact=True)).to_be_visible()
    rows=await v.get_by_role('region',name='لوحة المتصدرين',exact=True).get_by_role('row').all(); values=[]
    for row in rows[1:]:
      cells=await row.get_by_role('cell').all_text_contents(); assert cells[2]=='٠',cells
      values.append(float(cells[3].replace(' ث','').translate(str.maketrans('٠١٢٣٤٥٦٧٨٩','0123456789'))))
    assert values==sorted(values),values
    await v.goto(f'http://localhost:8080/play/directions?competition={timed_id}&timer=off',wait_until='domcontentloaded'); await expect(v.get_by_text('لا توجد مشاركات مكتملة بعد؛ كن أول المتصدرين!',exact=True)).to_be_visible()
    await v.get_by_label('اسم المشارك',exact=True).fill('مشارك التحقق'); await v.get_by_role('button',name=re.compile('^تحدي الأسئلة')).click(); await expect(v.get_by_role('progressbar',name='الوقت المتبقي')).to_be_visible()
    headers={k:val for k,val in request.headers.items() if k in ('content-type','x-tsr-serverfn','x-tsr-serverfn-context','origin','referer')}; response=await viewer.request.post(request.url,data=request.post_data,headers=headers); denied=await response.text(); assert response.status in (401,403) or 'Unauthorized: No authorization header provided' in denied,(response.status,denied[:300])
    await viewer.close(); assert not errors,errors
    print('public: persistent multi-device results, zero-point ties sorted by time, separate cipher board and competitions, saved timer not overridable, anonymous create denied')
  except Exception:
    print('FAILED',page.url); print(await page.locator('body').aria_snapshot()); await page.screenshot(path=str(OUT/'failure.png')); raise
  finally: await owner.close(); await browser.close()
asyncio.run(main())
