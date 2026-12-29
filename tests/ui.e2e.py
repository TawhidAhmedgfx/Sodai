"""Walks one real order through the app with four people at once. Only on the private test database, never live.
Run: bash tools/test-ui.sh"""
import json, os, re, sys
from playwright.sync_api import sync_playwright, expect
from PIL import Image, ImageDraw
expect.set_options(timeout=15000)
assert '127.0.0.1:54321' in open([p for p in __import__('glob').glob('dist-test/assets/index-*.js')][0]).read(), 'not a test build'
BASE = 'http://localhost:4173'; ADMIN = 'http://localhost:4174'; WEB = 'http://localhost:4175'; PIN = os.environ['TEST_PIN']; N = sys.argv[1]; T = '01900000' + N; SHOP = f'করিম স্টোর {N}'; RID = f'রফিক মিয়া {N}'; errors = []
for n, c in (('rice', '#e9dfc4'), ('egg', '#d8a06a')):
    im = Image.new('RGB', (1400, 1000), c); d = ImageDraw.Draw(im)
    for i in range(0, 1400, 70): d.ellipse((i, 300 + i % 210, i + 120, 420 + i % 210), fill='#fff8e8', outline='#a98')
    im.save(f'/tmp/{n}.jpg')
IDS = re.findall(r"\['([a-z-]+)', '", open('src/ui/guide.tsx').read()); assert len(IDS) > 18
def road(r):
    a, b = [list(map(float, x.split(','))) for x in r.request.url.split('/driving/')[1].split('?')[0].split(';')]
    r.fulfill(json={'routes': [{'distance': 2600, 'geometry': {'coordinates': [a, [a[0], (a[1] + b[1]) / 2], [b[0], (a[1] + b[1]) / 2], b]}}]})
with sync_playwright() as p:
    b = p.chromium.launch(proxy={'server': os.environ['HTTPS_PROXY'], 'bypass': 'localhost,127.0.0.1'} if os.environ.get('HTTPS_PROXY') else None)
    def person(name, lat, lng, w=390, h=844, dark=False, at=BASE):
        c = b.new_context(viewport={'width': w, 'height': h}, geolocation={'latitude': lat, 'longitude': lng}, permissions=['geolocation'], color_scheme='dark' if dark else 'light', device_scale_factor=2 if w < 500 else 1)
        # The step guide has its own test at the end. The road service is played here, so the test needs no internet for it.
        if name != 'guide': c.add_init_script("localStorage.setItem('sodai-guide', JSON.stringify(%s))" % json.dumps(IDS))
        c.route('**/router.project-osrm.org/**', road if name != 'rider' else (lambda r: r.abort()))
        g = c.new_page(); g.set_default_timeout(20000)
        g.on('console', lambda m: errors.append(f'{name}: {m.text}') if m.type == 'error' and not (name == 'rider' and 'ERR_FAILED' in m.text) else None); g.on('pageerror', lambda e: errors.append(f'{name} PAGE: {e}'))
        g.goto(at); return g
    def shot(g, n, full=False): g.wait_for_timeout(500); g.screenshot(path=f'shots/{n}.png', full_page=full)
    def fill(g, **k):
        for l, v in k.items(): g.get_by_label(l.replace('_', ' '), exact=False).first.fill(v)
    def pick(g, label, *names, many=False):
        g.get_by_role('button', name=re.compile('^' + label + ':')).click(); d = g.get_by_role('dialog', name=label)
        for typed, name in names: d.get_by_label('গ্রাম বা বাজার খুঁজুন').fill(typed); d.get_by_role('option', name=name).first.click()
        if many: d.get_by_role('button', name='ঠিক আছে').click()
        expect(d).to_be_hidden()
    def pins(g): g.get_by_label('৬ সংখ্যার PIN বানান').fill(PIN); g.get_by_label('PIN আবার লিখুন').fill(PIN)

    cu = person('customer', 24.0905, 89.642); cu.wait_for_timeout(650); cu.screenshot(path='shots/00-opening.png'); expect(cu.get_by_text('বাজার করুন ঘরে বসে')).to_be_visible(); shot(cu, '01-guest')
    ad = person('admin', 24.08, 89.63, 1280, 860, at=ADMIN); expect(ad.get_by_role('heading', name='Sodai অ্যাডমিন')).to_be_visible(); shot(ad, '00b-admin-login'); ad.get_by_role('link', name='সেটআপ কোড আছে').click(); ad.get_by_label('সেটআপ কোড').fill('TESTADMIN1'); ad.get_by_label('আপনার নাম').fill('টেস্ট অ্যাডমিন'); ad.get_by_label('মোবাইল নম্বর').fill('01900000001'); pins(ad); ad.get_by_role('button', name='অ্যাকাউন্ট খুলুন').click()
    expect(ad.get_by_role('heading', name='আজ', exact=True)).to_be_visible()

    se = person('seller', 24.08, 89.63); se.goto(BASE + '/#/join'); shot(se, '02-join'); se.get_by_role('button', name='আমার দোকান আছে').click()
    se.get_by_label('দোকানের নাম').fill(SHOP); se.get_by_label('কী ধরনের দোকান').select_option(label='মুদিখানা'); se.get_by_label('আপনার নাম').fill('আব্দুল করিম'); se.get_by_label('মোবাইল নম্বর').fill(T + '4')
    pick(se, 'দোকান কোন বাজারে বা এলাকায়', ('bera bajar', 'বেড়া বাজার')); se.get_by_label('দোকানের ঠিকানা').fill('বাজার রোড'); se.get_by_label('NID নম্বর').fill('55555555' + N); se.get_by_role('button', name='এখানে আছি').click(); expect(se.get_by_text('জায়গা ঠিক করা আছে')).to_be_visible()
    pins(se); shot(se, '03-seller-form', True); se.get_by_role('button', name='আবেদন জমা দিন').click(); expect(se.get_by_role('heading', name='অনুমোদনের অপেক্ষায়')).to_be_visible(); shot(se, '04-seller-pending')

    ri = person('rider', 24.0815, 89.6315); ri.goto(BASE + '/#/join/rider'); ri.get_by_label('আপনার নাম').fill(RID); ri.get_by_label('মোবাইল নম্বর').fill(T + '5'); pick(ri, 'আপনার বাড়ি কোথায়', ('hatigara', 'হাতিগাড়া'))
    pick(ri, 'কোন কোন বাজারে কাজ করবেন', ('bera', 'বেড়া বাজার'), ('cnb', 'সিএন্ডবি বাজার'), many=True); shot(ri, '03b-rider-form'); ri.get_by_label('NID নম্বর').fill('66666666' + N); pins(ri); ri.get_by_role('button', name='আবেদন জমা দিন').click(); expect(ri.get_by_role('heading', name='অনুমোদনের অপেক্ষায়')).to_be_visible()

    # admin approves both
    ad.get_by_role('link', name=re.compile('^সেলার')).first.click(); ad.get_by_role('button', name=re.compile(SHOP)).click(); shot(ad, '05-admin-seller'); ad.get_by_role('button', name='অনুমোদন দিন').click(); expect(ad.get_by_role('dialog').get_by_text('চালু', exact=True)).to_be_visible(); ad.keyboard.press('Escape')
    ad.get_by_role('link', name=re.compile('^রাইডার')).first.click(); ad.get_by_role('button', name=re.compile(RID)).click(); ad.get_by_role('button', name='অনুমোদন দিন').click(); expect(ad.get_by_role('dialog').get_by_text('চালু', exact=True)).to_be_visible(); ad.keyboard.press('Escape')
    expect(se.get_by_text('অ্যাকাউন্ট অনুমোদন হয়েছে')).to_be_visible(timeout=30000)  # arrives by itself

    # products with photos
    se.get_by_role('link', name='পণ্য').click()
    for name, price, photo, kw in ((f'মিনিকেট চাল {N}', '৭০', '/tmp/rice.jpg', 'miniket'), (f'ফার্মের ডিম {N}', '48', '/tmp/egg.jpg', '')):
        se.get_by_role('button', name='নতুন পণ্য').click(); d = se.get_by_role('dialog'); d.locator('input[type=file]').set_input_files(photo); expect(d.locator('img')).to_be_visible(timeout=30000)
        d.get_by_label('পণ্যের নাম').fill(name); d.get_by_label('দাম (টাকা)').fill(price); d.get_by_label('খোঁজার শব্দ').fill(kw)
        if kw: shot(se, '06-add-product')
        d.get_by_role('button', name='পণ্য যোগ করুন').click(); expect(d).to_be_hidden()
    shot(se, '07-products'); se.get_by_role('link', name='অর্ডার').click(); se.get_by_role('switch', name='দোকান খোলা').click(); expect(se.get_by_text('দোকান খোলা', exact=True)).to_be_visible(); expect(se.get_by_role('link', name='ওয়ালেট')).to_have_count(0); shot(se, '08-seller-open')
    ri.reload(); ri.get_by_role('switch').click(); expect(ri.get_by_text('অনলাইন আছেন')).to_be_visible(); shot(ri, '09-rider-wait')

    # the shop's bKash number and QR
    se.get_by_role('link', name='আমি', exact=True).click(); se.get_by_role('button', name='টাকা নেওয়ার নম্বর ও QR').click(); se.get_by_role('button', name=re.compile('^বিকাশ')).click(); d = se.get_by_role('dialog', name='বিকাশ'); d.get_by_label('বিকাশ নম্বর').fill('01900000088'); d.locator('input[type=file]').set_input_files('/tmp/egg.jpg'); expect(d.locator('img')).to_be_visible(timeout=30000); shot(se, '08b-pay-setup'); d.get_by_role('button', name='সেভ করুন').click(); expect(d).to_be_hidden(); expect(se.get_by_text('QR আছে')).to_be_visible(); se.keyboard.press('Escape'); se.get_by_role('link', name='অর্ডার', exact=True).click()
    # customer: browse as guest, basket, sign up, order
    cu.reload(); cu.get_by_label('পণ্য খুঁজুন').fill('chal'); cu.wait_for_timeout(1200); expect(cu.get_by_text(f'ফার্মের ডিম {N}')).to_be_hidden(); cu.get_by_role('button', name=f'মিনিকেট চাল {N} ঝুড়িতে নিন').click(); cu.get_by_label('পণ্য খুঁজুন').fill('')
    cu.get_by_role('button', name=f'ফার্মের ডিম {N} ঝুড়িতে নিন').click(); cu.get_by_label('বাড়ান').first.click(); shot(cu, '10-home'); cu.get_by_role('link', name=re.compile('ঝুড়ি দেখুন')).click(); shot(cu, '11-cart-guest')
    cu.get_by_role('link', name='অ্যাকাউন্ট খুলুন').click(); cu.get_by_label('আপনার নাম').fill('সালমা খাতুন'); cu.get_by_label('মোবাইল নম্বর').fill(T + '2'); cu.get_by_role('button', name=re.compile('^আপনার গ্রাম বা এলাকা:')).click(); cu.get_by_label('গ্রাম বা বাজার খুঁজুন').fill('dokkhin'); shot(cu, '11b-search'); cu.get_by_role('option', name='দক্ষিণ বনগ্রাম').click(); cu.get_by_label('পুরো ঠিকানা').fill('প্রাইমারি স্কুলের পাশে'); pins(cu); cu.get_by_role('button', name='অ্যাকাউন্ট খুলুন').click()
    expect(cu.get_by_text('সালমা খাতুন')).to_be_visible(); cu.wait_for_timeout(800); shot(cu, '11c-home-me'); cu.get_by_role('link', name=re.compile('ঝুড়ি দেখুন')).click(); cu.get_by_role('button', name='ম্যাপে দেখাই').click(); cu.wait_for_timeout(2500); m = cu.locator('.leaflet-container').bounding_box(); k = cu.locator('.leaflet-marker-icon').bounding_box()
    cu.mouse.move(k['x'] + 22, k['y'] + 30); cu.mouse.down(); cu.mouse.move(m['x'] + 230, m['y'] + 120, steps=8); cu.mouse.up(); cu.wait_for_timeout(1200); shot(cu, '11d-pin'); assert abs(cu.locator('.leaflet-marker-icon').bounding_box()['x'] - k['x']) > 15
    cu.get_by_role('button', name='এই জায়গা ঠিক আছে').click(); expect(cu.get_by_text('জায়গা ঠিক করা আছে')).to_be_visible(); cu.wait_for_timeout(1500); shot(cu, '12-cart', True)
    cu.get_by_role('button', name='অর্ডার করুন').click(); expect(cu.get_by_text('দোকান সাড়া দেওয়ার সময়')).to_be_visible(); shot(cu, '13-placed')

    # seller hears about it by itself
    expect(se.get_by_role('link', name=re.compile('নতুন অর্ডার'))).to_be_visible(timeout=30000); shot(se, '14-new-order'); se.get_by_role('link', name=re.compile('নতুন অর্ডার')).click(); shot(se, '15-accept'); se.get_by_role('button', name=re.compile('^১০ কেজির বেশি')).click(); shot(se, '15b-more-fare'); se.get_by_role('button', name='গ্রহণ করুন', exact=True).click()
    # bargaining: shop asks more, customer names a price, shop agrees
    cu.bring_to_front(); expect(cu.get_by_role('region', name='ভাড়া ঠিক করা')).to_be_visible(timeout=30000); shot(cu, '15c-fare-customer'); cu.get_by_role('button', name='অন্য দাম বলি').click(); cu.get_by_role('dialog').get_by_role('button').nth(1).click(); shot(cu, '15d-ask'); cu.get_by_role('button', name=re.compile('দিতে চাই$')).click()
    expect(se.get_by_role('button', name=re.compile('ভাড়ায় রাজি$'))).to_be_visible(timeout=30000); shot(se, '15e-fare-seller', True); shot(ri, '15f-queue-closed'); se.get_by_role('button', name=re.compile('ভাড়ায় রাজি$')).click(); expect(se.get_by_role('region', name='ভাড়া ঠিক করা')).to_have_count(0)
    # the rider sees it in the list while the shop still packs
    ri.get_by_role('button', name=re.compile('রাইডার খুঁজছে')).click(); shot(ri, '16-queue'); ri.get_by_role('button', name=re.compile(SHOP)).last.click(); expect(ri.get_by_role('dialog')).to_be_visible(); shot(ri, '16b-queue-detail'); ri.keyboard.press('Escape')
    se.get_by_role('button', name='নিজে একজন বাছুন').click(); expect(se.get_by_role('dialog').get_by_text(RID)).to_be_visible(); se.wait_for_timeout(2500); shot(se, '16-riders'); se.keyboard.press('Escape'); se.get_by_role('button', name='কাছের রাইডার ডাকুন').click()
    expect(ri.get_by_role('button', name='আমি যাব')).to_be_visible(timeout=30000); shot(ri, '17-offer'); ri.get_by_role('button', name='আমি যাব').click(); ri.get_by_role('link', name=re.compile(SHOP)).click(); shot(ri, '18-rider-job', True)
    expect(se.get_by_text('রাইডার ঠিক হয়েছে, আসছে')).to_be_visible(timeout=30000); shot(se, '18b-seller-rider', True); se.get_by_role('button', name='প্যাকিং শেষ, রেডি').click(); ri.get_by_role('button', name='দোকানে পৌঁছেছি').click(); expect(se.get_by_text('রাইডার দোকানে পৌঁছেছে').first).to_be_visible(timeout=30000); shot(se, '18c-arrived', True); se.get_by_role('button', name='রাইডারকে দিয়ে দিয়েছি').click(); se.get_by_role('button', name='দিয়ে দিয়েছি', exact=True).click()
    expect(cu.get_by_text('জিনিস বুঝে পেয়ে রাইডারকে এই কোড বলুন')).to_be_visible(timeout=30000); expect(cu.get_by_text(RID).first).to_be_visible(); cu.wait_for_timeout(9000); expect(cu.get_by_text('২.৬ কিমি')).to_be_visible(); assert cu.locator('path.leaflet-interactive, .leaflet-overlay-pane path').count() == 2; shot(cu, '19-tracking', True); expect(ri.get_by_text(re.compile('আনুমানিক'))).to_be_visible(); shot(ri, '19b-rider-road', True)
    code = cu.locator('b.text-5xl').inner_text()
    f = ri.get_by_label('কাস্টমারের ৪ সংখ্যার কোড'); f.fill('0000' if code != '০০০০' else '1111'); ri.get_by_role('button', name=re.compile('পৌঁছে দিয়েছি$')).click(); expect(ri.get_by_text('কোড মেলেনি')).to_be_visible(); f.fill(code); shot(ri, '20-code', True); ri.get_by_role('button', name='দোকানের QR দেখান').click(); shot(ri, '20b-qr'); ri.keyboard.press('Escape'); ri.get_by_role('button', name=re.compile('পৌঁছে দিয়েছি$')).click(); expect(ri.get_by_text(re.compile('দোকানকে ৳.* দিন'))).to_be_visible()
    se.get_by_role('button', name=re.compile('রাইডারের কাছ থেকে')).click(); se.get_by_role('button', name='পেয়েছি', exact=True).click(); expect(se.get_by_text('দোকান টাকা পেয়েছে')).to_be_visible()
    expect(cu.get_by_role('button', name='আবার অর্ডার করুন')).to_be_visible(timeout=30000); shot(cu, '21-done', True); cu.get_by_role('button', name='আবার অর্ডার করুন').click(); expect(cu.get_by_role('heading', name='ঝুড়ি')).to_be_visible()

    # second order: talk, then pay online
    cu.get_by_role('button', name='অর্ডার করুন').click(); expect(cu.get_by_text('দোকান সাড়া দেওয়ার সময়')).to_be_visible(); oid = cu.url.split('/')[-1]; se.goto(BASE + '/#/order/' + oid); se.get_by_role('button', name='গ্রহণ করুন', exact=True).click()
    cu.get_by_role('link', name=SHOP + ' কে লিখুন').click(); cu.get_by_label('মেসেজ').fill('ডিম একটু বড় দেখে দেবেন'); cu.get_by_role('button', name='পাঠান', exact=True).click(); expect(cu.get_by_label('মেসেজ')).to_have_value(''); cu.get_by_label('গ্যালারি থেকে ছবি').set_input_files('/tmp/egg.jpg'); expect(cu.get_by_alt_text('পাঠানো ছবি')).to_be_visible(timeout=30000)
    se.get_by_role('link', name='সালমা খাতুন কে লিখুন').click(); expect(se.get_by_text('ডিম একটু বড় দেখে দেবেন')).to_be_visible(); expect(se.get_by_alt_text('পাঠানো ছবি')).to_be_visible(timeout=30000); se.get_by_role('button', name='ইমোজি').click(); se.get_by_role('button', name='👍').click(); se.get_by_role('button', name='পাঠান', exact=True).click(); expect(cu.get_by_text('👍')).to_be_visible(timeout=30000); expect(cu.get_by_label('দেখেছে').first).to_be_visible(timeout=30000); cu.wait_for_timeout(5500); shot(cu, '40-chat'); shot(se, '40b-chat-seller'); cu.get_by_role('button', name=SHOP + ' এর তথ্য').click(); shot(cu, '40c-card'); cu.keyboard.press('Escape'); cu.get_by_role('button', name='পেছনে').click(); se.get_by_role('button', name='পেছনে').click()
    shot(cu, '41-pay-choice'); cu.get_by_role('button', name='এখনই অনলাইনে দিন').click(); cu.get_by_label('যে নম্বর থেকে পাঠিয়েছেন').fill('০১৯০০০০০১১২'); cu.get_by_label('TrxID').fill('bk7x9' + N + 'qa'); shot(cu, '41b-pay-form', True); cu.get_by_role('button', name='টাকা পাঠিয়েছি').click(); expect(cu.get_by_text('দোকান টাকা মিলিয়ে দেখছে')).to_be_visible()
    expect(se.get_by_role('region', name='টাকা মেলান')).to_be_visible(timeout=30000); shot(se, '42-pay-check', True); se.get_by_role('button', name='টাকা পেয়েছি').click(); se.get_by_role('button', name='পেয়েছি', exact=True).click(); expect(cu.get_by_text(re.compile('দেওয়া হয়ে গেছে। রাইডারকে'))).to_be_visible(timeout=30000)
    ri.goto(BASE + '/#/'); ri.get_by_role('button', name=re.compile('রাইডার খুঁজছে')).click(timeout=30000); ri.get_by_role('button', name='আমি যাব').first.click(); se.get_by_role('button', name='প্যাকিং শেষ, রেডি').click(); se.get_by_role('button', name='রাইডারকে দিয়ে দিয়েছি').click(timeout=30000); shot(se, '42b-give-fare'); se.get_by_role('button', name='দিয়ে দিয়েছি', exact=True).click()
    ri.goto(BASE + '/#/order/' + oid); expect(ri.get_by_text('টাকা দেওয়া হয়ে গেছে').first).to_be_visible(timeout=30000); shot(ri, '43-paid', True); cu.wait_for_timeout(500); code = cu.locator('b.text-5xl').inner_text(timeout=30000); ri.get_by_label('কাস্টমারের ৪ সংখ্যার কোড').fill(code); ri.get_by_role('button', name=re.compile('পৌঁছে দিয়েছি$')).click(); expect(ri.get_by_text(re.compile('এ পৌঁছে গেছে'))).to_be_visible(); se.goto(BASE + '/#/')

    # wallet: admin sets the bKash number, seller asks, admin adds
    ad.get_by_role('link', name='নিয়ম').click(); expect(ad.get_by_role('link', name=re.compile('^টাকা'))).to_have_count(0); shot(ad, '21b-rules-free', True); ad.get_by_role('switch', name='কমিশন ও ওয়ালেট চালু').click(); ad.get_by_label('টাকা নেওয়ার বিকাশ নম্বর').fill('01900000099'); shot(ad, '22-admin-rules', True); ad.get_by_role('button', name='সেভ করুন').click(); expect(ad.get_by_text('নিয়ম সেভ হয়েছে')).to_be_visible()
    se.reload(); se.get_by_role('link', name='ওয়ালেট').click(); se.get_by_label('কত টাকা').fill('২০০'); se.get_by_label('TrxID').fill('9ab8cd7e' + N); shot(se, '23-wallet', True); se.get_by_role('button', name='অনুরোধ পাঠান').click(); expect(se.get_by_text('দেখা হচ্ছে')).to_be_visible()
    ad.get_by_role('link', name=re.compile('^টাকা')).click(); ad.get_by_role('button', name='যোগ করুন', exact=True).click(); ad.get_by_role('button', name='মিলেছে, যোগ করুন').click(); expect(ad.get_by_text('টাকা যোগ হয়েছে')).to_be_visible(); expect(se.get_by_text('৳২০০').first).to_be_visible(timeout=30000)
    ad.get_by_role('link', name=re.compile('^আজ')).click(); ad.wait_for_timeout(1500); shot(ad, '24-admin-today'); ad.get_by_role('link', name=re.compile('^অর্ডার')).first.click(); ad.get_by_role('button', name='পৌঁছেছে').click(); shot(ad, '25-admin-orders')
    ad.get_by_role('link', name='গ্রাম ও বাজার').click(); shot(ad, '26-admin-places'); ad.get_by_label('গ্রাম বা বাজার খুঁজুন').fill('sanila'); ad.get_by_role('button', name='যাচাই', exact=True).first.click(); expect(ad.get_by_text('সানিলা যাচাই হয়েছে')).to_be_visible()
    ad.get_by_label('গ্রাম বা বাজার খুঁজুন').fill('dottokandi'); ad.get_by_role('button', name=re.compile('^দত্তকান্দি')).first.click(); d = ad.get_by_role('dialog'); d.get_by_label('রিকশা ভাড়া').fill('৩০'); d.get_by_role('button', name='নিচে').first.click(); shot(ad, '26b-place-edit'); d.get_by_role('button', name='সেভ করুন').click(); expect(d).to_be_hidden(); expect(ad.get_by_text('কাছের বাজার: সিএন্ডবি বাজার, করমজা বাজার')).to_be_visible()
    ad.get_by_role('button', name=re.compile('^দত্তকান্দি')).first.click(); ad.get_by_role('button', name='আরেকটির সাথে এক করে দিন').click(); ad.get_by_role('dialog', name=re.compile('এক হবে')).get_by_label('গ্রাম বা বাজার খুঁজুন').fill('nishibari'); ad.get_by_role('option', name='নিশিবাড়ী').click(); ad.get_by_role('button', name='এক করুন', exact=True).click(); expect(ad.get_by_text('এক করা হয়েছে')).to_be_visible(); ad.get_by_label('গ্রাম বা বাজার খুঁজুন').fill('dottokandi'); expect(ad.get_by_text('নিশিবাড়ী').first).to_be_visible(); ad.get_by_role('link', name='রেকর্ড').click(); expect(ad.get_by_text('অনুমোদন').first).to_be_visible(); shot(ad, '27-admin-log')
    # on a phone every option is an icon on the first page; each one opens, and one tap brings the first page back
    ad.set_viewport_size({'width': 390, 'height': 844}); ad.get_by_role('link', name='সব অপশন').click(); shot(ad, '28-admin-phone', True)
    tiles = ad.locator('main section a').all_inner_texts(); tiles = [x.split('\n')[-1] for x in tiles]; print('admin tiles', tiles); assert len(tiles) == 16, tiles
    assert ad.evaluate("document.querySelector('main section:last-of-type').getBoundingClientRect().bottom <= innerHeight"), 'the options do not fit on one screen'
    seen = set()
    for x in tiles: ad.locator('main section a').filter(has_text=re.compile(re.escape(x) + '$')).click(); expect(ad.locator('main h1').first).to_be_visible(); seen.add(ad.url); ad.get_by_role('link', name='সব অপশন').click(); expect(ad.locator('main section a')).to_have_count(16)
    assert len(seen) == 16, seen
    ad.locator('main section a').filter(has_text='সেলার').click(); shot(ad, '28a-sellers-phone'); ad.go_back(); ad.locator('main section a').filter(has_text='গ্রাম ও বাজার').click(); shot(ad, '28b-places-phone')
    ad.set_viewport_size({'width': 320, 'height': 640}); ad.get_by_role('link', name='সব অপশন').click(); shot(ad, '28c-small-phone', True); assert ad.evaluate('document.documentElement.scrollWidth <= innerWidth')
    # settings, history, dark, PIN, logout and login
    ri.goto(BASE + '/#/history'); expect(ri.get_by_text('আজকের ভাড়া')).to_be_visible(); shot(ri, '29-rider-money'); cu.goto(BASE + '/#/orders'); shot(cu, '30-orders'); cu.goto(BASE + '/#/me'); cu.get_by_role('button', name='অন্ধকার').click(); shot(cu, '31-me-dark', True); cu.goto(BASE + '/#/'); cu.wait_for_timeout(1500); shot(cu, '32-home-dark'); cu.goto(BASE + '/#/news'); shot(cu, '33-news-dark')
    cu.goto(BASE + '/#/me'); cu.get_by_role('button', name='PIN বদলান').click(); cu.get_by_label('পুরোনো PIN').fill(PIN); cu.get_by_label('নতুন PIN', exact=True).fill(PIN[::-1]); cu.get_by_label('নতুন PIN আবার').fill(PIN[::-1]); cu.get_by_role('dialog').get_by_role('button', name='PIN বদলান').click(); expect(cu.get_by_text('PIN বদল হয়েছে')).to_be_visible()
    cu.get_by_role('button', name='লগআউট').click(); cu.get_by_role('dialog').get_by_role('button', name='লগআউট').click(); expect(cu.get_by_role('link', name='লগইন করুন').first).to_be_visible(timeout=20000); cu.goto(BASE + '/#/login'); shot(cu, '34-login-dark'); cu.get_by_label('মোবাইল নম্বর').fill(T + '2'); cu.get_by_label('৬ সংখ্যার PIN').fill(PIN[::-1]); cu.get_by_role('button', name='লগইন করুন').click(); expect(cu.get_by_text('সালমা খাতুন')).to_be_visible()
    # the admin app: table, Excel file, profile, map, versions
    ad.set_viewport_size({'width': 1440, 'height': 860}); ad.get_by_role('link', name='সবার তালিকা').click(); expect(ad.get_by_role('cell', name=SHOP).first).to_be_visible(); shot(ad, '60-directory'); ad.get_by_role('button', name='মোট বিক্রি', exact=True).click(); expect(ad.get_by_role('columnheader', name='মোট বিক্রি')).to_have_attribute('aria-sort', 'descending')
    import openpyxl
    with ad.expect_download() as dl: ad.get_by_role('button', name='Excel').click()
    dl.value.save_as('/tmp/list.xlsx'); w = openpyxl.load_workbook('/tmp/list.xlsx').active; r = [c.value for c in w[2]]; print('excel', [c.value for c in w[1]], r); assert r[0] == SHOP and r[2] == T + '4' and isinstance(r[7], int) and r[7] == 332, r
    with ad.expect_download() as dl: ad.get_by_role('button', name='CSV').click()
    dl.value.save_as('/tmp/list.csv'); assert SHOP in open('/tmp/list.csv', encoding='utf-8-sig').read()
    ad.get_by_role('button', name='রাইডার', exact=True).click(); expect(ad.get_by_role('cell', name='৬৬৬৬৬৬৬৬১১')).to_be_visible(); shot(ad, '61-riders'); ad.get_by_role('button', name='কাস্টমার', exact=True).click(); ad.get_by_label('তালিকায় খুঁজুন').fill('সালমা'); expect(ad.locator('tbody tr')).to_have_count(1); ad.locator('tbody tr').click(); expect(ad.get_by_role('heading', name='অর্ডারের ইতিহাস')).to_be_visible(); shot(ad, '62-profile'); ad.keyboard.press('Escape')
    ad.set_viewport_size({'width': 390, 'height': 844}); ad.reload(); expect(ad.get_by_text(SHOP).first).to_be_visible(); shot(ad, '63-directory-phone'); ad.get_by_role('button', name='টেবিল').click(); shot(ad, '63b-table-phone'); ad.set_viewport_size({'width': 1440, 'height': 860})
    ad.get_by_role('link', name='লাইভ ম্যাপ').click(); ad.wait_for_timeout(3000); expect(ad.locator('.leaflet-marker-icon').first).to_be_visible(); shot(ad, '64-map')
    ad.get_by_role('link', name='অ্যাপের ভার্সন').click(); ad.get_by_label('নম্বর (code)').fill('99'); ad.get_by_label('ভার্সন', exact=True).fill('9.9.9'); ad.get_by_label('কী কী বদলেছে').fill('নতুন জিনিস'); open('/tmp/x.apk', 'wb').write(b'PK test'); ad.locator('input[type=file]').set_input_files('/tmp/x.apk'); expect(ad.get_by_label('ডাউনলোড লিংক')).to_have_value(re.compile('releases/main-99'), timeout=20000); ad.get_by_label('ডাউনলোড লিংক').fill('https://example.com/Sodai.apk'); ad.get_by_role('button', name='সবাইকে জানান', exact=True).click(); ad.get_by_role('button', name='জানান', exact=True).click(); expect(ad.get_by_text('Sodai অ্যাপ ৯.৯.৯')).to_be_visible(); shot(ad, '65-versions', True)
    ad.get_by_label('কোন অ্যাপ').select_option('admin'); ad.get_by_label('নম্বর (code)').fill('98'); ad.get_by_label('ভার্সন', exact=True).fill('9.9.8'); ad.get_by_label('ডাউনলোড লিংক').fill('https://example.com/Admin.apk'); ad.get_by_role('button', name='সবাইকে জানান', exact=True).click(); ad.get_by_role('button', name='জানান', exact=True).click(); expect(ad.get_by_text(re.compile('^অ্যাডমিন অ্যাপ.*৯.৯.৮')).first).to_be_visible()
    cu.goto(BASE + '/#/me'); cu.get_by_role('button', name='আপডেট দেখুন').click(); expect(cu.get_by_text('নতুন ভার্সন ৯.৯.৯')).to_be_visible(); shot(cu, '66-update', True)
    # everybody in his own app
    x = person('wrong', 24.08, 89.63); x.goto(BASE + '/#/login'); x.get_by_label('মোবাইল নম্বর').fill('01900000001'); x.get_by_label('৬ সংখ্যার PIN').fill(PIN); x.get_by_role('button', name='লগইন করুন').click(); expect(x.get_by_role('heading', name='এটা অ্যাডমিনের অ্যাকাউন্ট')).to_be_visible(timeout=20000); shot(x, '67-wrong-app'); x.goto(ADMIN); x.get_by_label('মোবাইল নম্বর').fill(T + '4'); x.get_by_label('৬ সংখ্যার PIN').fill(PIN); x.get_by_role('button', name='লগইন করুন').click(); expect(x.get_by_role('heading', name='এটা অ্যাডমিনের অ্যাকাউন্ট না')).to_be_visible(timeout=20000)
    # the website, on a computer and on a phone
    we = person('web', 24.09, 89.64, 1366, 820, at=WEB); expect(we.get_by_role('link', name='Android অ্যাপ নামান')).to_be_visible(); shot(we, '70-web', True); we.goto(WEB + '/#/login'); we.get_by_label('মোবাইল নম্বর').fill(T + '2'); we.get_by_label('৬ সংখ্যার PIN').fill(PIN[::-1]); we.get_by_role('button', name='লগইন করুন').click(); expect(we.get_by_text('সালমা খাতুন')).to_be_visible(timeout=20000); we.get_by_role('button', name=re.compile('ঝুড়িতে নিন')).first.click(); we.get_by_role('link', name=re.compile('ঝুড়ি দেখুন')).click(); we.wait_for_timeout(1500); shot(we, '71-web-cart', True); we.get_by_role('button', name='অর্ডার করুন').click(); expect(we.get_by_text('দোকান সাড়া দেওয়ার সময়')).to_be_visible(); shot(we, '72-web-order')
    # voice and guide: a new customer is led to the first order
    gu = person('guide', 24.09, 89.64); gu.goto(BASE + '/#/join/customer'); gu.get_by_label('আপনার নাম').fill('নতুন মানুষ'); gu.get_by_label('মোবাইল নম্বর').fill(T + '7'); pick(gu, 'আপনার গ্রাম বা এলাকা', ('sanila', 'সানিলা')); gu.get_by_label('পুরো ঠিকানা').fill('রাস্তার পাশে'); pins(gu); gu.get_by_role('button', name='অ্যাকাউন্ট খুলুন').click()
    expect(gu.get_by_text('পণ্য কিনতে এখানে চাপুন')).to_be_visible(); gu.wait_for_timeout(2500); shot(gu, '50-guide'); gu.get_by_role('button', name=re.compile('ঝুড়িতে নিন')).first.click(); expect(gu.get_by_text('এবার এখানে চেপে ঝুড়ি খুলুন')).to_be_visible(); shot(gu, '51-guide-basket'); gu.get_by_role('link', name=re.compile('ঝুড়ি দেখুন')).click(); expect(gu.get_by_text('ম্যাপে বাড়ির জায়গা দেখিয়ে দিন')).to_be_visible(); gu.get_by_role('button', name='পরেরটা').click(); expect(gu.get_by_text('সব ঠিক থাকলে এখানে চেপে')).to_be_visible(); gu.wait_for_timeout(600); shot(gu, '52-guide-order'); gu.get_by_role('button', name='গাইড বন্ধ করুন').click(); expect(gu.get_by_text('সব ঠিক থাকলে')).to_have_count(0)
    gu.goto(BASE + '/#/me'); gu.get_by_role('switch', name='বাংলায় বলে জানাবে').click(); expect(gu.get_by_text('এই ফোনে বাংলা কণ্ঠ নেই')).to_be_visible(); shot(gu, '53-settings', True); expect(gu.get_by_role('switch', name='ধাপে ধাপে শেখাবে')).to_have_attribute('aria-checked', 'false')
    wide = [n for n, g in (('customer', cu), ('seller', se), ('rider', ri), ('admin', ad), ('guide', gu), ('web', we)) if g.evaluate('document.documentElement.scrollWidth > innerWidth')]
    print('sideways scroll:', wide); print('console errors:', errors); print('UI PASSED')
