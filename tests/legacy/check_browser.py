import sys,subprocess,time;sys.stdout.reconfigure(encoding='utf8')
from playwright.sync_api import sync_playwright
proc=subprocess.Popen([sys.executable,'-m','streamlit','run','main.py','--server.address=127.0.0.1','--server.port=8763','--server.headless=true','--browser.gatherUsageStats=false'])
try:
 import socket
 for j in range(90):
  try:socket.create_connection(('127.0.0.1',8763),timeout=1).close();break
  except OSError:time.sleep(1)
 with sync_playwright() as p:
  errors=[]
  b=p.chromium.launch(channel='msedge',headless=True);page=b.new_page(viewport=dict(width=1500,height=990));page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto('http://127.0.0.1:8763')
  page.set_default_timeout(13000)
  def wait(pattern):
   for _ in range(70):
    for f in page.frames[1:]:
     try:
      if f.locator('body').count() and pattern in f.locator('body').inner_text(timeout=500):return f
     except Exception:pass
    page.wait_for_timeout(200)
   raise AssertionError(pattern)

  def click(t,name):
   t.get_by_text(name,exact=True).first.click(timeout=8000)
  f=wait('Held-out period')
  page.screenshot(path='queue.png')
  click(f,'Validation')
  wait('Proof · same held-out accounts')
  page.screenshot(path='proof.png')
  click(f,'Legitimate lookalikes')
  wait('A2573')
  page.screenshot(path='controls.png')
  click(f,'Queue')
  f.get_by_placeholder('Search account ID').fill('A2333')
  click(f,'A2333')
  wait('Reachable funds')
  page.screenshot(path='trail.png')
  click(f,'Network')
  page.screenshot(path='network.png')
  click(f,'Lanes')
  click(f,'▶ Replay')
  page.wait_for_timeout(1200)
  page.screenshot(path='replay.png')
  wait('Reachable funds')
  with page.expect_download() as out:click(f,'GraphML')
  from xml.etree import ElementTree as ET
  assert len(ET.parse(out.value.path()).findall('.//{*}edge'))==4
  click(page,'Try the 8-transfer case')
  wait('Imported ledger')
  click(page,'Exclude and rescore')
  f=wait('What changed?')
  assert 'Circular flow' in f.locator('body').inner_text()
  page.screenshot(path='changed.png')
  click(page,'Restore original')
  f=wait('Imported ledger')
  click(page,'Evaluate account labels')
  page.locator('input[type=file]').first.set_input_files('samples/practice-labels.csv')
  page.get_by_text('Open Validation',exact=False).first.wait_for()
  f=wait('Imported ledger')
  click(f,'Validation')
  f=wait('Confusion matrix')
  page.screenshot(path='validated.png')
  with page.expect_download() as dl:click(f,'Export metrics')
  import json
  report=json.loads(dl.value.path().read_text())
  print(report,flush=True)
  assert report['matched']==7 and report['fn']==3 and report['tn']==4
  click(page,'Restore sample')
  wait('Held-out period')
  page.locator('input[type=file]').last.set_input_files('samples/challenge.csv')
  click(page,'Run investigation')
  f=wait('Imported ledger')
  click(f,'001')
  click(f,'Review & export')
  with page.expect_download() as dl:click(f,'Export case JSON')
  assert 'T2' in json.loads(dl.value.path().read_text())['transferIDs']
  assert not errors,errors
  b.close()
finally:proc.terminate()
