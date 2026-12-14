import asyncio,json,copy
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path(__file__).parent
expect.set_options(timeout=15000)
def encode(v,ids):
 if v is None:return {'t':2,'s':0}
 if isinstance(v,bool):return {'t':2,'s':2 if v else 3}
 if isinstance(v,str):return {'t':1,'s':v}
 if isinstance(v,(int,float)):return {'t':0,'s':v}
 i=ids[0];ids[0]+=1
 if isinstance(v,list):return {'t':9,'i':i,'a':[encode(x,ids) for x in v]}
 return {'t':10,'i':i,'p':{'k':list(v),'v':[encode(x,ids) for x in v.values()]},'o':0}
def response(v):
 x=encode({'result':v,'context':{}},[0]);x['p']['k'].insert(1,'error');x['p']['v'].insert(1,{'t':2,'s':1});return x

def decode(x,refs=None):
 refs={} if refs is None else refs
 if x['t'] in (0,1):return x['s']
 if x['t']==2:return {0:None,1:None,2:True,3:False}.get(x['s'])
 if x['t']==4:return refs[x['i']]
 if x['t']==9:
  a=[];refs[x['i']]=a;a.extend(decode(n,refs) for n in x['a']);return a
 if x['t'] in (10,11):
  a={};refs[x['i']]=a;a.update({k:decode(v,refs) for k,v in zip(x['p']['k'],x['p']['v'])});return a
 raise AssertionError('Unexpected wire node')

async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);c=await signed_in_context(b,viewport={'width':1280,'height':1800});page=await c.new_page();errors=[];requests=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  name='منسوب اختبار الوقت';pid='00000000-0000-4000-8000-000000000001'
  state={'teacher_absences':[],'staff_absences':[],'teacher_lateness':[{'teacher_id':pid,'minutes':35,'event_time':'07:35','excused':False}], 'staff_lateness':[], 'entries':[{'person_id':pid,'is_staff':False,'status':'present','arrival_time':'07:35','minutes':35}], 'shift':{'active_season':'winter','summer_start':'06:45','winter_start':'07:00','summer_from':None,'winter_from':None}}
  day={'date':'2026-12-14','people':[{'id':pid,'staff':False,'full_name':name,'role':'معلم','national_id':''}],'excludedPeople':[], 'exclusions':[],'state':state,'notes':[{'person_id':pid,'is_staff':False,'note':'مشكلة تقنية في حضوري'}]}
  fail_time=False
  async def reply(route,v):await route.fulfill(json=response(v),headers={'x-tss-serialized':'true'})
  async def intercept(route):
   raw=route.request.post_data or ''
   if '"date"' in raw and '"personId"' not in raw and '"scope"' not in raw:await reply(route,day);return
   if '"personId"' not in raw:await route.continue_();return
   wire=json.loads(raw);data=decode(wire.get('t',wire))['data'];assert data['personId']==pid;assert data['expected']==state;requests.append(copy.deepcopy(data))
   if data['status']=='present' and not fail_time:
    mins=max(0,int(data['arrival'][:2])*60+int(data['arrival'][3:])-420);state['entries'][0].update(arrival_time=data['arrival'],minutes=mins)
    state['teacher_lateness']=[{'teacher_id':pid,'minutes':mins,'event_time':data['arrival'],'excused':data['excused']}] if mins else []
   day['notes'][0]['note']=data['note'];await reply(route,state)
  await page.route('**/_serverFn/**',intercept)
  try:
   await page.goto('http://localhost:8080/discipline/attendance',wait_until='domcontentloaded');await expect(page.get_by_role('button',name='حضوري والسجل اليومي',exact=True)).to_be_visible();await page.get_by_role('button',name='حضوري والسجل اليومي',exact=True).click()
   row=page.get_by_role('row').filter(has_text=name);await expect(row).to_have_count(1);await expect(row.get_by_text('07:35',exact=True)).to_be_visible()
   async def change(note,time,manual='auto'):
    await page.get_by_role('button',name='ملاحظات '+name,exact=True).click();d=page.get_by_role('dialog',name='ملاحظات سجل الدوام',exact=True)
    await d.get_by_label('حالة الدوام مع الملاحظة',exact=True).select_option(manual)
    if note=='يدوي':
     await d.get_by_label('اختيار ملاحظة الدوام',exact=True).select_option('manual');await d.get_by_label('نص ملاحظة الدوام',exact=True).fill('ملاحظة اختبار يدوية')
    else:await d.get_by_label('اختيار ملاحظة الدوام',exact=True).select_option(label=note)
    await d.get_by_label('وقت الحضور مع الملاحظة',exact=True).fill(time);await d.get_by_role('button',name='حفظ الملاحظة',exact=True).click();return d
   d=await change('مشكلة تقنية في حضوري','07:10');await expect(d).to_have_count(0);await expect(row.get_by_text('07:10',exact=True)).to_be_visible();assert requests[-1]['status']=='present';assert state['teacher_lateness'][0]['minutes']==10;assert not requests[-1]['excused'];print('check 1 ok: auto technical note saves arrival; excuse unchanged')
   d=await change('نسيان التحضير في الوقت المحدد','07:15');await expect(d).to_have_count(0);await expect(row.get_by_text('07:15',exact=True)).to_be_visible();assert requests[-1]['status']=='present';print('check 2 ok: forgotten stamp note saves arrival')
   await page.set_viewport_size({'width':393,'height':706});d=await change('يدوي','07:05','keep');await expect(d).to_have_count(0);await expect(row.get_by_text('07:05',exact=True)).to_be_visible();assert requests[-1]['status']=='present';assert state['teacher_lateness'][0]['minutes']==5
   await page.reload(wait_until='domcontentloaded');await expect(page.get_by_role('button',name='حضوري والسجل اليومي',exact=True)).to_be_visible();await page.get_by_role('button',name='حضوري والسجل اليومي',exact=True).click();await expect(row.get_by_text('07:05',exact=True)).to_be_visible();print('check 3 ok: manual note + keep on mobile; refreshed state retains time')
   d=await change('يدوي','07:05');await expect(d).to_have_count(0);assert requests[-1]['status']=='keep';print('check 4 ok: unchanged arrival remains note-only')
   fail_time=True;d=await change('يدوي','07:01');await expect(d.get_by_role('alert')).to_have_text('لم يثبت وقت الحضور المطلوب؛ راجع السجل وأعد المحاولة');await d.screenshot(path=str(OUT/'verification.png'));print('check 5 ok: failure cannot report success');assert not errors,errors
  except:
   print('ERRORS',errors);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally:await b.close()
asyncio.run(main())
