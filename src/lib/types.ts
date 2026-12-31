export type Role = 'customer' | 'seller' | 'rider' | 'admin';
export type Status = 'active' | 'pending' | 'restricted' | 'banned';
export interface Area {
  id: number; name: string; name_en: string; aliases: string[]; kind: 'bazar' | 'village' | 'para' | 'landmark'; union_name: string; ward: string; note: string;
  fare: number | null; lat: number | null; lng: number | null; active: boolean; verified: boolean;
  /** ids of its bazars, nearest first */
  bazars: number[];
}
export interface Category { id: number; name: string; icon: string; keywords: string; needs_review: boolean; active: boolean; sort: number }
export interface Settings {
  app_open: boolean; notice: string; fare_base: number; fare_per_km: number; fare_min: number; accept_minutes: number; delivery_minutes: number;
  commission: { upto: number | null; fee: number }[]; wallet_floor: number; wallet_enabled: boolean; warn_limit: number; bkash_number: string; support_phone: string;
  banned_words: string[]; apk_version: number; apk_url: string;
  evening_from: number; evening_to: number; evening_add: number; fare_tiers: { name: string; add: number }[]; rider_max: number; google_key: string;
}
export interface Profile {
  id: string; role: Role; name: string; phone: string; phone2: string | null; father_name: string | null; local_name: string | null;
  area_id: number | null; address: string | null; holding: string | null; photo: string | null; lat: number | null; lng: number | null;
  status: Status; status_reason: string | null; warnings: number; created_at: string;
}
export interface Shop { id: string; name: string; category_id: number; area_id: number; address: string | null; photo: string | null; lat: number | null; lng: number | null; is_open: boolean }
export interface Rider { id: string; vehicle: string; is_online: boolean; lat: number | null; lng: number | null; seen_at: string | null }
export interface Product {
  id: number; shop_id: string; name: string; unit: string; price: number; photo: string | null; in_stock: boolean; category_id: number;
  keywords?: string; status?: 'active' | 'pending' | 'banned'; status_reason?: string | null; shop_name?: string; shop_open?: boolean;
}
export type OrderStatus = 'placed' | 'accepted' | 'ready' | 'assigned' | 'picked' | 'delivered' | 'rejected' | 'expired' | 'cancelled' | 'returned';
export interface Order {
  id: number; customer_id: string; shop_id: string; rider_id: string | null; status: OrderStatus; shop_name: string; customer_name: string; customer_phone: string;
  area_name: string; address: string; lat: number | null; lng: number | null; note: string | null; items_total: number; fare: number; commission: number;
  accept_by: string; deliver_by: string | null; call_rider: string | null; called_at: string | null; seller_tick: string | null; rider_tick: string | null;
  accepted_at: string | null; ready_at: string | null; assigned_at: string | null; picked_at: string | null; delivered_at: string | null; cash_settled_at: string | null;
  closed_at: string | null; close_reason: string | null; created_at: string; arrived_at: string | null;
  /** An open question about the fare: how much, who asked, until when */
  fare_ask: number | null; fare_by: 'seller' | 'customer' | null; fare_until: string | null; fare_reason: string | null; fare_rider_ok: boolean;
  paid_at: string | null; collected: 'cash' | 'online' | null; refund_due: boolean; refunded_at: string | null; fare_given: boolean;
}
export type PayKind = 'bkash' | 'nagad' | 'rocket' | 'qr';
export interface PayWay { kind: PayKind; phone: string | null; qr: string | null; active?: boolean }
export type ChatRole = 'customer' | 'seller' | 'rider';
export interface Message { id: number; order_id: number; from_id: string; to_id: string; body: string; image: string | null; created_at: string; got_at: string | null; read_at: string | null }
export interface OrderFull extends Order {
  /** Ways to pay the shop. Empty until the shop has accepted and the fare is settled. */
  pay: PayWay[]; payment: { status: 'pending' | 'approved' | 'rejected'; id?: number; method?: PayKind; sender?: string; trx_id?: string; amount?: number; reason?: string | null } | null;
  unread: Partial<Record<ChatRole, number>>; customer_photo: string | null;
  now: string; code: string | null; offers: { side: 'seller' | 'customer'; amount: number; at: string }[];
  items: { id: number; product_id: number | null; name: string; unit: string; photo: string | null; price: number; qty: number }[];
  shop: { name: string; photo: string | null; address: string | null; area: string; lat: number | null; lng: number | null; phone: string; category_id: number };
  rider: { name: string; photo: string | null; phone: string; vehicle: string; lat?: number | null; lng?: number | null; seen_at?: string | null } | null;
}
export interface Release { app: 'main' | 'admin' | 'pc'; code: number; version: string; notes: string; url: string; required: boolean; created_at: string;
  /** the oldest APK that can show these pages, and the signed list of files */ shell: number | null; bundle: { list: string; sign: string; base: string } | null; sha: string | null; size: number | null }
export interface Note { id: number; title: string; body: string; kind: string; order_id: number | null; read: boolean; created_at: string }
export interface NearRider { id: string; name: string; photo: string | null; vehicle: string; km: number | null }
/** One row of the rider's live list */
export interface QueueRow {
  id: number; shop_name: string; shop_photo: string | null; shop_area: string; shop_address: string | null; shop_lat: number | null; shop_lng: number | null; area_name: string; address: string | null;
  fare: number; fare_open: boolean; items_total: number; km: number | null; trip_km: number | null; since: string; called: boolean; direct: boolean; deliver_by: string | null; packed: boolean; taken: boolean;
  items: { name: string; unit: string; qty: number }[];
}
