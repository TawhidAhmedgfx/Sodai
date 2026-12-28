import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Bike, ClipboardList, House, Package, ReceiptText, ShoppingBasket, UserRound, Wallet } from 'lucide-react';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { useApp } from './lib/app';
import { useCart } from './lib/cart';
import { bn } from './lib/format';
import { Bg, isApp } from './lib/native';
import { Failed, Loading } from './ui/kit';
import { Logo } from './ui/art';
import { Join, Login } from './pages/Auth';
import { CartPage, Home, MyOrders, ShopPage } from './pages/Customer';
import OrderPage from './pages/OrderPage';
import { SellerHome, SellerProducts, SellerWallet } from './pages/Seller';
import { RiderHistory, RiderHome } from './pages/Rider';
import { Me, News } from './pages/Me';
const Admin = lazy(() => import('./pages/admin/Admin'));

const tabs = {
  customer: [['/', 'বাজার', House], ['/orders', 'অর্ডার', ReceiptText], ['/cart', 'ঝুড়ি', ShoppingBasket], ['/news', 'খবর', Bell], ['/me', 'আমি', UserRound]],
  seller: [['/', 'অর্ডার', ClipboardList], ['/products', 'পণ্য', Package], ['/wallet', 'ওয়ালেট', Wallet], ['/news', 'খবর', Bell], ['/me', 'আমি', UserRound]],
  rider: [['/', 'ডাক', Bike], ['/history', 'হিসাব', ReceiptText], ['/news', 'খবর', Bell], ['/me', 'আমি', UserRound]],
} as const;

function Shell({ children }: { children: ReactNode }) {
  const { me, unread } = useApp(), cart = useCart(), { pathname } = useLocation();
  const role = me && me.role !== 'admin' ? me.role : 'customer';
  const n = (to: string) => (to === '/news' ? unread : to === '/cart' ? cart.items.length : 0);
  return (
    <div className="mx-auto min-h-dvh max-w-xl px-4 pb-28">
      <UpdateBar />{children}
      <nav aria-label="মেনু" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card safe-b"><div className="mx-auto flex max-w-xl">
        {tabs[role].map(([to, label, Icon]) => <NavLink key={to} to={to} end className={({ isActive }) => `relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[.875rem] font-semibold ${isActive ? 'text-nil-ink' : 'text-muted'}`}>
          <Icon className="size-6" strokeWidth={pathname === to ? 2.5 : 2} />{label}
          {n(to) > 0 && <span className="absolute left-1/2 top-1 ml-1.5 min-w-5 rounded-full bg-holud px-1 text-center text-xs font-bold leading-5 text-[#191b3d]">{bn(n(to))}</span>}
        </NavLink>)}
      </div></nav>
    </div>
  );
}

/** Asks to install a newer APK when the admin has set one */
function UpdateBar() {
  const { settings: s } = useApp(); const [old, set] = useState(false);
  useEffect(() => { if (isApp && s.apk_url) Bg.info().then((i) => set(i.versionCode < s.apk_version)).catch(() => {}); }, [s.apk_version, s.apk_url]);
  return old && /^https:\/\//.test(s.apk_url) ? <a href={s.apk_url} target="_blank" rel="noreferrer" className="mt-2 block rounded-xl bg-holud px-4 py-3 font-semibold text-[#191b3d] safe-t">নতুন ভার্সন এসেছে। এখানে চেপে আপডেট করুন</a> : null;
}

export default function App() {
  const { ready, error, me, reload, prefs } = useApp(), { pathname } = useLocation(), go = useNavigate();
  // A tap on a phone notification opens its order
  useEffect(() => { if (!isApp) return; const h = Bg.addListener('open', (d) => go(d.path)); return () => { h.then((x) => x.remove()); }; }, [go]);
  // Light status bar icons on the blue screens and in the dark theme
  const blue = !ready || me?.role === 'admin' || pathname === '/login' || (pathname === '/' && (!me || me.role === 'customer'));
  useEffect(() => {
    if (!isApp) return;
    // No inset means the page stays below the status bar, and the strip there is always blue
    const below = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-area-inset-top') || '0') === 0;
    SystemBars.setStyle({ style: below || blue || document.documentElement.classList.contains('dark') ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
  }, [blue, prefs.theme]);
  useEffect(() => { scrollTo(0, 0); }, [pathname]);
  if (error) return <div className="grid min-h-dvh place-items-center p-6"><Failed error={error} retry={reload} /></div>;
  if (!ready) return <div className="grid min-h-dvh place-items-center bg-[#23279a] text-[#ffc52e]"><div className="text-center"><Logo className="mx-auto size-24" /><Loading /></div></div>;
  if (me?.role === 'admin') return <Suspense fallback={<Loading />}><Admin /></Suspense>;
  const own: Record<string, ReactNode> = !me || me.role === 'customer'
    ? { '/': <Home />, '/shop/:id': <ShopPage />, '/cart': <CartPage />, '/orders': <MyOrders /> }
    : me.role === 'seller' ? { '/': <SellerHome />, '/products': <SellerProducts />, '/wallet': <SellerWallet /> }
    : { '/': <RiderHome />, '/history': <RiderHistory /> };
  if (!me && (pathname === '/login' || pathname.startsWith('/join'))) return <Routes><Route path="/login" element={<Login />} /><Route path="/join" element={<Join />} /><Route path="/join/:role" element={<Join />} /></Routes>;
  return (
    <Shell><Routes>
      {Object.entries(own).map(([p, el]) => <Route key={p} path={p} element={el} />)}
      <Route path="/news" element={me ? <News /> : <Navigate to="/login" replace />} />
      <Route path="/me" element={<Me />} />
      <Route path="/order/:id" element={me ? <OrderPage /> : <Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes></Shell>
  );
}
