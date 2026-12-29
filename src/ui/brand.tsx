import { useEffect, useState, type ReactNode } from 'react';
import { Bell } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import { bn } from '../lib/format';
import { Photo } from './kit';

/** The bazar bag: a striped market tote with greens looking out. White on the role's colour. */
export const Bag = ({ className = '', move }: { className?: string; move?: boolean }) => (
  <svg viewBox="60 62 392 384" className={`${move ? 'bag-anim' : ''} ${className}`} aria-hidden="true">
    <g className="bag-leaf"><path d="M196 206c-34-22-46-58-34-96 34 14 54 48 48 96z" fill="#ffffff99"/>
    <path d="M322 206c28-26 34-62 18-98-32 18-48 54-36 98z" fill="#ffffff99"/>
    <path d="M256 208c-30-34-30-78 0-116 30 38 30 82 0 116z" fill="#ffffffcc"/></g><path d="M92 200h328a16 16 0 0 1 16 18l-26 176a52 52 0 0 1-52 44H154a52 52 0 0 1-52-44L76 218a16 16 0 0 1 16-18z" fill="#fff"/>
    <path d="M88 300h336M96 350h320" stroke="var(--brand)" strokeWidth="16" fill="none"/>
    <path d="M160 204c0-74 42-124 96-124s96 50 96 124" fill="none" stroke="#fff" strokeWidth="22" strokeLinecap="round" className="bag-handle" pathLength={1}/>
    <path d="M160 200v58M352 200v58" stroke="var(--brand)" strokeWidth="22" strokeLinecap="round"/>
  </svg>
);
export const Splash = () => (
  <div data-bar className="fixed inset-0 z-40 grid place-items-center bg-brand"><div className="text-center"><Bag move className="mx-auto w-32" />
    <div role="status" aria-label="খুলছে" className="dots mt-12 flex justify-center gap-3">{[0, 1, 2].map((i) => <i key={i} className="size-3 rounded-full bg-white" />)}</div></div></div>
);
/** True once the opening animation has had its 1.1 seconds. Only at the first start, never again. */
let shown = false;
export function useOpening() {
  const [done, set] = useState(shown);
  useEffect(() => { if (shown) return; const t = setTimeout(() => { shown = true; set(true); }, 1100); return () => clearTimeout(t); }, []);
  return done;
}

/** Home header in the role's colour: who I am on the left, one control and the bell on the right */
export function HomeBar({ photo, name, sub, children, below }: { photo: string | null | undefined; name: string; sub: ReactNode; children?: ReactNode; below?: ReactNode }) {
  const { me, unread } = useApp();
  return (
    <header data-bar className={`-mx-4 bg-brand px-4 pb-10 text-white safe-t ${__APP__ === 'web' ? 'lg:rounded-t-[1.75rem]' : ''}`}>
      <div className="flex items-center gap-3 pt-3">
        <Link to="/me" aria-label="আমার পাতা" className="shrink-0"><Photo round src={photo} alt={name} className="size-13 border-2 border-white text-xl" /></Link>
        <div className="min-w-0 flex-1"><b className="block truncate text-[1.3rem] leading-tight">{name}</b><div className="mt-1 flex">{sub}</div></div>
        {children}
        {me && <Link to="/news" aria-label={`খবর, নতুন ${bn(unread)}টি`} className="relative grid size-11 shrink-0 place-items-center rounded-full bg-white text-brand-btn"><Bell className="size-6" />{unread > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-[#c62828] px-1 text-center text-xs font-bold leading-5 text-white">{bn(unread)}</span>}</Link>}
      </div>{below}
    </header>
  );
}
export const HomeBody = ({ children }: { children: ReactNode }) => <div className="relative -mx-4 -mt-6 rounded-t-[1.75rem] bg-bg px-4 pt-6">{children}</div>;
