"""Makes every launcher icon from public/icon.svg"""
import re,glob,os
from playwright.sync_api import sync_playwright
R='/home/claude/sodai/android/app/src/main/res/'; svg=open('/home/claude/sodai/public/icon.svg').read()
fg=svg.replace('<rect width="512" height="512" rx="112" fill="#059669"/>','').replace('viewBox="0 0 512 512"','viewBox="-128 -128 768 768"')
assert fg.count('<rect')==0
rnd=svg.replace('rx="112"','rx="256"').replace('translate(51 45) scale(.8)','translate(77 72) scale(.7)')
with sync_playwright() as p:
    b=p.chromium.launch(); g=b.new_page()
    def r(s,n,out,bg='transparent',h=None,w=None):
        g.set_viewport_size({'width':w or n,'height':h or n}); g.set_content(f'<body style="margin:0;height:100vh;display:grid;place-items:center;background:{bg}"><div style="width:{n}px;height:{n}px">{s}</div>'); g.screenshot(path=out,omit_background=True)
    for d,k in dict(mdpi=1,hdpi=1.5,xhdpi=2,xxhdpi=3,xxxhdpi=4).items():
        r(svg,int(48*k),R+f'mipmap-{d}/ic_launcher.png'); r(rnd,int(48*k),R+f'mipmap-{d}/ic_launcher_round.png'); r(fg,int(108*k),R+f'mipmap-{d}/ic_launcher_foreground.png')
    r(svg,512,'/home/claude/sodai/public/icon-512.png'); r(svg,192,'/home/claude/sodai/public/icon-192.png')
