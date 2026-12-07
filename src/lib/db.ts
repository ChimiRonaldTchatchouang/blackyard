import Dexie, { Table } from 'dexie';
import type {
  Alert, CashSession, LogEntry, Meta, Order, OrderItem, OrderItemCost, OutboxEntry,
  Product, ProductCost, Profile, StockMovement
} from './types';

/** Copie locale complète des données : l'application lit et écrit toujours ici d'abord */
class BlackYardDB extends Dexie {
  profiles!: Table<Profile, string>;
  products!: Table<Product, string>;
  product_costs!: Table<ProductCost, string>;
  stock_movements!: Table<StockMovement, string>;
  cash_sessions!: Table<CashSession, string>;
  orders!: Table<Order, string>;
  order_items!: Table<OrderItem, string>;
  order_item_costs!: Table<OrderItemCost, string>;
  alerts!: Table<Alert, string>;
  logs!: Table<LogEntry, string>;
  outbox!: Table<OutboxEntry, number>;
  rejected!: Table<OutboxEntry, number>;
  meta!: Table<Meta, string>;

  constructor() {
    super('black-yard');
    this.version(1).stores({
      profiles: 'id, role',
      products: 'id, category, active',
      product_costs: 'product_id',
      stock_movements: 'id, product_id, created_at, kind',
      cash_sessions: 'id, user_id, status, opened_at',
      orders: 'id, status, user_id, session_id, created_at',
      order_items: 'id, order_id, product_id, created_at',
      order_item_costs: 'order_item_id',
      alerts: 'id, created_at, read',
      logs: 'id, created_at, type, user_id',
      outbox: '++seq, table',
      rejected: '++seq',
      meta: 'key'
    });
  }
}

export const db = new BlackYardDB();

/** Clé primaire de chaque table synchronisée, et tables réservées au gérant */
export const SYNC_TABLES: { name: string; key: string; managerOnly?: boolean }[] = [
  { name: 'profiles', key: 'id' },
  { name: 'products', key: 'id' },
  { name: 'product_costs', key: 'product_id', managerOnly: true },
  { name: 'stock_movements', key: 'id' },
  { name: 'cash_sessions', key: 'id' },
  { name: 'orders', key: 'id' },
  { name: 'order_items', key: 'id' },
  { name: 'order_item_costs', key: 'order_item_id', managerOnly: true },
  { name: 'alerts', key: 'id', managerOnly: true },
  { name: 'logs', key: 'id', managerOnly: true }
];

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const m = await db.meta.get(key);
  return (m?.value as T) ?? fallback;
}
export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value });
}

export async function clearAllData() {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
}
