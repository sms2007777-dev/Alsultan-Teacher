import asyncio,json,zipfile,io
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/eval-readiness')
AR=str.maketrans('0123456789','٠١٢٣٤٥٦٧٨٩')
Q='''async()=>{const {supabase}=await import('/src/integrations/supabase/client.ts');const [q,e,n]=await Promise.all([supabase.from('eval_requirements').select('id,node_id,status,archived,title'),supabase.from('eval_evidence').select('id,req_id,path,size,superseded,file_name'),supabase.from('eval_nodes').select('id,parent_id,level,title')]);return {reqs:q.data,evs:e.data,nodes:n.data}}'''
async def run(b,vp,tag):
 ctx=await signed_in_context(b,viewport=vp,accept_downloads=True);page=await ctx.new_page();errs=[];page.on('pageerror',lambda e:errs.append(str(e)))
 try:
  await page.goto('http://localhost:8080/external-eval',wait_until='domcontentloaded')
  await page.get_by_role('button',name='التقارير',exact=True).click()
  box=page.get_by_role('region',name='ملف الجاهزية',exact=True)
  r=await page.evaluate(Q)
  real=sum(1 for x in r['reqs'] if x['status']=='completed' and not x['archived'])
  if real==0:
   await expect(box.get_by_test_id('readiness-files')).to_have_text('٠')
   await expect(box.get_by_role('button',name='تجهيز الشواهد المعتمدة في ملف مضغوط')).to_be_disabled()
   await expect(box.get_by_text('لا توجد شواهد معتمدة ضمن هذا النطاق بعد')).to_be_visible()
  nodes={n['id']:n for n in r['nodes']}
  def dom(nid):
   while nid and nid in nodes:
    if nodes[nid]['level']=='domain':return nid
    nid=nodes[nid]['parent_id']
   return None
  def ind(nid):
   while nid and nid in nodes:
    if nodes[nid]['level']=='indicator':return nid
    nid=nodes[nid]['parent_id']
   return None
  cur={};old=set()
  for e in r['evs']:
   if e['superseded']: old.add(e['path'])
   else: cur.setdefault(e['req_id'],[]).append(e)
  cand=[x for x in r['reqs'] if not x['archived'] and dom(x['node_id']) and x['id'] in cur and sum(e['size'] for e in cur[x['id']])<3_000_000]
  byd={}
  for x in cand: byd.setdefault(dom(x['node_id']),[]).append(x)
  assert len(byd)>=2,'need linked covered requirements in two domains'
  chosen=[]
  for d,l in list(byd.items())[:2]: chosen+=l[:2]
  ids={x['id'] for x in chosen}
  async def approve(route):
   if route.request.method!='GET': await route.abort();return
   res=await route.fetch();rows=await res.json()
   if isinstance(rows,list):
    for x in rows:
     if x.get('id') in ids: x['status']='completed'
   await route.fulfill(response=res,body=json.dumps(rows))
  await page.route('**/rest/v1/eval_requirements*',approve)
  await page.reload(wait_until='domcontentloaded')
  await page.get_by_role('button',name='التقارير',exact=True).click()
  box=page.get_by_role('region',name='ملف الجاهزية',exact=True)
  def expected(reqs):
   s=set()
   for x in reqs:
    for e in cur[x['id']]: s.add((ind(x['node_id']),e['path']))
   return s
  exp=expected(chosen)
  await expect(box.get_by_test_id('readiness-files')).to_have_text(str(len(exp)).translate(AR))
  await box.get_by_role('button',name='معاينة تقرير الجاهزية').click()
  dlg=page.get_by_role('dialog',name='معاينة تقرير الجاهزية')
  await expect(dlg.get_by_role('heading',name='ملف الجاهزية للتقويم الخارجي — ١٤٤٨هـ')).to_be_visible()
  await expect(dlg.get_by_role('table',name='ملخص المجالات').get_by_role('row')).to_have_count(len({dom(x['node_id']) for x in r['reqs'] if not x['archived'] and dom(x['node_id'])}|({'u'} if any(not dom(x['node_id']) for x in r['reqs'] if not x['archived']) else set()))+2)
  one=chosen[0];card=dlg.get_by_test_id('readiness-indicator-'+ind(one['node_id']))
  await expect(card).to_contain_text(cur[one['id']][0]['file_name']);await expect(card).to_contain_text('المسؤولون')
  await expect(dlg.get_by_test_id('readiness-indicator-'+ind(one['node_id'])+'x')).to_have_count(0)
  await page.screenshot(path=str(OUT/(tag+'-report.png')))
  await dlg.get_by_role('button',name='إغلاق معاينة الجاهزية').click()
  async def grab(n):
   await box.get_by_role('button',name='تجهيز الشواهد المعتمدة في ملف مضغوط').click()
   btn=box.get_by_role('button',name='تنزيل الملف المضغوط')
   await expect(btn).to_be_visible(timeout=60000)
   async with page.expect_download() as d: await btn.click()
   dl=await d.value;z=zipfile.ZipFile(io.BytesIO(Path(await dl.path()).read_bytes()))
   assert z.testzip() is None
   names=z.namelist();files=[x for x in names if not x.endswith('.csv')]
   assert len(files)==n and len(names)==n+1,(n,names)
   assert all(x.count('/')==3 for x in files),files
   return dl.suggested_filename,z,files
  name,z,files=await grab(len(exp))
  sizes=sorted(e['size'] for (i,p) in exp for e in [next(e for l in cur.values() for e in l if e['path']==p)])
  assert sorted(z.getinfo(f).file_size for f in files)==sizes,'file bytes differ'
  assert 'التقويم كله' in name and name.endswith('.zip'),name
  idx=z.read('فهرس الشواهد المعتمدة.csv').decode('utf-8-sig');assert idx.count('\r\n')==len(exp)
  print(tag,'all:',name,len(files),'files');print('  ',files[0])
  d0=dom(chosen[0]['node_id']);await box.get_by_label('نطاق ملف الجاهزية').select_option(d0)
  e0=expected([x for x in chosen if dom(x['node_id'])==d0])
  await expect(box.get_by_test_id('readiness-files')).to_have_text(str(len(e0)).translate(AR))
  name,z,files=await grab(len(e0));assert nodes[d0]['title'].split(':')[0] in name,name
  assert len({f.split('/')[0] for f in files})==1
  print(tag,'domain:',name,len(files),'files')
  await page.screenshot(path=str(OUT/(tag+'.png')))
  assert not errs,errs
 except Exception:
  print((await page.locator('body').aria_snapshot())[:6000]);await page.screenshot(path=str(OUT/(tag+'-failure.png')));raise
 finally:await ctx.close()
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  await run(b,{'width':1280,'height':1800},'desktop');await run(b,{'width':393,'height':852},'mobile');await b.close()
asyncio.run(main())
