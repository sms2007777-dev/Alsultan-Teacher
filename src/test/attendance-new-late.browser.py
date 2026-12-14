# Integration test: create temporary teacher/staff fixtures first, pass their ids, remove afterwards.
import asyncio,json,os,sys
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
expect.set_options(timeout=15000)
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);c=await signed_in_context(b,viewport={'width':1280,'height':1800});page=await c.new_page();errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  session=json.load(open('/root/.cache/lovable-auth/session.json'))
  headers={'apikey':os.environ['SUPABASE_PUBLISHABLE_KEY'],'Authorization':'Bearer '+session['access_token']}
  async def source(table,pid):
   r=await c.request.get(os.environ['SUPABASE_URL']+'/rest/v1/'+table+'?teacher_id=eq.'+pid+'&late_date=eq.2026-12-13',headers=headers)
   assert r.ok;return await r.json()
  async def change(name,time,note):
   await page.get_by_role('button',name='ملاحظات '+name,exact=True).click();d=page.get_by_role('dialog',name='ملاحظات سجل الدوام',exact=True)
   await d.get_by_label('اختيار ملاحظة الدوام',exact=True).select_option(label=note)
   await d.get_by_label('وقت الحضور مع الملاحظة',exact=True).fill(time)
   await d.get_by_role('button',name='حفظ الملاحظة',exact=True).click();await expect(d).to_have_count(0)
   row=page.get_by_role('row').filter(has_text=name);await expect(row.get_by_text(time,exact=True)).to_be_visible()
   return row
  try:
   await page.goto('http://localhost:8080/discipline/attendance',wait_until='domcontentloaded');await expect(page.get_by_role('button',name='حضوري والسجل اليومي',exact=True)).to_be_visible();await page.get_by_role('button',name='حضوري والسجل اليومي',exact=True).click()
   await page.get_by_label('تاريخ كشف حضوري',exact=True).fill('2026-12-13')
   for name,pid,table in [('معلم تحقق مؤقت حضوري ٧٠٧',sys.argv[1],'teacher_lateness'),('موظف تحقق مؤقت حضوري ٧٠٧',sys.argv[2],'staff_lateness')]:
    await expect(page.get_by_role('row').filter(has_text=name)).to_have_count(1)
    assert await source(table,pid)==[]
    await change(name,'06:59','مشكلة تقنية في حضوري');assert await source(table,pid)==[]
    row=await change(name,'07:07','مشكلة تقنية في حضوري');await expect(row.get_by_label('حالة '+name,exact=True)).to_have_value('keep');await expect(row.get_by_role('option',name='متأخر',exact=True)).to_have_count(1)
    saved=await source(table,pid);assert len(saved)==1 and saved[0]['kind']=='morning' and saved[0]['minutes']==7 and saved[0]['event_time']=='07:07' and saved[0]['excused']==False
    print('check ok: actual new',table,'saves 07:07, morning, 7 minutes, still unexcused')
    await page.set_viewport_size({'width':393,'height':706});await change(name,'07:09','نسيان التحضير في الوقت المحدد');saved=await source(table,pid);assert len(saved)==1 and saved[0]['minutes']==9 and saved[0]['event_time']=='07:09'
    print('check ok: existing late time updates on mobile with forgotten-stamp note')
    await page.set_viewport_size({'width':1280,'height':1800})
   await page.reload(wait_until='domcontentloaded');await expect(page.get_by_role('button',name='حضوري والسجل اليومي',exact=True)).to_be_visible();await page.get_by_role('button',name='حضوري والسجل اليومي',exact=True).click();await page.get_by_label('تاريخ كشف حضوري',exact=True).fill('2026-12-13')
   for name in ['معلم تحقق مؤقت حضوري ٧٠٧','موظف تحقق مؤقت حضوري ٧٠٧']:await expect(page.get_by_role('row').filter(has_text=name).get_by_text('07:09',exact=True)).to_be_visible()
   print('check ok: both real saved times persist after reload');assert not errors,errors
  except:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally:await b.close()
asyncio.run(main())
