import { useSyncExternalStore } from 'react';
import type { Product } from './types';
export interface Cart { shop: string; shop_name: string; items: { p: Product; qty: number }[] }
const none: Cart = { shop: '', shop_name: '', items: [] };
let cart: Cart = none;
try { cart = JSON.parse(localStorage.getItem('sodai-cart') ?? 'null') ?? none; } catch { /* broken entry: start empty */ }
const subs = new Set<() => void>();
function save(c: Cart) { cart = c.items.length ? c : none; localStorage.setItem('sodai-cart', JSON.stringify(cart)); subs.forEach((f) => f()); }
export const useCart = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => cart);
export const clearCart = () => save(none);
export const otherShop = (p: Product) => cart.items.length > 0 && cart.shop !== p.shop_id;
/** One order holds one shop, so a product of another shop starts a new basket */
export function setQty(p: Product, qty: number) {
  const base = cart.shop === p.shop_id ? cart : { shop: p.shop_id, shop_name: p.shop_name ?? '', items: [] };
  const q = Math.max(0, Math.min(99, qty)), has = base.items.some((i) => i.p.id === p.id);
  save({ ...base, items: has ? base.items.map((i) => (i.p.id === p.id ? { p, qty: q } : i)).filter((i) => i.qty) : q ? [...base.items, { p, qty: q }] : base.items });
}
export const fillCart = (shop: string, shop_name: string, items: Cart['items']) => save({ shop, shop_name, items });
