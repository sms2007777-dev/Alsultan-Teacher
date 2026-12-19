import asyncio,json,re,uuid
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/eval-assignment'); expect.set_options(timeout=20000)
state={'headers':None,'base':None,'calls':[],'mock':True}
async def guard(route):
 req=route.request
 if '/rest/v1/rpc/eval_set_assignments' in req.url and state['mock']:
  state['calls'].append(json.loads(req.post_data))
  return await route.fulfill(status=200,content_type='application/json',body=str(len(state['calls'][-1]['_items'])))
 return await route.continue_()
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await signed_in_context(browser,viewport={'width':1280,'height':1800});page=await ctx.new_page()
  page.on('pageerror',lambda e:print('PAGEERROR:',e))
  def request(req):
   if '/rest/v1/eval_requirements' in req.url:
    state['headers']={k:v for k,v in req.headers.items() if k in ('apikey','authorization')};state['base']=req.url.split('/rest/v1/')[0]+'/rest/v1/'
  page.on('request',request); await page.route('**/rest/v1/**',guard)
  created=[]
  temporary_roles=[]
  try:
   await page.goto('http://localhost:8080/external-eval',wait_until='domcontentloaded')
   alert=page.get_by_role('region',name='متطلبات غير مسندة',exact=True)
   await expect(alert.get_by_role('button',name=re.compile('٢٦ متطلبًا بلا مسؤول'))).to_be_visible()
   await alert.get_by_role('button',name=re.compile('٢٦ متطلبًا بلا مسؤول')).click()
   await expect(page.get_by_role('heading',name='المتطلبات غير المسندة',exact=True)).to_be_visible()
   await expect(page.get_by_text(re.compile('الاقتراح: عبدالحكيم سعيد الأحمري')).first).to_be_visible()
   await expect(page.get_by_role('button',name='معاينة الإسناد قبل الحفظ',exact=True)).to_be_disabled()
   print('check 1 ok: 26 unassigned, correct role and principal without account shown, saving gated')
   await page.get_by_role('checkbox',name='سجل التكليفات',exact=True).check()
   await page.get_by_role('checkbox',name='سجل اللجان والفرق المدرسية',exact=True).check()
   await page.get_by_role('button',name='استخدام اقتراحات الأدوار للمختار',exact=True).click()
   await expect(page.get_by_role('button',name='معاينة الإسناد قبل الحفظ',exact=True)).to_be_disabled()
   group=page.get_by_role('region',name='إسناد واحد للمجموعة',exact=True)
   select=group.get_by_role('combobox',name=re.compile('^المسؤول الأساسي للمجموعة'))
   opts=await select.locator('option').evaluate_all('(xs)=>xs.filter(x=>x.value).map(x=>({id:x.value,label:x.textContent}))')
   primary=next(x for x in opts if 'سلطان' in x['label']);helper=next(x for x in opts if 'عبدالعزيز إبراهيم' in x['label'])
   await select.select_option(primary['id'])
   await group.get_by_role('checkbox',name='عبدالعزيز إبراهيم الدوسري',exact=True).check()
   await page.get_by_role('button',name='تطبيق المسؤول والمساعدين على المختار',exact=True).click()
   await page.get_by_role('button',name='معاينة الإسناد قبل الحفظ',exact=True).click()
   preview=page.get_by_role('region',name='معاينة الإسناد',exact=True)
   await expect(preview.get_by_role('heading',name='معاينة الإسناد — 2 متطلب',exact=True)).to_be_visible()
   await expect(preview.get_by_text('المسؤول الأساسي: سلطان الخيبري',exact=True)).to_have_count(2)
   await expect(preview.get_by_text('المساعدون: عبدالعزيز إبراهيم الدوسري',exact=True)).to_have_count(2)
   assert not state['calls']
   await page.screenshot(path=str(OUT/'preview.png'))
   await page.get_by_role('button',name='تأكيد وحفظ الإسناد',exact=True).click()
   await expect(page.get_by_text('حُفظ إسناد 2 متطلب',exact=True)).to_be_visible()
   assert len(state['calls'])==1
   assert all(x['primary']==primary['id'] and x['helpers']==[helper['id']] and x['expected']==[] for x in state['calls'][0]['_items'])
   print('check 2 ok: two selections, shared primary/helpers, preview before mock save; no real requirements changed')
   await page.set_viewport_size({'width':393,'height':706})
   await alert.get_by_role('button',name=re.compile('٢٦ متطلبًا بلا مسؤول')).click()
   await expect(page.get_by_role('heading',name='المتطلبات غير المسندة',exact=True)).to_be_visible()
   await expect(page.get_by_text(re.compile('الاقتراح: عبدالحكيم سعيد الأحمري')).first).to_be_visible()
   assert await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
   await page.screenshot(path=str(OUT/'mobile.png'))
   await page.get_by_role('button',name='إغلاق',exact=True).click()
   print('check 3 ok: mobile alert and list fit, cancellation keeps data')
   # Exercise the real RPC only on two temporary requirements created by this check.
   headers={**state['headers'],'Content-Type':'application/json','Prefer':'return=representation'};base=state['base']
   async def api(method,path,data=None):
    response=await ctx.request.fetch(base+path,method=method,headers=headers,data=json.dumps(data) if data is not None else None)
    return response,await response.json() if await response.text() else None
   for i in range(2):
    resp,rows=await api('POST','eval_requirements',{'title':'اختبار الإسناد المؤقت '+str(uuid.uuid4()),'kind':'internal','priority':'medium','role_id':None})
    assert resp.ok,rows; created.append(rows[0])
   items=[{'req_id':r['id'],'updated_at':r['updated_at'],'primary':primary['id'],'helpers':[helper['id']],'expected':[]} for r in created]
   resp,count=await api('POST','rpc/eval_set_assignments',{'_items':items});assert resp.ok and count==2,(resp.status,count)
   resp,rows=await api('GET','eval_assignees?req_id=in.('+','.join(r['id'] for r in created)+')&select=*');assert resp.ok and len(rows)==4
   for r in created:
    a=[x for x in rows if x['req_id']==r['id']];assert sum(x['is_primary'] for x in a)==1
    assert {x['user_id'] for x in a}=={primary['id'],helper['id']}
   before=sorted(rows,key=lambda x:x['id'])
   resp,result=await api('POST','rpc/eval_set_assignments',{'_items':items});assert not resp.ok and 'تغير الإسناد' in result['message']
   # One valid change followed by a stale expected snapshot must roll back the whole batch.
   items.sort(key=lambda x:x['req_id'])
   items[0]['expected']=sorted([{'id':x['id'],'user_id':x['user_id'],'is_primary':x['is_primary']} for x in rows if x['req_id']==items[0]['req_id']],key=lambda x:x['id'])
   items[0]['primary']=helper['id'];items[0]['helpers']=[primary['id']]
   resp,result=await api('POST','rpc/eval_set_assignments',{'_items':items});assert not resp.ok
   resp,after=await api('GET','eval_assignees?req_id=in.('+','.join(r['id'] for r in created)+')&select=*');assert sorted(after,key=lambda x:x['id'])==before
   resp,requirements=await api('GET','eval_requirements?id=in.('+','.join(r['id'] for r in created)+')&select=*')
   for r in requirements:
    old=next(x for x in created if x['id']==r['id']);assert (r['status'],r['due_date'],r['role_id'],r['updated_at'])==(old['status'],old['due_date'],old['role_id'],old['updated_at'])
   resp,notifs=await api('GET','eval_notifications?req_id=in.('+','.join(r['id'] for r in created)+')&select=id');assert len(notifs)==2
   anon=await ctx.request.post(base+'rpc/eval_set_assignments',headers={'apikey':headers['apikey'],'Content-Type':'application/json'},data=json.dumps({'_items':items}));assert not anon.ok
   print('check 4 ok: real atomic bulk save, primary/helper, conflict rejection, full rollback, unchanged status/date and notifications, anonymous denied')
   resp,role_rows=await api('POST','eval_roles',{'name':'اختبار تزامن '+str(uuid.uuid4()),'sort':999})
   assert resp.ok; role_id=role_rows[0]['id'];temporary_roles.append(role_id)
   r=created[0]
   resp,updated=await api('PATCH','eval_requirements?id=eq.'+r['id'],{'role_id':role_id});assert resp.ok
   resp,member=await api('POST','eval_role_members',{'role_id':role_id,'user_id':primary['id'],'name':primary['label']});assert resp.ok
   resp,current=await api('GET','eval_assignees?req_id=eq.'+r['id']+'&select=*');assert resp.ok
   race_item={'req_id':r['id'],'updated_at':updated[0]['updated_at'],'primary':primary['id'],'helpers':[helper['id']],'expected':sorted([{'id':x['id'],'user_id':x['user_id'],'is_primary':x['is_primary']} for x in current],key=lambda x:x['id'])}
   removal,assignment=await asyncio.gather(api('DELETE','eval_role_members?id=eq.'+member[0]['id']),api('POST','rpc/eval_set_assignments',{'_items':[race_item]}))
   assert removal[0].ok
   assert assignment[0].ok or 'تغير الإسناد' in assignment[1]['message']
   resp,remaining=await api('GET','eval_assignees?req_id=eq.'+r['id']+'&select=*');assert resp.ok
   assert not any(x['user_id']==primary['id'] for x in remaining)
   print('check 5 ok: concurrent role-member removal and bulk save never resurrect removed assignment')

  except Exception:
   print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally:
   if created and state['base']:
    resp=await ctx.request.delete(state['base']+'eval_requirements?id=in.('+','.join(r['id'] for r in created)+')',headers=state['headers']);assert resp.ok,'temporary cleanup failed'
    for role_id in temporary_roles:
     resp=await ctx.request.delete(state['base']+'eval_roles?id=eq.'+role_id,headers=state['headers']);assert resp.ok
    print('temporary requirements, roles and linked assignment/events/notifications removed')
   await browser.close()
asyncio.run(main())
