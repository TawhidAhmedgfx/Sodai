"""Makes every launcher icon: green from public/icon.svg, violet for the admin app from public/icon-admin.svg"""
import os
from playwright.sync_api import sync_playwright
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

def make(page, res, src, colour, extra):
    svg = open(src).read()
    front = svg.replace(f'<rect width="512" height="512" rx="112" fill="{colour}"/>', '').replace('viewBox="0 0 512 512"', 'viewBox="-128 -128 768 768"')
    assert '<rect' not in front
    disc = svg.replace('rx="112"', 'rx="256"').replace('translate(51 45) scale(.8)', 'translate(77 72) scale(.7)')
    def draw(s, n, out):
        os.makedirs(os.path.dirname(out), exist_ok=True); page.set_viewport_size({'width': n, 'height': n})
        page.set_content(f'<body style="margin:0"><div style="width:{n}px;height:{n}px">{s}</div>'); page.screenshot(path=out, omit_background=True)
    for d, k in dict(mdpi=1, hdpi=1.5, xhdpi=2, xxhdpi=3, xxxhdpi=4).items():
        for s, n, name in ((svg, 48, 'ic_launcher'), (disc, 48, 'ic_launcher_round'), (front, 108, 'ic_launcher_foreground')): draw(s, int(n * k), f'{res}mipmap-{d}/{name}.png')
    for n, out in extra: draw(svg, n, out)

with sync_playwright() as p:
    g = p.chromium.launch().new_page()
    make(g, 'android/app/src/main/res/', 'public/icon.svg', '#059669', [(512, 'public/icon-512.png'), (192, 'public/icon-192.png')])
    make(g, 'android/app/src/admin/res/', 'public/icon-admin.svg', '#7c3aed', [(512, 'desktop/build/icon.png')])
