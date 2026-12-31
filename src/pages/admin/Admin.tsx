import { isEn } from '../../lang';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { Bell, Bike, Boxes, ChartNoAxesColumn, ClipboardList, History, LayoutGrid, Map as MapI, PackageCheck, Radar, Settings2, Sheet, Store, Tags, UserRound, UsersRound, Wallet } from 'lucide-react';
import { rpc } from '../../lib/api';
import { useApp, useData } from '../../lib/app';
import { bn, tk } from '../../lib/format';
import { Failed, Head, Loading } from '../../ui/kit';
import { Bag } from '../../ui/brand';
import { UpdateBar } from '../../ui/update';
import OrderPage from '../OrderPage';
import { Me, News } from '../Me';
import { Users } from './Users';
import { AdminOrders, Log, Products, Topups } from './Lists';
import { AppSettings, Categories } from './Setup';
import { Places } from './Places';
import { Directory } from './Directory';
import { LiveMap } from './LiveMap';
import { Releases } from './Releases';

interface Stats { [k: string]: number | { day: string; orders: number }[]; days: { day: string; orders: number }[] }
const menu = [['/', 'আজ', ChartNoAxesColumn, ''], ['/orders', 'অর্ডার', ClipboardList, 'late'], ['/map', 'লাইভ ম্যাপ', Radar, ''], ['/directory', 'সবার তালিকা', Sheet, ''], ['/sellers', 'সেলার', Store, 'pending_sellers'], ['/riders', 'রাইডার', Bike, 'pending_riders'], ['/customers', 'কাস্টমার', UsersRound, ''], ['/products', 'পণ্য', Boxes, 'pending_products'], ['/topups', 'টাকা', Wallet, 'pending_topups'], ['/places', 'গ্রাম ও বাজার', MapI, ''], ['/categories', 'ধরন', Tags, ''], ['/settings', 'নিয়ম', Settings2, ''], ['/releases', 'অ্যাপের ভার্সন', PackageCheck, ''], ['/log', 'রেকর্ড', History, ''], ['/news', 'খবর', Bell, 'unread'], ['/me', 'আমি', UserRound, '']] as const;

/** On a phone every option is on the first page, in four groups */
const groups = [['অর্ডার ও হিসাব', ['/today', '/orders', '/map', '/news']], ['মানুষ', ['/sellers', '/riders', '/customers', '/directory']], ['দোকানের জিনিস', ['/products', '/categories', '/places', '/topups']], ['অ্যাপ', ['/settings', '/releases', '/log', '/me']]] as const;

export default function Admin() {
  const { pathname } = useLocation(), wide = ['/map', '/directory'].includes(pathname);
  const { unread, settings } = useApp(), s = useData(() => rpc<Stats>('admin_stats'), [], 30000);
  const home = pathname === '/', shown = menu.filter(([to]) => to !== '/topups' || settings.wallet_enabled);
  const n = (k: string) => (k === 'unread' ? unread : k ? Number(s.data?.[k] ?? 0) : 0);
  const today = s.data ? <Today s={s.data} /> : s.error ? <Failed error={s.error} retry={s.reload} /> : <Loading />;
  return (
    <div className="lg:flex">
      <nav aria-label="অ্যাডমিন মেনু" className="sticky top-0 border-r border-line bg-card text-ink max-lg:hidden lg:h-dvh lg:w-60 lg:shrink-0 lg:overflow-y-auto">
        <div className="flex items-center gap-3 px-4 py-5"><span className="grid size-10 place-items-center rounded-xl bg-brand"><Bag className="w-6" /></span><b className="text-lg">Sodai অ্যাডমিন</b></div>
        <div className="flex flex-col gap-1 p-2 lg:px-3">{shown.map(([to, t, Icon, k]) => <NavLink key={to} to={to} end className={({ isActive }) => `flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 font-medium ${isActive ? 'bg-brand-btn text-white' : 'text-muted'}`}><Icon className="size-5" />{t}{n(k) > 0 && <Count n={n(k)} className="ml-auto" />}</NavLink>)}</div>
      </nav>
      <div data-bar className="sticky top-0 z-30 flex min-h-15 items-center gap-3 border-b border-line bg-card px-4 text-ink safe-t lg:hidden">
        {home ? <><span className="grid size-10 place-items-center rounded-xl bg-brand"><Bag className="w-6" /></span><b className="flex-1 text-lg">Sodai অ্যাডমিন</b></>
          : <><Link to="/" className="btn btn-line btn-sm"><LayoutGrid className="size-5 text-brand-ink" />সব অপশন</Link><span className="flex-1" /></>}
        <Link to="/news" aria-label={unread ? `খবর, নতুন ${bn(unread)}টি` : 'খবর'} className="relative -mr-2 grid size-11 place-items-center rounded-full"><Bell className="size-6" />{unread > 0 && <Count n={unread} className="absolute -right-0.5 -top-0.5" />}</Link>
      </div>
      <main className={`mx-auto w-full min-w-0 px-4 ${wide ? '' : 'max-w-4xl'} pb-16 [&_header]:static`}><Routes>
        <Route path="/" element={<><div className="lg:hidden"><Home s={s.data} n={n} shown={shown} /></div><div className="max-lg:hidden">{today}</div></>} /><Route path="/today" element={today} />
        <Route path="/orders" element={<AdminOrders />} /><Route path="/order/:id" element={<OrderPage />} />
        <Route path="/sellers" element={<Users key="s" role="seller" />} /><Route path="/riders" element={<Users key="r" role="rider" />} /><Route path="/customers" element={<Users key="c" role="customer" />} />
        <Route path="/products" element={<Products />} /><Route path="/topups" element={<Topups />} /><Route path="/places" element={<Places />} /><Route path="/categories" element={<Categories />} /><Route path="/settings" element={<AppSettings />} /><Route path="/map" element={<LiveMap />} /><Route path="/directory" element={<Directory />} /><Route path="/releases" element={<Releases />} /><Route path="/log" element={<Log />} />
        <Route path="/news" element={<News />} /><Route path="/me" element={<Me admin />} /><Route path="*" element={<Navigate to="/" replace />} />
      </Routes></main>
    </div>
  );
}

const Count = ({ n, className }: { n: number; className: string }) => <span className={`min-w-6 rounded-full bg-[#c62828] px-1.5 text-center text-sm font-bold text-white ${className}`}>{bn(n)}</span>;

/** The phone's first page works even before the numbers arrive */
function Home({ s, n, shown }: { s?: Stats; n: (k: string) => number; shown: (typeof menu)[number][] }) {
  const v = (k: string) => (s ? Number(s[k]) : null);
  return <><div className="pt-3 empty:hidden"><UpdateBar /></div>
    <Link to="/today" className="card mt-4 grid grid-cols-3 divide-x divide-line py-3 text-center">{([['আজ অর্ডার', v('today_orders'), bn], ['চলছে', v('running'), bn], ['আজ বিক্রি', v('today_sales'), tk]] as const).map(([t, x, f]) => <span key={t}><b className="block text-xl text-brand-ink">{x === null ? '–' : f(x)}</b><span className="text-sm text-muted">{t}</span></span>)}</Link>
    {groups.map(([title, list]) => <section key={title} aria-label={title} className="mt-5"><h2 className="mb-2 text-base text-muted">{title}</h2>
      <div className="grid grid-cols-4 gap-x-2 gap-y-4">{list.map((to) => shown.find((m) => m[0] === (to === '/today' ? '/' : to))).filter((m) => !!m).map(([to, t, Icon, k]) => <Link key={to} to={to === '/' ? '/today' : to} className="flex min-w-0 flex-col items-center gap-1.5 text-center active:opacity-70">
        <span className="relative grid size-15 place-items-center rounded-2xl border border-line bg-brand-soft text-brand-ink"><Icon className="size-7" strokeWidth={1.8} />{n(k) > 0 && <Count n={n(k)} className="absolute -right-2 -top-2" />}</span>
        <span className="text-sm font-medium leading-tight">{to === '/' ? 'হিসাব' : t}</span></Link>)}</div></section>)}</>;
}

function Today({ s }: { s: Stats }) {
  const { settings } = useApp();
  const v = (k: string) => Number(s[k]), max = Math.max(1, ...s.days.map((d) => d.orders));
  const todo = [['/sellers', 'সেলার অনুমোদন', 'pending_sellers'], ['/riders', 'রাইডার অনুমোদন', 'pending_riders'], ['/products', 'পণ্য দেখা', 'pending_products'], ...(settings.wallet_enabled ? [['/topups', 'টাকার অনুরোধ', 'pending_topups']] : []), ['/orders', 'দেরি হচ্ছে এমন অর্ডার', 'late']].filter(([, , k]) => v(k));
  const Fact = ({ a, b }: { a: string; b: string }) => <div className="flex items-baseline justify-between border-b border-line py-2.5 last:border-0"><span className="text-muted">{a}</span><b className="text-lg">{b}</b></div>;
  return <><Head title="আজ" />
    <div className="mb-5 rounded-2xl p-5 bg-warn-soft"><h2 className="mb-1 text-lg">{todo.length ? 'আপনার জন্য কাজ আছে' : 'সব কাজ শেষ, নতুন কিছু বাকি নেই'}</h2>{todo.map(([to, t, k]) => <NavLink key={k} to={to} className="flex items-center justify-between py-1.5 font-semibold text-brand-ink"><span>{t}</span><span>{bn(v(k))}টি</span></NavLink>)}</div>
    <div className="grid gap-5 md:grid-cols-2">
      <section className="card p-5"><p className="text-muted">আজকের বিক্রি</p><b className="mb-2 block text-4xl text-brand-ink">{tk(v('today_sales'))}</b><Fact a="আজ অর্ডার" b={bn(v('today_orders'))} /><Fact a="আজ পৌঁছেছে" b={bn(v('today_delivered'))} />{settings.wallet_enabled ? <><Fact a="আজকের কমিশন" b={tk(v('today_commission'))} /><Fact a="মোট কমিশন" b={tk(v('total_commission'))} /></> : <Fact a="কমিশন" b="এখন ফ্রি" />}</section>
      <section className="card p-5"><Fact a="চলমান অর্ডার" b={bn(v('running'))} /><Fact a="খোলা দোকান" b={`${bn(v('open_shops'))} / ${bn(v('sellers'))}`} /><Fact a="অনলাইন রাইডার" b={`${bn(v('online_riders'))} / ${bn(v('riders'))}`} /><Fact a="কাস্টমার" b={bn(v('customers'))} /></section>
      <section className="card p-5 md:col-span-2"><h2 className="mb-3 text-lg">৭ দিনের ডেলিভারি</h2><div className="flex h-40 items-end gap-2">{s.days.map((d) => <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1"><span className="font-semibold">{bn(d.orders)}</span><div className="w-full max-w-10 rounded-t bg-brand-btn" style={{ height: `${(d.orders / max) * 70}%`, minHeight: 2 }} /><span className="text-sm text-muted">{new Date(d.day + 'T00:00').toLocaleDateString(isEn ? 'en-GB' : 'bn-BD', { weekday: 'short' })}</span></div>)}</div></section>
    </div></>;
}
