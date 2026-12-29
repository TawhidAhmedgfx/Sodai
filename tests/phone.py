"""Tries the test APK on an emulator, against a private server on the same machine (never the live one):
opens it, makes a customer, orders from a test shop, checks the strips behind the bars and the keyboard,
leaves the app, and checks that the news reaches the phone by itself."""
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

assert b'127.0.0.1:54321' in b''.join(open(p, 'rb').read() for p in __import__('glob').glob('dist/assets/index-*.js')), 'not a test build'
adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1')  # the emulator's own launcher sometimes hangs
print(adb('reverse', 'tcp:54321', 'tcp:54321'))
print(adb('install', '-r', 'android/app/build/outputs/apk/user/debug/app-user-debug.apk'))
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
tap = lambda x, y: adb('shell', 'input', 'tap', str(int(x)), str(int(y)))
print('RESULT web view', js('navigator.userAgent')); click('মিনিকেট চাল ঝুড়িতে নিন'); shot('1b-basket')
js("location.hash = '#/join/customer'"); fill('আপনার নাম', 'ফোন টেস্ট')
# The keyboard must push the page up, not cover it
tall = js('innerHeight'); js("T.field('মোবাইল নম্বর').focus()"); r = js("(() => { const b = T.field('মোবাইল নম্বর').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2, devicePixelRatio]; })()")
def look():
    adb('shell', 'uiautomator', 'dump', '/sdcard/u.xml'); x = adb('shell', 'cat', '/sdcard/u.xml')
    hung = re.search(r'text="Wait"[^>]*bounds="\[(\d+),(\d+)\]', x)  # the emulator's own launcher hangs and covers the page
    if hung and "isn't responding" in x.replace('&apos;', "'"): print('note: closed a message about the launcher', flush=True); tap(int(hung[1]) + 10, int(hung[2]) + 10)
    return re.search(r'android.webkit.WebView"[^>]*bounds="\[\d+,(\d+)\]', x)
inset = int(wait('page found on screen', look, 60).group(1)); print('RESULT page starts below the status bar at', inset); assert inset > 0; tap(r[0] * r[2], r[1] * r[2] + inset)
wait('keyboard makes the page shorter', lambda: js('innerHeight') < tall - 150, 30); shot('2a-keyboard'); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); wait('page is tall again', lambda: js('innerHeight') == tall, 20)
pin = str(random.randint(200000, 899999)); fill('মোবাইল নম্বর', '01900000299'); click('আপনার গ্রাম বা এলাকা'); js("""(() => { const e = document.querySelector('[role=dialog] input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, 'bongram'); e.dispatchEvent(new Event('input', { bubbles: true })); })()""")
wait('place found', lambda: js("(() => { const o = [...document.querySelectorAll('[role=option]')].find((x) => x.innerText.includes('দক্ষিণ বনগ্রাম')); o?.click(); return !!o; })()"), 20)
fill('পুরো ঠিকানা', 'phone test'); fill('৬ সংখ্যার PIN বানান', pin); fill('PIN আবার লিখুন', pin); shot('2-form'); click('অ্যাকাউন্ট খুলুন'); has('ফোন টেস্ট'); time.sleep(4); shot('2b-home')
js("location.hash = '#/cart'"); time.sleep(2); click('অর্ডার করুন'); has('দোকান সাড়া দেওয়ার সময়'); o = js("location.hash.split('/').pop()"); print('order', o)
wait('service runs', lambda: 'NewsService' in adb('shell', 'dumpsys', 'activity', 'services', APP)); time.sleep(3); shot('3-order')
adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'); time.sleep(2); adb('shell', 'input', 'keyevent', 'KEYCODE_SLEEP')
# Two ways to be in the background: Android 13 keeps the page alive, on Android 15 the page is killed. The news must come in both.
time.sleep(8); page = lambda: adb('shell', 'pidof', APP).strip()
if adb('shell', 'getprop', 'ro.build.version.sdk').strip() != '33': wait('page is killed', lambda: (adb('shell', 'run-as', APP, 'kill', '-9', page()), time.sleep(2), not page())[2], 40)
wait('news service is alive', lambda: adb('shell', 'pidof', APP + ':news').strip(), 40); print('RESULT page alive:', bool(page()), flush=True)
def news():
    adb('reverse', 'tcp:54321', 'tcp:54321')  # adb sometimes reconnects and drops the way to the private server
    return 'দোকান সাড়া দেয়নি' in adb('shell', 'dumpsys', 'notification', '--noredact')
# Nobody answers, so after 5 minutes the server ends the order and tells the customer
wait('news reaches the phone, app closed and screen off', news, 460)
adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'); adb('shell', 'wm', 'dismiss-keyguard'); time.sleep(2); adb('shell', 'cmd', 'statusbar', 'expand-notifications'); time.sleep(3); shot('4-news')
wait('service stops when nothing is left', lambda: 'NewsService' not in adb('shell', 'dumpsys', 'activity', 'services', APP), 120)
def note():
    adb('shell', 'cmd', 'statusbar', 'expand-notifications'); time.sleep(2); adb('shell', 'uiautomator', 'dump', '/sdcard/u.xml')
    return re.search(r'text="দোকান সাড়া দেয়নি"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', adb('shell', 'cat', '/sdcard/u.xml'))
m = wait('news is on the list', note, 60)
if m:
    a = list(map(int, m.groups())); adb('shell', 'input', 'tap', str((a[0] + a[2]) // 2), str((a[1] + a[3]) // 2)); wait('app is open again', page, 40)
    def again():
        try: adb('forward', 'tcp:9222', 'localabstract:webview_devtools_remote_' + page()); connect(); return True
        except Exception: return False  # the page is still starting
    wait('page answers', again, 60); wait('a tap opens the order', lambda: js('location.hash') == f'#/order/{o}', 40)
    time.sleep(4); shot('5-opened')
log = adb('logcat', '-d'); open(f'{OUT}/log.txt', 'w').write(log)
bad = [l for l in log.splitlines() if 'FATAL EXCEPTION' in l]
if bad: raise SystemExit('CRASH ' + '\n'.join(bad[:5]))
print('PHONE PASSED')
