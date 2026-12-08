from playwright.sync_api import sync_playwright
S='/home/claude/tests/shots/'
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg=ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:4173/'); pg.wait_for_timeout(500)
    pg.screenshot(path=S+'i1_preparing.png')
    pg.wait_for_timeout(3000)
    pg.screenshot(path=S+'i2_ready.png', full_page=True)
    print('statut prêt :', pg.locator('text=Prête à fonctionner sans Internet').count())
    # simuler l'invitation d'installation de Chrome
    pg.evaluate("""() => { const e = new Event('beforeinstallprompt'); e.prompt = async () => {}; e.userChoice = Promise.resolve({outcome:'accepted'}); window.dispatchEvent(e); }""")
    pg.click('button:has-text("Installer")'); pg.wait_for_timeout(600)
    print('carte masquée après installation :', pg.locator("text=Installer l'application").count() == 0)
    pg.screenshot(path=S+'i3_installed.png')
    # nouvelle page : invitation absente → explications
    pg2=ctx.new_page(); pg2.goto('http://localhost:4173/'); pg2.wait_for_timeout(1500)
    pg2.click('button:has-text("Installer")'); pg2.wait_for_timeout(500); pg2.screenshot(path=S+'i4_howto.png')
    # hors ligne, rechargement
    ctx.set_offline(True); pg2.reload(); pg2.wait_for_timeout(1500)
    print('hors ligne ouvre :', pg2.locator('button[type=submit]').count())
    # manifeste
    ctx.set_offline(False)
    m=pg2.evaluate("fetch('manifest.webmanifest').then(r=>r.json())"); print('manifest', m['id'], m['display'], [i['src'] for i in m['icons']])
    b.close()
print('ERRORS', errs)
