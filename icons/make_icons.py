# icon.svg -> PNG 아이콘들 (headless Chrome로 렌더링). 실행: python3 icons/make_icons.py
import os
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__))
svg = open(os.path.join(here,'icon.svg')).read()
sizes = {'apple-touch-icon.png':180,'icon-192.png':192,'icon-512.png':512,'favicon-32.png':32,'favicon-48.png':48}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for name,s in sizes.items():
        pg = b.new_page(viewport={'width':s,'height':s})
        pg.set_content(f'<html><body style="margin:0">{svg.replace("width=\"512\" height=\"512\"",f"width=\"{s}\" height=\"{s}\"",1)}</body></html>')
        pg.screenshot(path=os.path.join(here,name), omit_background=False)
        pg.close()
    b.close()
