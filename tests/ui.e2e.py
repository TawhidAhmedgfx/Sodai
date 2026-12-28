"""Walks one real order through the app with four people at once. Uses test phones 01900000xxx.
Run: npx vite preview --port 4173 &  then  TEST_PIN=... TEST_ADMIN_PIN=... python3 tests/ui.e2e.py 11
The number makes fresh phones and names, so nothing has to be deleted between runs."""
import os, re, sys
from playwright.sync_api import sync_playwright, expect
from PIL import Image, ImageDraw
expect.set_options(timeout=15000)
BASE = 'http://localhost:4173'; PIN = os.environ['TEST_PIN']; N = sys.argv[1]; T = '01900000' + N; SHOP = f'করিম স্টোর {N}'; RID = f'রফিক মিয়া {N}'; errors = []
for n, c in (('rice', '#e9dfc4'), ('egg', '#d8a06a')):
    im = Image.new('RGB', (1400, 1000), c); d = ImageDraw.Draw(im)
    for i in range(0, 1400, 70): d.ellipse((i, 300 + i % 210, i + 120, 420 + i % 210), fill='#fff8e8', outline='#a98')
    im.save(f'/tmp/{n}.jpg')
with sync_playwright() as p:
    b = p.chromium.launch(proxy={'server': os.environ['HTTPS_PROXY'], 'bypass': 'localhost'} if os.environ.get('HTTPS_PROXY') else None)
    def person(name, lat, lng, w=390, h=844, dark=False):
        c = b.new_context(viewport={'width': w, 'height': h}, geolocation={'latitude': lat, 'longitude': lng}, permissions=['geolocation'], color_scheme='dark' if dark else 'light', device_scale_factor=2 if w < 500 else 1)
        g = c.new_page(); g.set_default_timeout(20000)
        g.on('console', lambda m: errors.append(f'{name}: {m.text}') if m.type == 'error' else None); g.on('pageerror', lambda e: errors.append(f'{name} PAGE: {e}'))
        g.goto(BASE); return g
    def shot(g, n, full=False): g.wait_for_timeout(500); g.screenshot(path=f'shots/{n}.png', full_page=full)
    def fill(g, **k):
        for l, v in k.items(): g.get_by_label(l.replace('_', ' '), exact=False).first.fill(v)
    def pins(g): g.get_by_label('৬ সংখ্যার PIN বানান').fill(PIN); g.get_by_label('PIN আবার লিখুন').fill(PIN)

    cu = person('customer', 24.0905, 89.642); expect(cu.get_by_role('heading', name='এলাকার বাজার')).to_be_visible(); shot(cu, '01-guest')
    ad = person('admin', 24.08, 89.63, 1280, 860); ad.goto(BASE + '/#/login'); ad.get_by_label('মোবাইল নম্বর').fill('01900000001'); ad.get_by_label('৬ সংখ্যার PIN').fill(os.environ['TEST_ADMIN_PIN']); ad.get_by_role('button', name='লগইন করুন').click()
    expect(ad.get_by_role('heading', name='আজ', exact=True)).to_be_visible()

    se = person('seller', 24.08, 89.63); se.goto(BASE + '/#/join'); shot(se, '02-join'); se.get_by_role('button', name='আমার দোকান আছে').click()
    se.get_by_label('দোকানের নাম').fill(SHOP); se.get_by_label('কী ধরনের দোকান').select_option(label='মুদিখানা'); se.get_by_label('আপনার নাম').fill('আব্দুল করিম'); se.get_by_label('মোবাইল নম্বর').fill(T + '4')
    se.get_by_label('দোকান কোন এলাকায়').select_option(label='বেড়া বাজার'); se.get_by_label('দোকানের ঠিকানা').fill('বাজার রোড'); se.get_by_label('NID নম্বর').fill('55555555' + N); se.get_by_role('button', name='দোকানে বসে লোকেশন দিন').click(); expect(se.get_by_text('দোকানের জায়গা ঠিক হয়েছে')).to_be_visible()
    pins(se); shot(se, '03-seller-form', True); se.get_by_role('button', name='আবেদন জমা দিন').click(); expect(se.get_by_role('heading', name='অনুমোদনের অপেক্ষায়')).to_be_visible(); shot(se, '04-seller-pending')

    ri = person('rider', 24.0815, 89.6315); ri.goto(BASE + '/#/join/rider'); ri.get_by_label('আপনার নাম').fill(RID); ri.get_by_label('মোবাইল নম্বর').fill(T + '5'); ri.get_by_label('আপনার বাড়ি কোন এলাকায়').select_option(label='বেড়া বাজার')
    ri.get_by_role('button', name='দক্ষিণ বনগ্রাম').click(); ri.get_by_role('button', name='বেড়া বাজার').click(); ri.get_by_label('NID নম্বর').fill('66666666' + N); pins(ri); ri.get_by_role('button', name='আবেদন জমা দিন').click(); expect(ri.get_by_role('heading', name='অনুমোদনের অপেক্ষায়')).to_be_visible()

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
    shot(se, '07-products'); se.get_by_role('link', name='অর্ডার').click(); se.get_by_role('switch', name='দোকান খোলা').click(); expect(se.get_by_text('খোলা', exact=True)).to_be_visible(); shot(se, '08-seller-open')
    ri.reload(); ri.get_by_role('switch').click(); expect(ri.get_by_role('heading', name='অনলাইন আছেন')).to_be_visible(); shot(ri, '09-rider-wait')

    # customer: browse as guest, basket, sign up, order
    cu.reload(); cu.get_by_label('পণ্য খুঁজুন').fill('chal'); cu.wait_for_timeout(1200); expect(cu.get_by_text(f'ফার্মের ডিম {N}')).to_be_hidden(); cu.get_by_role('button', name=f'মিনিকেট চাল {N} ঝুড়িতে নিন').click(); cu.get_by_label('পণ্য খুঁজুন').fill('')
    cu.get_by_role('button', name=f'ফার্মের ডিম {N} ঝুড়িতে নিন').click(); cu.get_by_label('বাড়ান').first.click(); shot(cu, '10-home'); cu.get_by_role('link', name=re.compile('ঝুড়ি দেখুন')).click(); shot(cu, '11-cart-guest')
    cu.get_by_role('link', name='অ্যাকাউন্ট খুলুন').click(); cu.get_by_label('আপনার নাম').fill('সালমা খাতুন'); cu.get_by_label('মোবাইল নম্বর').fill(T + '2'); cu.get_by_label('আপনার এলাকা').select_option(label='দক্ষিণ বনগ্রাম'); cu.get_by_label('পুরো ঠিকানা').fill('প্রাইমারি স্কুলের পাশে'); pins(cu); cu.get_by_role('button', name='অ্যাকাউন্ট খুলুন').click()
    expect(cu.get_by_text('কী লাগবে আজ?')).to_be_visible(); cu.get_by_role('link', name=re.compile('ঝুড়ি দেখুন')).click(); cu.get_by_role('button', name='এখন যেখানে আছি, সেখানে আনুন').click(); expect(cu.get_by_text('লোকেশন যোগ হয়েছে')).to_be_visible(); cu.wait_for_timeout(1500); shot(cu, '12-cart', True)
    cu.get_by_role('button', name='অর্ডার করুন').click(); expect(cu.get_by_text('দোকান সাড়া দেওয়ার সময়')).to_be_visible(); shot(cu, '13-placed')

    # seller hears about it by itself
    expect(se.get_by_role('link', name=re.compile('নতুন অর্ডার'))).to_be_visible(timeout=30000); shot(se, '14-new-order'); se.get_by_role('link', name=re.compile('নতুন অর্ডার')).click(); shot(se, '15-accept'); se.get_by_role('button', name='গ্রহণ করুন', exact=True).click(); se.get_by_role('button', name='প্যাকিং শেষ, রেডি').click()
    se.get_by_role('button', name='নিজে একজন বাছুন').click(); expect(se.get_by_role('dialog').get_by_text(RID)).to_be_visible(); se.wait_for_timeout(2500); shot(se, '16-riders'); se.keyboard.press('Escape'); se.get_by_role('button', name='কাছের রাইডার ডাকুন').click()
    expect(ri.get_by_role('button', name='আমি যাব')).to_be_visible(timeout=30000); shot(ri, '17-offer'); ri.get_by_role('button', name='আমি যাব').click(); ri.get_by_role('link', name=re.compile(SHOP)).click(); shot(ri, '18-rider-job', True)
    ri.get_by_role('button', name='পণ্য বুঝে পেয়েছি').click(); se.get_by_role('button', name='রাইডারকে পণ্য দিয়েছি').click()
    expect(cu.get_by_text('জিনিস বুঝে পেয়ে রাইডারকে এই কোড বলুন')).to_be_visible(timeout=30000); expect(cu.get_by_text(RID).first).to_be_visible(); cu.wait_for_timeout(9000); shot(cu, '19-tracking', True)
    code = cu.locator('b.text-5xl').inner_text()
    f = ri.get_by_label('কাস্টমারের ৪ সংখ্যার কোড'); f.fill('0000' if code != '০০০০' else '1111'); ri.get_by_role('button', name='পৌঁছে দিয়েছি').click(); expect(ri.get_by_text('কোড মেলেনি')).to_be_visible(); f.fill(code); shot(ri, '20-code'); ri.get_by_role('button', name='পৌঁছে দিয়েছি').click(); expect(ri.get_by_text(re.compile('দোকানকে ৳.* দিন'))).to_be_visible()
    se.get_by_role('button', name=re.compile('রাইডারের কাছ থেকে')).click(); se.get_by_role('button', name='পেয়েছি', exact=True).click(); expect(se.get_by_text('দোকান টাকা পেয়েছে')).to_be_visible()
    expect(cu.get_by_role('button', name='আবার অর্ডার করুন')).to_be_visible(timeout=30000); shot(cu, '21-done', True); cu.get_by_role('button', name='আবার অর্ডার করুন').click(); expect(cu.get_by_role('heading', name='ঝুড়ি')).to_be_visible()

    # wallet: admin sets the bKash number, seller asks, admin adds
    ad.get_by_role('link', name='নিয়ম').click(); ad.get_by_label('টাকা নেওয়ার বিকাশ নম্বর').fill('01900000099'); shot(ad, '22-admin-rules', True); ad.get_by_role('button', name='সেভ করুন').click(); expect(ad.get_by_text('নিয়ম সেভ হয়েছে')).to_be_visible()
    se.reload(); se.get_by_role('link', name='ওয়ালেট').click(); se.get_by_label('কত টাকা').fill('২০০'); se.get_by_label('TrxID').fill('9ab8cd7e' + N); shot(se, '23-wallet', True); se.get_by_role('button', name='অনুরোধ পাঠান').click(); expect(se.get_by_text('দেখা হচ্ছে')).to_be_visible()
    ad.get_by_role('link', name=re.compile('^টাকা')).click(); ad.get_by_role('button', name='যোগ করুন', exact=True).click(); ad.get_by_role('button', name='মিলেছে, যোগ করুন').click(); expect(ad.get_by_text('টাকা যোগ হয়েছে')).to_be_visible(); expect(se.get_by_text('৳১৯৭').first).to_be_visible(timeout=30000)
    ad.get_by_role('link', name=re.compile('^আজ')).click(); ad.wait_for_timeout(1500); shot(ad, '24-admin-today'); ad.get_by_role('link', name=re.compile('^অর্ডার')).first.click(); ad.get_by_role('button', name='পৌঁছেছে').click(); shot(ad, '25-admin-orders')
    ad.get_by_role('link', name='এলাকা ও ধরন').click(); shot(ad, '26-admin-places'); ad.get_by_role('link', name='রেকর্ড').click(); expect(ad.get_by_text('অনুমোদন').first).to_be_visible(); shot(ad, '27-admin-log')
    ad.set_viewport_size({'width': 390, 'height': 844}); ad.get_by_role('link', name=re.compile('^সেলার')).first.click(); shot(ad, '28-admin-phone')
    ad.set_viewport_size({'width': 1280, 'height': 860}); ad.get_by_role('link', name='নিয়ম').click(); ad.get_by_label('টাকা নেওয়ার বিকাশ নম্বর').fill(''); ad.get_by_role('button', name='সেভ করুন').click(); expect(ad.get_by_text('নিয়ম সেভ হয়েছে')).to_be_visible()
    # settings, history, dark, PIN, logout and login
    ri.goto(BASE + '/#/history'); expect(ri.get_by_text('আজকের ভাড়া')).to_be_visible(); shot(ri, '29-rider-money'); cu.goto(BASE + '/#/orders'); shot(cu, '30-orders'); cu.goto(BASE + '/#/me'); cu.get_by_role('button', name='অন্ধকার').click(); shot(cu, '31-me-dark', True); cu.goto(BASE + '/#/'); cu.wait_for_timeout(1500); shot(cu, '32-home-dark'); cu.goto(BASE + '/#/news'); shot(cu, '33-news-dark')
    cu.goto(BASE + '/#/me'); cu.get_by_role('button', name='PIN বদলান').click(); cu.get_by_label('পুরোনো PIN').fill(PIN); cu.get_by_label('নতুন PIN', exact=True).fill(PIN[::-1]); cu.get_by_label('নতুন PIN আবার').fill(PIN[::-1]); cu.get_by_role('dialog').get_by_role('button', name='PIN বদলান').click(); expect(cu.get_by_text('PIN বদল হয়েছে')).to_be_visible()
    cu.get_by_role('button', name='লগআউট').click(); cu.get_by_role('dialog').get_by_role('button', name='লগআউট').click(); expect(cu.get_by_role('link', name='লগইন করুন').first).to_be_visible(); cu.goto(BASE + '/#/login'); shot(cu, '34-login-dark'); cu.get_by_label('মোবাইল নম্বর').fill(T + '2'); cu.get_by_label('৬ সংখ্যার PIN').fill(PIN[::-1]); cu.get_by_role('button', name='লগইন করুন').click(); expect(cu.get_by_text('কী লাগবে আজ?')).to_be_visible()
    wide = [n for n, g in (('customer', cu), ('seller', se), ('rider', ri), ('admin', ad)) if g.evaluate('document.documentElement.scrollWidth > innerWidth')]
    print('sideways scroll:', wide); print('console errors:', errors); print('UI PASSED')
