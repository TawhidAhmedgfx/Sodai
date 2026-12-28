"""Tries the APK on an emulator: opens it, makes a throwaway customer (test phone 01900000xxx, random PIN),
orders from an open test shop, leaves the app, and checks that the news reaches the phone by itself."""
import json, os, random, re, subprocess, time, urllib.request
import websocket  # pip install websocket-client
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
seq = 0; ws = None
def connect():
    global ws
    page = next(t for t in json.load(urllib.request.urlopen('http://localhost:9222/json')) if t['type'] == 'page')
    ws = websocket.create_connection(page['webSocketDebuggerUrl'], suppress_origin=True, timeout=30)
connect()
def js(code):
    """Runs code in the app's web page. Android's web view has no Playwright support, so this talks to it directly."""
    global seq; seq += 1; ws.send(json.dumps({'id': seq, 'method': 'Runtime.evaluate', 'params': {'expression': code, 'awaitPromise': True, 'returnByValue': True}}))
    while True:
        r = json.loads(ws.recv())
        if r.get('id') == seq:
            if 'exceptionDetails' in r['result']: raise RuntimeError(str(r['result']['exceptionDetails'])[:500])
            return r['result']['result'].get('value')
js("""window.T = {
  btn: (t) => [...document.querySelectorAll('button')].find((b) => !b.disabled && (b.getAttribute('aria-label') ?? b.innerText).includes(t)),
  click: (t) => { const b = T.btn(t); b?.click(); return !!b; },
  field: (t) => [...document.querySelectorAll('label')].find((l) => l.innerText.trim().startsWith(t))?.querySelector('input,select,textarea'),
  fill: (t, v) => { const e = T.field(t); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, v); e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); },
  has: (t) => document.body.innerText.includes(t) }; 1""")
click = lambda t: wait('press ' + t, lambda: js(f'T.click({json.dumps(t)})'), 40)
fill = lambda t, v: (wait('field ' + t, lambda: js(f'!!T.field({json.dumps(t)})'), 20), js(f'T.fill({json.dumps(t)}, {json.dumps(v)})'))
has = lambda t: wait('see ' + t, lambda: js(f'T.has({json.dumps(t)})'), 40)
print('inset', js("getComputedStyle(document.documentElement).getPropertyValue('--safe-area-inset-top')"), js('navigator.userAgent'))
click('ঝুড়িতে নিন'); js("location.hash = '#/join/customer'")
pin = str(random.randint(200000, 899999)); fill('আপনার নাম', 'ফোন টেস্ট'); fill('মোবাইল নম্বর', f'01900000{random.randint(200, 999)}'); fill('পুরো ঠিকানা', 'phone test')
fill('আপনার এলাকা', js("T.field('আপনার এলাকা').options[1].value")); fill('৬ সংখ্যার PIN বানান', pin); fill('PIN আবার লিখুন', pin); shot('2-form'); click('অ্যাকাউন্ট খুলুন'); has('কী লাগবে আজ?')
js("location.hash = '#/cart'"); click('অর্ডার করুন'); has('দোকান সাড়া দেওয়ার সময়'); o = js("location.hash.split('/').pop()"); print('order', o)
wait('service runs', lambda: 'ServiceRecord' in adb('shell', 'dumpsys', 'activity', 'services', APP)); time.sleep(3); shot('3-order')
adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'); time.sleep(2); adb('shell', 'input', 'keyevent', 'KEYCODE_SLEEP')
# Nobody answers, so after 5 minutes the server ends the order and tells the customer
wait('news reaches the phone, app closed and screen off', lambda: 'দোকান সাড়া দেয়নি' in adb('shell', 'dumpsys', 'notification', '--noredact'), 460)
adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'); adb('shell', 'wm', 'dismiss-keyguard'); time.sleep(2); adb('shell', 'cmd', 'statusbar', 'expand-notifications'); time.sleep(3); shot('4-news')
wait('service stops when nothing is left', lambda: 'ServiceRecord' not in adb('shell', 'dumpsys', 'activity', 'services', APP), 120)
adb('shell', 'uiautomator', 'dump', '/sdcard/u.xml'); m = re.search(r'text="দোকান সাড়া দেয়নি"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', adb('shell', 'cat', '/sdcard/u.xml'))
if m:
    a = list(map(int, m.groups())); adb('shell', 'input', 'tap', str((a[0] + a[2]) // 2), str((a[1] + a[3]) // 2)); time.sleep(5); connect(); wait('a tap opens the order', lambda: js('location.hash') == f'#/order/{o}', 40); time.sleep(4); shot('5-opened')
else: print('note: tap not tried, text not found on screen')
log = adb('logcat', '-d'); open(f'{OUT}/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if 'FATAL EXCEPTION' in l]
if bad: raise SystemExit('CRASH ' + '\n'.join(bad[:5]))
print('PHONE PASSED')
