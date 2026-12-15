import sys,subprocess,time
from playwright.sync_api import sync_playwright
cam=sys.argv[1]; tag=sys.argv[2]
srv=subprocess.Popen([sys.executable,'-m','http.server','8766','-d','../www'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
try:
 with sync_playwright() as p:
  b=p.chromium.launch(args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',f'--use-file-for-fake-video-capture={cam}','--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
  ctx=b.new_context(viewport={'width':390,'height':780},device_scale_factor=1,has_touch=True,permissions=['camera'])
  pg=ctx.new_page()
  errs=[]
  pg.on('console',lambda m: (m.type in('error','warning')) and errs.append(m.text[:200]))
  pg.on('pageerror',lambda e: errs.append('PAGEERR '+str(e)[:300]))
  pg.goto('http://localhost:8766/index.html'); time.sleep(1.5)
  pg.screenshot(path=f'/tmp/t_{tag}_home.png')
  pg.click('#goAR')
  t0=time.time(); ok=False
  while time.time()-t0<150:
   time.sleep(3)
   txt=pg.inner_text('#arChip')
   if not pg.is_hidden('#arTools') and 'завантаження' not in txt: ok=True;break
  print('found' if ok else 'NOT found', round(time.time()-t0), pg.inner_text('#arChip'))
  time.sleep(3)
  pg.screenshot(path=f'/tmp/t_{tag}_ar.png')
  if ok:
   # tap around the centre of the page in a few places to find a part
   for (x,y) in [(195,300),(195,330),(210,280),(180,350),(195,260),(230,320)]:
    pg.mouse.click(x,y); time.sleep(.6)
    if not pg.is_hidden('#card'): print('card:',pg.inner_text('#card b')); break
   time.sleep(1.5); pg.screenshot(path=f'/tmp/t_{tag}_tap.png')
   if pg.is_visible("#arSwitch"):
    pg.click("#arSwitch"); time.sleep(8); print("switched:",pg.inner_text("#arChip")); pg.screenshot(path=f"/tmp/t_{tag}_sw.png")
   pg.click("#arOpen3d"); time.sleep(12)
   pg.mouse.click(195,420); time.sleep(1.5)
   pg.screenshot(path=f'/tmp/t_{tag}_3d.png')
  print('\n'.join(dict.fromkeys(errs)) or 'no errors')
  b.close()
finally: srv.kill()
