from playwright.sync_api import sync_playwright
URL='http://localhost:4173/'; S='/home/claude/tests/shots/'
errors=[]
def login(pg, ident, pw):
    pg.fill('input[autocomplete=username]', ident); pg.fill('input[type=password]', pw)
    pg.click('button:has-text("Se connecter")'); pg.wait_for_timeout(1200)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2)
    pg=ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('console', lambda m: m.type=='error' and errors.append(m.text))
    pg.goto(URL); pg.wait_for_timeout(2500)   # chargement + service worker
    # ---- TOUT LE TEST SANS RESEAU ----
    ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(1800)
    pg.screenshot(path=S+'a1_login.png')
    login(pg,'gerant@blackyard.cm','123456')
    pg.click('nav >> text=Gestion'); pg.wait_for_timeout(300)
    pg.click('button:has-text("Caissiers")'); pg.wait_for_timeout(300)
    pg.click('button:has-text("+ Nouveau caissier")')
    f=pg.locator('.slide-up input'); f.nth(0).fill('Brice'); f.nth(0).blur(); pg.wait_for_timeout(100)
    print('login auto =', f.nth(1).input_value()); f.nth(2).fill('4321')
    pg.click('button:has-text("Créer le compte")'); pg.wait_for_timeout(800)
    pg.screenshot(path=S+'a2_created.png')
    pg.click('button:has-text("Terminé")'); pg.wait_for_timeout(300)
    pg.screenshot(path=S+'a3_cashiers.png')
    # désactiver Junior
    pg.click('li:has-text("Junior")'); pg.wait_for_timeout(300)
    pg.click('button:has-text("Désactiver le compte")'); pg.wait_for_timeout(500)
    # réglages reçu
    pg.click('button:has-text("Reçu")'); pg.wait_for_timeout(300)
    r=pg.locator('main input, div.px-4 input')
    pg.locator('input').nth(2).fill('Tél : 699 00 00 00')
    pg.click('button:has-text("80 mm")'); pg.click('button:has-text("Enregistrer")'); pg.wait_for_timeout(400)
    # inventaire
    pg.click('button:has-text("Stock")'); pg.wait_for_timeout(300)
    pg.click('button:has-text("Inventaire")'); pg.wait_for_timeout(300)
    pg.locator('.slide-up input[inputmode=numeric]').first.fill('40')
    pg.screenshot(path=S+'a4_inventory.png')
    pg.click("button:has-text(\"Valider l'inventaire\")"); pg.wait_for_timeout(500)
    pg.click('button:has-text("Téléphone")'); pg.wait_for_timeout(300)
    pg.screenshot(path=S+'a5_phone.png')
    pg.click('header >> text=Déconnexion'); pg.wait_for_timeout(500)
    # Junior désactivé
    login(pg,'junior','1234'); print('junior refusé:', pg.locator('text=Ce compte est désactivé').count())
    # Brice créé hors ligne se connecte hors ligne
    login(pg,'brice','4321')
    pg.fill('input[inputmode=numeric]','286'); pg.click('text=Valider'); pg.wait_for_timeout(800)
    pg.click('main button:has-text("Castel")'); pg.fill('input[placeholder="Ex. Paul"]','Paul'); pg.fill('input[inputmode=tel]','677112233')
    pg.click('button:has-text("Encaisser")'); pg.click('button:has-text("MTN Mobile Money")'); pg.wait_for_timeout(800)
    pg.screenshot(path=S+'a6_receipt.png')
    print('reçu nouveau tel:', pg.locator('pre:has-text("699 00 00 00")').count())
    pg.click('button:has-text("Nouvelle vente")')
    pg.click('button[aria-label=Menu]'); pg.click('.slide-up button:has-text("Se déconnecter")'); pg.wait_for_timeout(500)
    login(pg,'gerant@blackyard.cm','123456')
    pg.screenshot(path=S+'a7_dash.png', full_page=True)
    pg.click('button:has-text("Journal")'); pg.wait_for_timeout(300)
    pg.screenshot(path=S+'a8_journal.png', full_page=True)
    b.close()
print('ERRORS', errors)
