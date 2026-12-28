"""Tries the APK on an emulator: opens it, makes a throwaway customer (test phone 01900000xxx, random PIN),
orders from an open test shop, leaves the app, and checks that the news reaches the phone by itself."""
import os, random, re, subprocess, time
from playwright.sync_api import sync_playwright
OUT = 'phone-out'; os.makedirs(OUT, exist_ok=True); APP = 'com.tawhidahmed.sodai'
def adb(*a, raw=False):
    r = subprocess.run(['adb', *a], capture_output=True); return r.stdout if raw else r.stdout.decode(errors='replace')
def shot(n): open(f'{OUT}/{n}.png', 'wb').write(adb('exec-out', 'screencap', '-p', raw=True))
def wait(what, f, s=90):
    end = time.time() + s
    while time.time() < end:
        r = f()
        if r: print('ok', what, flush=True); return r
        time.sleep(2)
    shot('failed'); open(f'{OUT}/log.txt', 'w').write(adb('logcat', '-d')); raise SystemExit('FAILED: ' + what)

print(adb('install', '-r', 'android/app/build/outputs/apk/debug/app-debug.apk'))
adb('shell', 'pm', 'grant', APP, 'android.permission.POST_NOTIFICATIONS'); adb('logcat', '-c')
adb('shell', 'am', 'start', '-W', '-n', APP + '/.MainActivity')
pid = wait('app starts', lambda: adb('shell', 'pidof', APP).strip()); time.sleep(15); shot('1-home')
adb('forward', 'tcp:9222', f'localabstract:webview_devtools_remote_{pid}')
with sync_playwright() as p:
    b = p.chromium.connect_over_cdp('http://localhost:9222'); g = b.contexts[0].pages[0]; g.set_default_timeout(40000)
    try:
        wait('home screen', lambda: g.get_by_label('পণ্য খুঁজুন').is_visible())
        print('inset', g.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--safe-area-inset-top')"), g.evaluate('navigator.userAgent'))
        g.get_by_role('button', name=re.compile('ঝুড়িতে নিন')).first.click(); g.evaluate("location.hash = '#/join/customer'")
        pin = str(random.randint(200000, 899999)); g.get_by_label('আপনার নাম').fill('ফোন টেস্ট'); g.get_by_label('মোবাইল নম্বর').fill(f'01900000{random.randint(200, 999)}'); g.get_by_label('আপনার এলাকা').select_option(index=1); g.get_by_label('পুরো ঠিকানা').fill('phone test')
        g.get_by_label('৬ সংখ্যার PIN বানান').fill(pin); g.get_by_label('PIN আবার লিখুন').fill(pin); shot('2-form'); g.get_by_role('button', name='অ্যাকাউন্ট খুলুন').click(); g.get_by_text('কী লাগবে আজ?').wait_for()
        g.evaluate("location.hash = '#/cart'"); g.get_by_role('button', name='অর্ডার করুন').click(); g.get_by_text('দোকান সাড়া দেওয়ার সময়').wait_for(); o = g.evaluate("location.hash.split('/').pop()"); print('order', o)
    except Exception as e: shot('failed'); print(g.locator('body').inner_text()[:800]); raise
    wait('service runs', lambda: 'ServiceRecord' in adb('shell', 'dumpsys', 'activity', 'services', APP)); time.sleep(3); shot('3-order')
    adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'); time.sleep(2); adb('shell', 'input', 'keyevent', 'KEYCODE_SLEEP')
    # Nobody answers, so after 5 minutes the server ends the order and tells the customer
    wait('news reaches the phone, app closed and screen off', lambda: 'দোকান সাড়া দেয়নি' in adb('shell', 'dumpsys', 'notification', '--noredact'), 460)
    adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'); adb('shell', 'wm', 'dismiss-keyguard'); time.sleep(2); adb('shell', 'cmd', 'statusbar', 'expand-notifications'); time.sleep(3); shot('4-news')
    wait('service stops when nothing is left', lambda: 'ServiceRecord' not in adb('shell', 'dumpsys', 'activity', 'services', APP), 120)
    adb('shell', 'uiautomator', 'dump', '/sdcard/u.xml'); m = re.search(r'text="দোকান সাড়া দেয়নি"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', adb('shell', 'cat', '/sdcard/u.xml'))
    if m:
        a = list(map(int, m.groups())); adb('shell', 'input', 'tap', str((a[0] + a[2]) // 2), str((a[1] + a[3]) // 2)); wait('a tap opens the order', lambda: g.evaluate('location.hash') == f'#/order/{o}', 40); time.sleep(4); shot('5-opened')
    else: print('note: tap not tried, text not found on screen')
log = adb('logcat', '-d'); open(f'{OUT}/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if 'FATAL EXCEPTION' in l]
if bad: raise SystemExit('CRASH ' + '\n'.join(bad[:5]))
print('PHONE PASSED')
