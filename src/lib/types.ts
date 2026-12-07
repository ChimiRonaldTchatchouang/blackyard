export type Role = 'gerant' | 'serveur';
export type DeviceMode = 'gerant' | 'caisse';
export type Payment = 'especes' | 'om' | 'momo';
export type OrderStatus = 'en_attente' | 'payee' | 'annulee';

/** Compte Supabase qui active un téléphone (gérant ou caisse) */
export interface Profile { id: string; name: string; email: string; role: DeviceMode; active: boolean; created_at: string; synced_at?: string }
/** Caissier / serveur créé par le gérant ; mot de passe vérifié sur le téléphone */
export interface Staff { id: string; name: string; login: string; role: 'serveur'; pass_hash: string; pass_salt: string; active: boolean; created_at: string; updated_at: string; synced_at?: string }
/** Personne connectée sur le téléphone */
export interface SessionUser { id: string; name: string; role: Role; login: string }
export interface Setting { key: string; value: unknown; updated_at: string; synced_at?: string }
export interface Product { id: string; name: string; category: string; image: string | null; sale_price: number; threshold: number; active: boolean; updated_at: string; synced_at?: string }
export interface ProductCost { product_id: string; purchase_price: number; updated_at: string; synced_at?: string }
export interface StockMovement { id: string; product_id: string; qty: number; kind: 'entree' | 'vente' | 'ajustement'; order_id: string | null; user_id: string; created_at: string; synced_at?: string }
export interface CashSession {
  id: string; user_id: string; user_name: string; status: 'ouverte' | 'fermee';
  opened_at: string; open_counted_beers: number; open_expected_beers: number;
  closed_at: string | null; close_counted_beers: number | null; close_expected_beers: number | null;
  counted_cash: number | null; expected_cash: number | null; updated_at: string; synced_at?: string;
}
export interface Order {
  id: string; number: string; session_id: string; user_id: string; user_name: string;
  customer_name: string; customer_phone: string | null; status: OrderStatus; payment: Payment | null;
  total: number; cancel_reason: string | null; created_at: string; paid_at: string | null; updated_at: string; synced_at?: string;
}
export interface OrderItem { id: string; order_id: string; product_id: string; product_name: string; qty: number; unit_price: number; user_id: string; created_at: string; synced_at?: string }
export interface OrderItemCost { order_item_id: string; unit_cost: number; synced_at?: string }
export interface Alert { id: string; type: string; message: string; data: Record<string, unknown> | null; user_id: string; user_name: string; read: boolean; created_at: string; synced_at?: string }
export interface LogEntry { id: string; type: string; details: string; user_id: string; user_name: string; created_at: string; synced_at?: string }
export interface OutboxEntry { seq?: number; table: string; mode: 'insert' | 'upsert'; row: Record<string, unknown>; error?: string }
export interface Meta { key: string; value: unknown }

export const CATEGORIES = ['Bières', 'Sucreries', 'Eaux', 'Alcools', 'Autres'] as const;
export const BEER_CATEGORY = 'Bières';
export const PAYMENTS: { id: Payment; label: string; short: string; color: string }[] = [
  { id: 'especes', label: 'Espèces', short: 'Espèces', color: 'bg-emerald-600' },
  { id: 'om', label: 'Orange Money', short: 'OM', color: 'bg-orange-500' },
  { id: 'momo', label: 'MTN Mobile Money', short: 'MoMo', color: 'bg-yellow-400 text-black' }
];
