# Copy to /tmp/browser/hadouri-departure/check.py after signing in.
# Seed only the two test fixture UUIDs below on 2026-12-24, then remove them by UUID after the run.
import asyncio,json,os
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
expect.set_options(timeout=15000)
DATE='2026-12-24'
TEACHER='أحمد صالح الشواطي'
STAFF='أحمد عيسى الدوسري'
IDS={'b5f56649-e417-47bd-84df-88a83644ee16','2e996570-1832-4965-adb8-f3a1cda2b67b'}
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  session=json.load(open('/root/.cache/lovable-auth/session.json'))
  headers={'apikey':os.environ['SUPABASE_PUBLISHABLE_KEY'],'Authorization':'Bearer '+session['access_token'],'Content-Type':'application/json'}
  base=os.environ['SUPABASE_URL']+'/rest/v1/'
  async def rpc(name,data,ok=True,anon=False):
   h={k:v for k,v in headers.items() if not anon or k!='Authorization'}
   r=await ctx.request.post(base+'rpc/'+name,headers=h,data=json.dumps(data));v=await r.json()
   if ok and not r.ok:raise AssertionError(f'{name}: {r.status} {v}')
   return v
  async def state():return await rpc('hadouri_day_state',{'_date':DATE})
  original=await state()
  def stable(st):return {**st,'entries':[{k:v for k,v in e.items() if k not in ['departure_time','departure_date','departure_corrected_at']} for e in st['entries']]}
  page=await ctx.new_page()
  page.on('pageerror',lambda e:print('PAGEERROR:',e));page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR:',m.text))
  try:
   assert {e['id'] for e in original['entries']}==IDS
   assert all(e['departure_time']=='07:05' and e['departure_date']==DATE for e in original['entries'])
   await page.goto('http://localhost:8080/discipline/attendance',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='حضوري والسجل اليومي',exact=True)).to_be_visible()
   await page.get_by_role('button',name='حضوري والسجل اليومي',exact=True).click()
   await page.get_by_label('تاريخ كشف حضوري',exact=True).fill(DATE)
   edit=page.get_by_role('button',name='تعديل انصراف '+TEACHER,exact=True)
   await expect(edit).to_be_enabled();await edit.click()
   dialog=page.get_by_role('dialog')
   await expect(dialog.get_by_role('heading',name='تعديل الانصراف',exact=True)).to_be_visible()
   await expect(dialog.get_by_label('تصحيح الانصراف',exact=True)).to_have_value('next')
   await dialog.get_by_role('button',name='إلغاء',exact=True).click()
   assert await state()==original
   print('check 1 ok: editor opens and cancel preserves original record')
   await edit.click();await dialog.get_by_role('button',name='حفظ تصحيح الانصراف',exact=True).click()
   await expect(page.get_by_text('تم تحويل الانصراف إلى اليوم التالي والتحقق من السجل',exact=True)).to_be_visible()
   teacher_row=page.get_by_role('row').filter(has=page.get_by_role('button',name='تعديل انصراف '+TEACHER,exact=True))
   await expect(teacher_row.get_by_text('07:05 — اليوم التالي 2026-12-25',exact=True)).to_be_visible()
   after_next=await state();assert stable(after_next)==stable(original)
   changed=next(e for e in after_next['entries'] if e['id']=='b5f56649-e417-47bd-84df-88a83644ee16')
   assert changed['departure_time']=='07:05' and changed['departure_date']=='2026-12-25'
   await teacher_row.screenshot(path=str(OUT/'next-day.png'))
   stale=await rpc('correct_hadouri_departure',{'_date':DATE,'_person_id':changed['person_id'],'_is_staff':False,'_mode':'missing','_expected':original},False)
   assert stale['code']=='P0001' and 'تغير سجل اليوم' in stale['message'];assert await state()==after_next
   print('check 2 ok: next day preserves clock and attendance; stale edit rejected')
   await page.set_viewport_size({'width':393,'height':852})
   await page.get_by_role('button',name='تعديل انصراف '+STAFF,exact=True).click()
   await dialog.get_by_label('تصحيح الانصراف',exact=True).select_option('missing')
   await expect(dialog.get_by_role('button',name='حفظ تصحيح الانصراف',exact=True)).to_be_visible()
   await dialog.screenshot(path=str(OUT/'mobile-editor.png'))
   await dialog.get_by_role('button',name='حفظ تصحيح الانصراف',exact=True).click()
   await expect(page.get_by_text('تم حفظ لا يوجد انصراف والتحقق من السجل',exact=True)).to_be_visible()
   staff_row=page.get_by_role('row').filter(has=page.get_by_role('button',name='تعديل انصراف '+STAFF,exact=True))
   await expect(staff_row.get_by_text('لم يتم تسجيل الانصراف',exact=True)).to_be_visible()
   assert stable(await state())==stable(original)
   print('check 3 ok: staff correction clears time and date; mobile controls visible')
   await edit.click();await dialog.get_by_label('تصحيح الانصراف',exact=True).select_option('missing')
   await dialog.get_by_role('button',name='حفظ تصحيح الانصراف',exact=True).click()
   await expect(dialog).to_have_count(0)
   await expect(teacher_row.get_by_text('لم يتم تسجيل الانصراف',exact=True)).to_be_visible()
   final=await state();assert stable(final)==stable(original)
   assert all(e['departure_time'] is None and e['departure_date'] is None and e['departure_corrected_at'] for e in final['entries'])
   await edit.click();await expect(dialog.get_by_label('تصحيح الانصراف',exact=True)).to_have_value('missing')
   await expect(dialog.get_by_role('option',name='تحويل إلى اليوم التالي',exact=True)).to_have_attribute('disabled','')
   await dialog.get_by_role('button',name='إلغاء',exact=True).click()
   reject=await rpc('correct_hadouri_departure',{'_date':DATE,'_person_id':changed['person_id'],'_is_staff':False,'_mode':'next','_expected':final},False)
   assert 'لا يوجد وقت انصراف' in reject['message'];assert await state()==final
   dashboard=await rpc('departure_followup',{'_date':'2026-12-25'})
   assert dashboard['date']==DATE and {x['name'] for x in dashboard['missing']}=={TEACHER,STAFF} and dashboard['invalid']==[]
   print('check 4 ok: last cleared departure remains on dashboard; next without clock rejected')
   await page.set_viewport_size({'width':1280,'height':1800})
   await page.get_by_role('main').get_by_role('button',name='رجوع',exact=True).click()
   await page.get_by_role('button',name='تقرير الانصراف',exact=True).click()
   await page.get_by_label('من تاريخ',exact=True).fill(DATE);await page.get_by_label('إلى تاريخ',exact=True).fill(DATE)
   await page.get_by_label('نوع تقرير الانصراف',exact=True).select_option('missing')
   await expect(page.get_by_label('المنسوب في تقرير الانصراف',exact=True).get_by_role('option',name=TEACHER,exact=True)).to_have_count(1)
   await page.get_by_label('المنسوب في تقرير الانصراف',exact=True).select_option(label=TEACHER)
   await expect(page.get_by_role('cell',name='لم يتم تسجيل الانصراف',exact=True).filter(visible=True)).to_be_visible()
   await page.screenshot(path=str(OUT/'report.png'))
   print('check 5 ok: report shows cleared departure even after last departure is removed')
   forbidden=await rpc('correct_hadouri_departure',{'_date':DATE,'_person_id':changed['person_id'],'_is_staff':False,'_mode':'missing','_expected':final},False,True)
   assert 'غير مصرح' in forbidden.get('message','') or forbidden.get('code')=='42501'
   print('check 6 ok: unsigned caller cannot modify departure')
  except Exception:
   print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally:await browser.close()
asyncio.run(main())
