"""Run against a local, synthetic MCP server only."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import shutil, subprocess, time, urllib.request

out = Path('room-images')
out.mkdir(exist_ok=True)
base = 'http://127.0.0.1:4177/'
proc = subprocess.Popen(['node','examples/chatgpt/server.mjs'])
try:
    for _ in range(60):
        if proc.poll() is not None:
            raise RuntimeError('Server exited')
        try:
            with urllib.request.urlopen(base, timeout=1):
                break
        except OSError:
            time.sleep(0.1)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=shutil.which('google-chrome'), args=['--no-sandbox'])
        for name, width in [('desktop',960), ('mobile',390)]:
            page=browser.new_page(viewport={'width':width,'height':740 if width>500 else 920})
            errors=[]
            page.on('pageerror',lambda error:errors.append(str(error)))
            page.goto(base)
            ui=page.frame_locator('iframe')
            expect(ui.get_by_text('2 available rooms in Riyadh')).to_be_visible()
            expect(ui.locator('#compare')).to_contain_text('Save SAR 60')
            assert page.evaluate('document.body.scrollWidth <= innerWidth')
            assert ui.locator('body').evaluate('(e)=>e.scrollWidth<=e.clientWidth && e.scrollHeight<=window.innerHeight')
            page.screenshot(path=out/(name+'.png'),full_page=True)
            ui.get_by_role('button',name='Oasis',exact=False).click()
            expect(ui.locator('#compare')).to_contain_text('SAR 60 more than Sidr')
            expect(ui.locator('#compare')).to_contain_text('No booking made')
            page.locator('#seats').fill('11')
            page.get_by_role('button',name='Find rooms').click()
            expect(page.locator('iframe')).to_be_visible()
            expect(ui.get_by_role('heading')).to_have_text('No matching rooms')
            expect(ui.get_by_role('heading')).to_be_visible()
            expect(ui.locator('button')).to_have_count(0)
            page.locator('#city').select_option('Jeddah')
            page.get_by_role('button',name='Find rooms').click()
            expect(page.get_by_role('status')).to_contain_text('only allows Riyadh')
            expect(page.locator('iframe')).to_be_hidden()
            assert not errors,errors
            page.close()
        browser.close()
finally:
    proc.terminate()
    proc.wait(timeout=10)
