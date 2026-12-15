import base64,sys,subprocess,time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen([sys.executable,'-m','http.server','8765','-d','.'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_page();pg.on('console',lambda m:print('console:',m.text))
    pg.goto('http://localhost:8765/tools/compile.html');pg.wait_for_function('window.ready',timeout=60000)
    srcs=[f'/markers/page{i}.png' for i in range(1,7)]
    r=pg.evaluate('s=>compile(s)',srcs)
    open('targets.mind','wb').write(base64.b64decode(r['b64']));print('ok',len(r['b64']),'ms',r['ms'])
    b.close()
finally: srv.kill()
