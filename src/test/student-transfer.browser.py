import asyncio,json,os,uuid
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  session=json.load(open('/root/.cache/lovable-auth/session.json'))
  base=os.environ['SUPABASE_URL']+'/rest/v1/'
  headers={'apikey':os.environ['SUPABASE_PUBLISHABLE_KEY'],'Authorization':'Bearer '+session['access_token'],'Content-Type':'application/json','Prefer':'return=representation'}
  contacts=[];analyses=[]
  async def api(method,path,data=None,ok=True):
   r=await ctx.request.fetch(base+path,method=method,headers=headers,**({'data':json.dumps(data)} if data is not None else {}))
   value=await r.json() if r.status!=204 else None
   if ok and not r.ok: raise AssertionError(f'API {method} failed {r.status}: {value}')
   return value
  page=await ctx.new_page();page.on('pageerror',lambda e:print('PAGEERROR',e))
  name='طالب نقل تجريبي '+uuid.uuid4().hex[:8]
  async def card_check(wanted,label):
   card=await ctx.new_page()
   await card.goto('http://localhost:8080/teacher-work/student-levels',wait_until='domcontentloaded')
   await expect(card.get_by_role('button',name='تحديث النتائج',exact=True)).to_be_enabled()
   await card.get_by_role('textbox',name='بحث عن طالب',exact=True).fill(wanted)
   await card.get_by_label('اختيار الطالب',exact=True).select_option(label=wanted+' — '+label)
   await expect(card.get_by_text('الرياضيات',exact=True).filter(visible=True)).to_be_visible()
   try:
    await expect(card.get_by_role('row').filter(has_text='الرياضيات').get_by_role('cell').filter(has_text='٥٦ / ٦٠')).to_be_visible()
   except:
    print(await card.locator('body').aria_snapshot());raise
   await card.screenshot(path=str(OUT/'card.png'))
   await card.close()
  try:
   created=await api('POST','rpc/save_student_directory_with_transfer',{'_id':None,'_expected':None,'_name':name,'_phone':'','_grade':'سادس ١'})
   cid=created['id'];contacts.append(cid)
   for grade,cl in [('سادس الكل','سادس ١'),('سادس ١','سادس ١'),('سادس ٢','سادس ٢')]:
    data={'title':'تحليل نقل تجريبي '+uuid.uuid4().hex,'subject':'الرياضيات' if cl=='سادس ١' else 'العلوم','grade':grade,'section':cl,'exam_type':'اختبار فتري','max_score':60,'students':[{'name':name,'score':56 if cl=='سادس ١' else 9}], 'wizard':{'info':{'year':'1448هـ','term':'الأول','period':'p1'},'set':{'max':60,'mode':'single','count':1},'classes':[{'name':cl,'st':[{'n':name,'a':56 if cl=='سادس ١' else 9,'b':None}]}]}}
    a=(await api('POST','result_analyses',data))[0];analyses.append(a['id'])
   before=await api('GET','result_analyses?id=in.('+','.join(analyses)+')&order=id')
   await page.goto('http://localhost:8080/users/students?grade=سادس&className=سادس%20١',wait_until='domcontentloaded')
   edit=page.get_by_role('button',name='تعديل '+name,exact=True).filter(visible=True)
   await expect(edit).to_be_visible();await edit.click()
   await expect(page.get_by_label('فصل الطالب',exact=True)).to_be_enabled()
   await page.get_by_label('فصل الطالب',exact=True).select_option(label='سادس ٢')
   await page.get_by_role('button',name='حفظ الطالب',exact=True).click()
   await expect(page.get_by_role('dialog')).to_have_count(0)
   await expect(edit).to_have_count(0)
   await page.get_by_label('تصفية الفصل',exact=True).select_option(value='سادس ٢')
   await expect(page.get_by_role('button',name='تعديل '+name,exact=True).filter(visible=True)).to_be_visible()
   await page.screenshot(path=str(OUT/'desktop.png'))
   c=(await api('GET','communication_contacts?id=eq.'+cid))[0]
   assert c['grade']=='سادس ٢';assert len(c['result_links'])==2
   assert await api('GET','result_analyses?id=in.('+','.join(analyses)+')&order=id')==before
   print('check 1 ok: transfer saves, leaves old list, appears in destination immediately; analyses unchanged')
   # Remove the unrelated same-name destination fixture so the card check verifies retained results only.
   await api('DELETE','result_analyses?id=eq.'+analyses[-1]);analyses.pop()
   await card_check(name,'سادس ٢')
   print('check 2 ok: card displays old results under new class')
   stale=await api('POST','rpc/save_student_directory_with_transfer',{'_id':cid,'_expected':'2000-01-01T00:00:00Z','_name':name,'_phone':'','_grade':'سادس ١'},ok=False)
   assert stale['code']=='P0001'
   invalid=await api('POST','rpc/save_student_directory_with_transfer',{'_id':cid,'_expected':c['updated_at'],'_name':name,'_phone':'','_grade':'سادس ٩٩'},ok=False)
   assert invalid['code']=='P0001';assert (await api('GET','communication_contacts?id=eq.'+cid))[0]['grade']=='سادس ٢'
   duplicate=await api('POST','rpc/save_student_directory_with_transfer',{'_id':None,'_expected':None,'_name':name,'_phone':'','_grade':'خامس ١'});contacts.append(duplicate['id'])
   fail=await api('POST','rpc/save_student_directory_with_transfer',{'_id':cid,'_expected':c['updated_at'],'_name':name,'_phone':'','_grade':'خامس ١'},ok=False)
   assert fail['code']=='P0001'
   await api('DELETE','communication_contacts?id=eq.'+duplicate['id']);contacts.remove(duplicate['id'])
   print('check 3 ok: stale, nonexistent and duplicate-identity transfers reject without partial save')
   await page.set_viewport_size({'width':390,'height':844})
   await page.get_by_role('button',name='تعديل '+name,exact=True).filter(visible=True).click()
   await page.get_by_label('فصل الطالب',exact=True).select_option(label='خامس ١')
   corrected=name+' المصحح'
   await page.get_by_label('اسم الطالب',exact=True).fill(corrected)
   await page.get_by_role('button',name='حفظ الطالب',exact=True).click()
   await expect(page.get_by_role('dialog')).to_have_count(0)
   await page.get_by_role('button',name='عرض الكل',exact=True).click()
   await page.get_by_label('بحث عن طالب',exact=True).fill(corrected)
   await expect(page.get_by_role('button',name='تعديل '+corrected,exact=True).filter(visible=True)).to_be_visible()
   await page.screenshot(path=str(OUT/'mobile.png'))
   await page.reload(wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='تعديل '+corrected,exact=True).filter(visible=True)).to_be_visible()
   assert (await api('GET','communication_contacts?id=eq.'+cid))[0]['grade']=='خامس ١'
   await card_check(corrected,'خامس ١')
   print('check 4 ok: second transfer and rename on mobile persist and preserve historical result links')
  except:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally:
   for aid in analyses:await api('DELETE','result_analyses?id=eq.'+aid)
   for cid in contacts:await api('DELETE','communication_contacts?id=eq.'+cid)
   await browser.close()
asyncio.run(main())
