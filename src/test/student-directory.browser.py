# Run after lovable auth-session --json --self; copy this script to /tmp/browser/student-directory/ before execution.
import asyncio,json,os,uuid,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
expect.set_options(timeout=20000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await signed_in_context(browser,viewport={'width':1280,'height':1800})
  session=json.load(open('/root/.cache/lovable-auth/session.json'))
  base=os.environ['SUPABASE_URL']+'/rest/v1/'
  headers={'apikey':os.environ['SUPABASE_PUBLISHABLE_KEY'],'Authorization':'Bearer '+session['access_token'],'Content-Type':'application/json','Prefer':'return=representation'}
  contact_ids=[];analysis_ids=[]
  async def api(method,path,data=None,ok=True):
   r=await ctx.request.fetch(base+path,method=method,headers=headers,**({'data':json.dumps(data)} if data is not None else {}))
   value=await r.json() if r.status!=204 else None
   if ok and not r.ok: raise AssertionError(f'API {method} failed {r.status}: {value}')
   return value
  page=await ctx.new_page();page.on('pageerror',lambda e:print('PAGEERROR',e))
  old='طالب أحمد تجربة الربط '+uuid.uuid4().hex[:8];new=old+' الكامل'
  try:
   await page.goto('http://localhost:8080/users/students',wait_until='domcontentloaded')
   await page.get_by_role('button',name='إضافة طالب',exact=True).click()
   await page.get_by_label('اسم الطالب',exact=True).fill(old)
   await page.get_by_label('فصل الطالب').select_option(label='سادس ١')
   async with page.expect_response(lambda r:r.request.method=='POST' and '_serverFn' in r.url) as resp:
    await page.get_by_role('button',name='حفظ الطالب',exact=True).click()
   body=await (await resp.value).text()
   match=re.search(r'"s"\s*:\s*"([a-f0-9-]{36})"',body)
   if not match: raise AssertionError('No created id returned: '+body[:500])
   cid=match.group(1);contact_ids.append(cid)
   await expect(page.get_by_role('dialog')).to_have_count(0)
   await page.get_by_label('بحث عن طالب').fill(old)
   await expect(page.get_by_role('button',name='تعديل '+old,exact=True).filter(visible=True)).to_be_visible()
   print('check 4: add student without phone through UI and receive stable id')
   fixtures=[]
   for grade,cl,period in [('سادس الكل','سادس الكل','p1'),('سادس ١','سادس ١','p2'),('خامس الكل','خامس الكل','p1'),('سادس ٢','سادس ٢','p1')]:
    data={'title':'تحليل تجربة مؤقت '+uuid.uuid4().hex,'subject':'الرياضيات','grade':grade,'section':cl,'exam_type':'اختبار فتري','max_score':60,'students':[{'name':old,'score':56}], 'wizard':{'info':{'year':'1448هـ','term':'الأول','period':period},'set':{'max':60,'mode':'single','count':1},'classes':[{'name':cl,'st':[{'n':old,'a':56,'b':59}]}],'plans':[{'type':'rem','students':[old],'post':{old:58}}]}}
    a=(await api('POST','result_analyses',data))[0];analysis_ids.append(a['id']);fixtures.append(a)
   await page.get_by_role('button',name='تعديل '+old,exact=True).filter(visible=True).click()
   await page.get_by_label('اسم الطالب',exact=True).fill(new)
   await page.get_by_role('button',name='حفظ الطالب',exact=True).click()
   await expect(page.get_by_role('dialog')).to_have_count(0)
   await page.reload(wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='تعديل '+new,exact=True).filter(visible=True)).to_be_visible()
   for i,a in enumerate(fixtures):
    b=(await api('GET','result_analyses?id=eq.'+a['id']))[0]
    wanted=new if i<2 else old
    assert b['students'][0]=={'name':wanted,'score':56}
    assert b['wizard']['classes'][0]['st'][0]=={'n':wanted,'a':56,'b':59}
    assert b['wizard']['plans'][0]['students']==[wanted]
    assert b['wizard']['plans'][0]['post']=={wanted:58}
   cards=await ctx.new_page()
   await cards.goto('http://localhost:8080/teacher-work/student-levels',wait_until='domcontentloaded')
   await cards.get_by_role('textbox',name='بحث عن طالب',exact=True).fill(new)
   await cards.get_by_label('اختيار الطالب').select_option(label=new+' — سادس ١')
   await expect(cards.locator('.student-level-print').get_by_text(new,exact=True)).to_be_visible()
   await cards.close()
   print('check 5: rename persists and updates p1/p2 names, preserves all grades and other grade/class')
   c=(await api('GET','communication_contacts?id=eq.'+cid))[0]
   failed=await api('POST','rpc/save_student_directory',{'_id':cid,'_expected':'2000-01-01T00:00:00Z','_name':new+' تغيير','_phone':'','_grade':c['grade']},ok=False)
   assert failed['code']=='P0001'
   assert (await api('GET','communication_contacts?id=eq.'+cid))[0]['student_name']==new
   print('check 6: stale edit rejected without changing names')
   duplicate=await api('POST','rpc/save_student_directory',{'_id':None,'_expected':None,'_name':new,'_phone':'','_grade':'سادس ٢'})
   contact_ids.append(duplicate['id'])
   failed=await api('POST','rpc/save_student_directory',{'_id':cid,'_expected':c['updated_at'],'_name':new+' تعديل','_phone':'','_grade':c['grade']},ok=False)
   assert failed['code']=='P0001'
   assert (await api('GET','communication_contacts?id=eq.'+cid))[0]['student_name']==new
   assert (await api('GET','result_analyses?id=eq.'+analysis_ids[0]))[0]['students'][0]['name']==new
   print('check 7: ambiguous same-grade identities block the entire edit')
   await api('DELETE','communication_contacts?id=eq.'+duplicate['id']);contact_ids.remove(duplicate['id'])
   corrected=new.replace('أحمد','احمد')
   await page.get_by_role('button',name='تعديل '+new,exact=True).filter(visible=True).click()
   await page.get_by_label('اسم الطالب',exact=True).fill(corrected)
   await page.get_by_role('button',name='حفظ الطالب',exact=True).click()
   await expect(page.get_by_role('dialog')).to_have_count(0)
   assert (await api('GET','result_analyses?id=eq.'+analysis_ids[0]))[0]['students'][0]['name']==corrected
   new=corrected
   await page.get_by_label('بحث عن طالب').fill(new)
   print('check 9: orthographic correction is saved, not treated as a duplicate')
   await page.get_by_role('button',name='حذف '+new,exact=True).filter(visible=True).click()
   await expect(page.get_by_role('dialog')).to_contain_text('درجاته وتحليلاته السابقة تبقى محفوظة')
   await page.get_by_role('button',name='إلغاء',exact=True).click()
   assert (await api('GET','communication_contacts?id=eq.'+cid))[0]['id']==cid
   await page.get_by_role('button',name='حذف '+new,exact=True).filter(visible=True).click()
   await page.get_by_role('button',name='تأكيد الحذف',exact=True).click()
   await expect(page.get_by_role('dialog')).to_have_count(0)
   assert await api('GET','communication_contacts?id=eq.'+cid)==[]
   contact_ids.remove(cid)
   assert (await api('GET','result_analyses?id=eq.'+analysis_ids[0]))[0]['students'][0]['score']==56
   print('check 8: cancel preserves student, confirmed delete removes contact but preserves analyses')
  except:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'sync-failure.png'));raise
  finally:
   for aid in analysis_ids: await api('DELETE','result_analyses?id=eq.'+aid)
   for cid in contact_ids: await api('DELETE','communication_contacts?id=eq.'+cid)
   await browser.close()
asyncio.run(main())
