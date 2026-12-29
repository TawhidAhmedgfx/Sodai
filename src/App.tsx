import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Bike, ClipboardList, House, Package, ReceiptText, ShoppingBasket, UserRound, Wallet } from 'lucide-react';
import { useApp } from './lib/app';
import { useCart } from './lib/cart';
import { bn } from './lib/format';
import { Bg, isApp, paintBars } from './lib/native';
import { Failed, Loading } from './ui/kit';
import { Guide } from './ui/guide';
import { Splash, useOpening } from './ui/brand';
import { Join, Login } from './pages/Auth';
import { CartPage, Home, MyOrders, ShopPage } from './pages/Customer';
import OrderPage from './pages/OrderPage';
import { SellerHome, SellerProducts, SellerWallet } from './pages/Seller';
import { RiderHistory, RiderHome } from './pages/Rider';
import { Me, News } from './pages/Me';
import { Chat } from './pages/Chat';
const Admin = lazy(() => import('./pages/admin/Admin'));

const tabs = {
  customer: [['/', 'বাজার', House], ['/orders', 'অর্ডার', ReceiptText], ['/cart', 'ঝুড়ি', ShoppingBasket], ['/me', 'আমি', UserRound]],
  seller: [['/', 'অর্ডার', ClipboardList], ['/products', 'পণ্য', Package], ['/wallet', 'ওয়ালেট', Wallet], ['/me', 'আমি', UserRound]],
  rider: [['/', 'ডাক', Bike], ['/history', 'হিসাব', ReceiptText], ['/me', 'আমি', UserRound]],
} as const;

function Shell({ children }: { children: ReactNode }) {
  const { me, settings } = useApp(), cart = useCart(), { pathname } = useLocation();
  const role = me && me.role !== 'admin' ? me.role : 'customer';
  const n = (to: string) => (to === '/cart' ? cart.items.length : 0);
  return (
    <div className="mx-auto min-h-dvh max-w-xl px-4 pb-28">
      <UpdateBar />{children}
      {!pathname.includes('/chat/') && <nav data-nav aria-label="মেনু" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card safe-b"><div className="mx-auto flex max-w-xl">
        {tabs[role].filter(([to]) => to !== '/wallet' || settings.wallet_enabled).map(([to, label, Icon]) => <NavLink key={to} to={to} end data-guide={to === '/products' ? 'products' : undefined} className={({ isActive }) => `relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[.875rem] font-semibold ${isActive ? 'text-brand-ink' : 'text-muted'}`}>
          <Icon className="size-6" strokeWidth={pathname === to ? 2.5 : 2} />{label}
          {n(to) > 0 && <span className="absolute left-1/2 top-1 ml-1.5 min-w-5 rounded-full bg-brand-btn px-1 text-center text-xs font-bold leading-5 text-white">{bn(n(to))}</span>}
        </NavLink>)}
      </div></nav>}
    </div>
  );
}

/** Asks to install a newer APK when the admin has set one */
function UpdateBar() {
  const { settings: s } = useApp(); const [old, set] = useState(false);
  useEffect(() => { if (isApp && s.apk_url) Bg.info().then((i) => set(i.versionCode < s.apk_version)).catch(() => {}); }, [s.apk_version, s.apk_url]);
  return old && /^https:\/\//.test(s.apk_url) ? <a href={s.apk_url} target="_blank" rel="noreferrer" className="mt-2 block rounded-xl bg-brand-btn px-4 py-3 font-semibold text-white safe-t">নতুন ভার্সন এসেছে। এখানে চেপে আপডেট করুন</a> : null;
}

export default function App() {
  const { ready, error, me, reload, prefs, settings } = useApp(), { pathname } = useLocation(), go = useNavigate();
  // A tap on a phone notification opens its order
  useEffect(() => { if (!isApp) return; const h = Bg.addListener('open', (d) => go(d.path)); return () => { h.then((x) => x.remove()); }; }, [go]);
  const opened = useOpening();
  useEffect(paintBars, [pathname, ready, error, opened, me?.role, prefs.theme]);
  useEffect(() => { scrollTo(0, 0); }, [pathname]);
  if (error) return <div className="grid min-h-dvh place-items-center p-6"><Failed error={error} retry={reload} /></div>;
  if (!ready || !opened) return <Splash />;
  if (me?.role === 'admin') return <Suspense fallback={<Loading />}><Admin /></Suspense>;
  const own: Record<string, ReactNode> = !me || me.role === 'customer'
    ? { '/': <Home />, '/shop/:id': <ShopPage />, '/cart': <CartPage />, '/orders': <MyOrders /> }
    : me.role === 'seller' ? { '/': <SellerHome />, '/products': <SellerProducts />, ...(settings.wallet_enabled ? { '/wallet': <SellerWallet /> } : {}) }
    : { '/': <RiderHome />, '/history': <RiderHistory /> };
  if (!me && (pathname === '/login' || pathname.startsWith('/join'))) return <Routes><Route path="/login" element={<Login />} /><Route path="/join" element={<Join />} /><Route path="/join/:role" element={<Join />} /></Routes>;
  return (
    <Shell><Guide /><Routes>
      {Object.entries(own).map(([p, el]) => <Route key={p} path={p} element={el} />)}
      <Route path="/news" element={me ? <News /> : <Navigate to="/login" replace />} />
      <Route path="/me" element={<Me />} />
      <Route path="/order/:id/chat/:who" element={me ? <Chat key={pathname} /> : <Navigate to="/login" replace />} />
      <Route path="/order/:id" element={me ? <OrderPage /> : <Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes></Shell>
  );
}
