import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Bike, ClipboardList, House, Package, ReceiptText, ShoppingBasket, UserRound, Wallet } from 'lucide-react';
import { useApp } from './lib/app';
import { useCart } from './lib/cart';
import { bn } from './lib/format';
import { Bg, isApp, paintBars } from './lib/native';
import { Failed, Loading } from './ui/kit';
import { Guide } from './ui/guide';
import { Bag, Splash, useOpening } from './ui/brand';
import { UpdateBar, UpdateWall } from './ui/update';
import { isAdminApp, isWeb } from './lib/what';
import { opened as pagesOpened } from './lib/update';
import { AdminLogin, Join, Login, WrongApp } from './pages/Auth';
import { CartPage, Home, MyOrders, ShopPage } from './pages/Customer';
import OrderPage from './pages/OrderPage';
import { SellerHome, SellerProducts, SellerWallet } from './pages/Seller';
import { RiderHistory, RiderHome } from './pages/Rider';
import { Me, News } from './pages/Me';
import { Chat } from './pages/Chat';
const Admin = __APP__ === 'admin' ? lazy(() => import('./pages/admin/Admin')) : null; // the other builds do not even contain it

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
    <div className={`mx-auto min-h-dvh px-4 pb-28 ${isWeb ? `lg:pb-10 lg:pt-20 ${pathname === '/' || pathname.startsWith('/shop/') ? 'max-w-xl lg:max-w-6xl' : 'max-w-xl lg:max-w-2xl'}` : 'max-w-xl'}`}>
      {pathname === '/' && <UpdateBar />}{children}
      {!pathname.includes('/chat/') && <nav data-nav aria-label="মেনু" className={`fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card safe-b ${isWeb ? 'lg:bottom-auto lg:top-0 lg:border-b lg:border-t-0' : ''}`}><div className={`mx-auto flex max-w-xl ${isWeb ? 'lg:max-w-6xl lg:items-center lg:px-4' : ''}`}>
        {isWeb && <Link to="/" className="mr-auto hidden items-center gap-2 text-xl font-bold lg:flex"><span className="grid size-10 place-items-center rounded-xl bg-brand"><Bag className="w-6" /></span>Sodai</Link>}
        {tabs[role].filter(([to]) => to !== '/wallet' || settings.wallet_enabled).map(([to, label, Icon]) => <NavLink key={to} to={to} end data-guide={to === '/products' ? 'products' : undefined} className={({ isActive }) => `relative flex flex-1 flex-col items-center gap-0.5 py-2 text-[.875rem] font-semibold ${isWeb ? 'lg:flex-none lg:flex-row lg:gap-2 lg:px-4 lg:py-4 lg:text-base ' : ''}${isActive ? 'text-brand-ink' : 'text-muted'}`}>
          <Icon className="size-6" strokeWidth={pathname === to ? 2.5 : 2} />{label}
          {n(to) > 0 && <span className="absolute left-1/2 top-1 ml-1.5 min-w-5 rounded-full bg-brand-btn px-1 text-center text-xs font-bold leading-5 text-white">{bn(n(to))}</span>}
        </NavLink>)}
      </div></nav>}
    </div>
  );
}

export default function App() {
  const { ready, error, me, reload, prefs, settings } = useApp(), { pathname } = useLocation(), go = useNavigate();
  // A tap on a phone notification opens its order
  useEffect(() => { if (!isApp) return; const h = Bg.addListener('open', (d) => go(d.path)); return () => { h.then((x) => x.remove()); }; }, [go]);
  useEffect(pagesOpened, []);
  const opened = useOpening();
  useEffect(paintBars, [pathname, ready, error, opened, me?.role, prefs.theme]);
  useEffect(() => { scrollTo(0, 0); }, [pathname]);
  if (error) return <div className="grid min-h-dvh place-items-center p-6"><Failed error={error} retry={reload} /></div>;
  if (!ready || !opened) return <Splash />;
  if (isAdminApp) return <UpdateWall>{!me ? <Routes><Route path="/join/admin" element={<Join only="admin" />} /><Route path="*" element={<AdminLogin />} /></Routes> : me.role !== 'admin' ? <WrongApp /> : <Suspense fallback={<Loading />}>{Admin && <Admin />}</Suspense>}</UpdateWall>;
  if (me && (me.role === 'admin' || (isWeb && me.role !== 'customer'))) return <WrongApp />;
  const own: Record<string, ReactNode> = !me || me.role === 'customer'
    ? { '/': <Home />, '/shop/:id': <ShopPage />, '/cart': <CartPage />, '/orders': <MyOrders /> }
    : me.role === 'seller' ? { '/': <SellerHome />, '/products': <SellerProducts />, ...(settings.wallet_enabled ? { '/wallet': <SellerWallet /> } : {}) }
    : { '/': <RiderHome />, '/history': <RiderHistory /> };
  if (!me && (pathname === '/login' || pathname.startsWith('/join'))) return <Routes><Route path="/login" element={<Login />} /><Route path="/join" element={<Join />} /><Route path="/join/:role" element={<Join />} /></Routes>;
  return (
    <UpdateWall><Shell><Guide /><Routes>
      {Object.entries(own).map(([p, el]) => <Route key={p} path={p} element={el} />)}
      <Route path="/news" element={me ? <News /> : <Navigate to="/login" replace />} />
      <Route path="/me" element={<Me />} />
      <Route path="/order/:id/chat/:who" element={me ? <Chat key={pathname} /> : <Navigate to="/login" replace />} />
      <Route path="/order/:id" element={me ? <OrderPage /> : <Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes></Shell></UpdateWall>
  );
}
