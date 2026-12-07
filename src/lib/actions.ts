import { db, getMeta, setMeta } from './db';
import { writeRows } from './sync';
import { nowIso, uuid, fcfa } from './format';
import { BEER_CATEGORY } from './types';
import type { Alert, CashSession, LogEntry, Order, OrderItem, Payment, Product, SessionUser as Profile, StockMovement } from './types';
import { getUser } from './auth';
import { notifyAlert } from './notify';
import { IS_DEMO } from './config';

type Row = { table: string; mode: 'insert' | 'upsert'; row: Record<string, unknown> };
const me = () => {
  const u = getUser();
  if (!u) throw new Error('Non connecté');
  return u;
};

// ---------- Journal (G8) et alertes (G6) ----------
const logRow = (type: string, details: string, u: Profile): Row => ({
  table: 'logs', mode: 'insert',
  row: { id: uuid(), type, details, user_id: u.id, user_name: u.name, created_at: nowIso() } satisfies LogEntry
});
const alertRow = (type: string, message: string, data: Record<string, unknown>, u: Profile): Row => ({
  table: 'alerts', mode: 'insert',
  row: { id: uuid(), type, message, data, user_id: u.id, user_name: u.name, read: false, created_at: nowIso() } satisfies Alert
});

export async function logAction(type: string, details: string, u: Profile = me()) {
  await writeRows([logRow(type, details, u)]);
}

/** En mode démo, le gérant et les serveurs partagent le téléphone : on montre l'alerte tout de suite */
async function afterWrite(rows: Row[]) {
  await writeRows(rows);
  if (IS_DEMO) rows.filter((r) => r.table === 'alerts').forEach((r) => notifyAlert(r.row as unknown as Alert));
}

// ---------- Stock théorique = somme des mouvements ----------
export async function stockMap(): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  await db.stock_movements.each((mv) => m.set(mv.product_id, (m.get(mv.product_id) ?? 0) + mv.qty));
  return m;
}

export async function expectedBeers(): Promise<number> {
  const beers = await db.products.where('category').equals(BEER_CATEGORY).toArray();
  const ids = new Set(beers.map((b) => b.id));
  let total = 0;
  await db.stock_movements.each((mv) => {
    if (ids.has(mv.product_id)) total += mv.qty;
  });
  return total;
}

// ---------- Caisse (S2, S11, RG1, RG3, RG4) ----------
export async function openCash(countedBeers: number) {
  const u = me();
  const expected = await expectedBeers();
  const t = nowIso();
  const session: CashSession = {
    id: uuid(), user_id: u.id, user_name: u.name, status: 'ouverte', opened_at: t,
    open_counted_beers: countedBeers, open_expected_beers: expected,
    closed_at: null, close_counted_beers: null, close_expected_beers: null,
    counted_cash: null, expected_cash: null, updated_at: t
  };
  const rows: Row[] = [
    { table: 'cash_sessions', mode: 'upsert', row: session as unknown as Record<string, unknown> },
    logRow('ouverture_caisse', `Ouverture de caisse : ${countedBeers} bières comptées (théorique ${expected})`, u)
  ];
  const diff = countedBeers - expected;
  if (diff !== 0) {
    const msg = `Écart à l'ouverture (${u.name}) : ${countedBeers} bières comptées pour ${expected} attendues (${diff > 0 ? '+' : ''}${diff})`;
    rows.push(alertRow('ecart_ouverture', msg, { counted: countedBeers, expected, diff, session_id: session.id }, u));
    rows.push(logRow('ecart', msg, u));
  }
  await afterWrite(rows);
  return { session, diff };
}

export async function sessionCashSales(sessionId: string) {
  const orders = await db.orders.where('session_id').equals(sessionId).toArray();
  return orders.filter((o) => o.status === 'payee' && o.payment === 'especes').reduce((s, o) => s + o.total, 0);
}

export async function closeCash(session: CashSession, countedBeers: number, countedCash: number) {
  const u = me();
  const pending = await db.orders.where('session_id').equals(session.id).filter((o) => o.status === 'en_attente').count();
  if (pending > 0) throw new Error(`Il reste ${pending} commande(s) en cours : facturez-les ou annulez-les avant de fermer.`);
  const expectedB = await expectedBeers();
  const expectedCash = await sessionCashSales(session.id);
  const t = nowIso();
  const closed: CashSession = {
    ...session, status: 'fermee', closed_at: t, close_counted_beers: countedBeers,
    close_expected_beers: expectedB, counted_cash: countedCash, expected_cash: expectedCash, updated_at: t
  };
  const rows: Row[] = [
    { table: 'cash_sessions', mode: 'upsert', row: closed as unknown as Record<string, unknown> },
    logRow('fermeture_caisse', `Fermeture de caisse : ${countedBeers} bières (théorique ${expectedB}), espèces ${fcfa(countedCash)} (attendu ${fcfa(expectedCash)})`, u)
  ];
  const dB = countedBeers - expectedB;
  const dC = countedCash - expectedCash;
  if (dB !== 0 || dC !== 0) {
    const parts: string[] = [];
    if (dB !== 0) parts.push(`bières ${dB > 0 ? '+' : ''}${dB} (${countedBeers} pour ${expectedB})`);
    if (dC !== 0) parts.push(`espèces ${dC > 0 ? '+' : ''}${fcfa(dC)} (${fcfa(countedCash)} pour ${fcfa(expectedCash)})`);
    const msg = `Écart à la fermeture (${u.name}) : ${parts.join(' ; ')}`;
    rows.push(alertRow('ecart_fermeture', msg, { beers_diff: dB, cash_diff: dC, session_id: session.id }, u));
    rows.push(logRow('ecart', msg, u));
  }
  await afterWrite(rows);
  return { dB, dC, expectedB, expectedCash };
}

// ---------- Commandes (S5 à S9) ----------
async function nextReceiptNumber(u: Profile) {
  const d = new Date();
  const day = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const key = `seq:${day}`;
  const n = (await getMeta<number>(key, 0)) + 1;
  await setMeta(key, n);
  // Unique sans réseau : date + code du téléphone/serveur + compteur local
  const code = u.name.normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() + u.id.slice(0, 2).toUpperCase();
  return `${day}-${code}-${String(n).padStart(3, '0')}`;
}

export interface CartLine { product: Product; qty: number }

const itemRows = (orderId: string, lines: CartLine[], u: Profile): OrderItem[] =>
  lines.map((l) => ({
    id: uuid(), order_id: orderId, product_id: l.product.id, product_name: l.product.name,
    qty: l.qty, unit_price: l.product.sale_price, user_id: u.id, created_at: nowIso()
  }));

export async function createOrder(session: CashSession, customerName: string, phone: string, lines: CartLine[]) {
  const u = me();
  if (!customerName.trim()) throw new Error('Le prénom du client est obligatoire');
  const t = nowIso();
  const items = itemRows('', lines, u);
  const order: Order = {
    id: uuid(), number: await nextReceiptNumber(u), session_id: session.id, user_id: u.id, user_name: u.name,
    customer_name: customerName.trim(), customer_phone: phone.trim() || null, status: 'en_attente', payment: null,
    total: items.reduce((s, i) => s + i.qty * i.unit_price, 0), cancel_reason: null, created_at: t, paid_at: null, updated_at: t
  };
  items.forEach((i) => (i.order_id = order.id));
  await writeRows([
    { table: 'orders', mode: 'upsert', row: order as unknown as Record<string, unknown> },
    ...items.map((i) => ({ table: 'order_items', mode: 'insert' as const, row: i as unknown as Record<string, unknown> })),
    logRow('commande', `Commande ${order.number} pour ${order.customer_name} : ${describe(items)}`, u)
  ]);
  return order;
}

const describe = (items: { qty: number; product_name: string }[]) => items.map((i) => `${i.qty} × ${i.product_name}`).join(', ');

export async function addToOrder(order: Order, lines: CartLine[]) {
  const u = me();
  const fresh = await db.orders.get(order.id);
  if (!fresh || fresh.status !== 'en_attente') throw new Error('Cette commande est verrouillée'); // RG6
  const items = itemRows(order.id, lines, u);
  const all = [...(await db.order_items.where('order_id').equals(order.id).toArray()), ...items];
  const updated: Order = { ...fresh, total: all.reduce((s, i) => s + i.qty * i.unit_price, 0), updated_at: nowIso() };
  await writeRows([
    ...items.map((i) => ({ table: 'order_items', mode: 'insert' as const, row: i as unknown as Record<string, unknown> })),
    { table: 'orders', mode: 'upsert', row: updated as unknown as Record<string, unknown> },
    logRow('commande', `Ajout à ${order.number} (${order.customer_name}) : ${describe(items)}`, u)
  ]);
  return updated;
}

/** S8 + RG5 + RG13 : facturer déduit le stock et peut déclencher une alerte de seuil */
export async function billOrder(orderId: string, payment: Payment) {
  const u = me();
  const order = await db.orders.get(orderId);
  if (!order || order.status !== 'en_attente') throw new Error('Cette commande est déjà verrouillée');
  const items = await db.order_items.where('order_id').equals(orderId).toArray();
  const stock = await stockMap();
  const t = nowIso();
  const qtyBy = new Map<string, number>();
  items.forEach((i) => qtyBy.set(i.product_id, (qtyBy.get(i.product_id) ?? 0) + i.qty));

  const rows: Row[] = [];
  for (const [pid, qty] of qtyBy) {
    const mv: StockMovement = { id: uuid(), product_id: pid, qty: -qty, kind: 'vente', order_id: orderId, user_id: u.id, created_at: t };
    rows.push({ table: 'stock_movements', mode: 'insert', row: mv as unknown as Record<string, unknown> });
    const p = await db.products.get(pid);
    const before = stock.get(pid) ?? 0;
    const after = before - qty;
    if (p && p.threshold > 0 && before >= p.threshold && after < p.threshold) {
      const msg = `Stock bas : ${p.name} — il reste ${after} (seuil ${p.threshold})`;
      rows.push(alertRow('seuil', msg, { product_id: pid, stock: after, threshold: p.threshold }, u));
    }
  }
  const total = items.reduce((s, i) => s + i.qty * i.unit_price, 0);
  const paid: Order = { ...order, status: 'payee', payment, total, paid_at: t, updated_at: t };
  rows.unshift({ table: 'orders', mode: 'upsert', row: paid as unknown as Record<string, unknown> });
  const label = payment === 'especes' ? 'Espèces' : payment === 'om' ? 'Orange Money' : 'MTN MoMo';
  rows.push(logRow('vente', `Vente ${order.number} — ${order.customer_name} — ${fcfa(total)} (${label}) : ${describe(items)}`, u));
  // Ordre d'envoi : la commande d'abord, puis le stock et les alertes
  await afterWrite(rows);
  return paid;
}

export async function cancelOrder(orderId: string, reason: string) {
  const u = me();
  if (!reason.trim()) throw new Error('Le motif est obligatoire');
  const order = await db.orders.get(orderId);
  if (!order || order.status !== 'en_attente') throw new Error('Seule une commande en cours peut être annulée');
  const t = nowIso();
  const msg = `Commande annulée par ${u.name} : ${order.number} — ${order.customer_name} — ${fcfa(order.total)}. Motif : ${reason.trim()}`;
  await afterWrite([
    { table: 'orders', mode: 'upsert', row: { ...order, status: 'annulee', cancel_reason: reason.trim(), updated_at: t } },
    alertRow('annulation', msg, { order_id: orderId, total: order.total }, u),
    logRow('annulation', msg, u)
  ]);
}

// ---------- Gérant : produits, stock, alertes (G2, G3, G4) ----------
export async function saveProduct(p: Product, purchasePrice: number) {
  const u = me();
  const old = await db.products.get(p.id);
  const oldCost = await db.product_costs.get(p.id);
  const t = nowIso();
  const rows: Row[] = [
    { table: 'products', mode: 'upsert', row: { ...p, updated_at: t } as unknown as Record<string, unknown> },
    { table: 'product_costs', mode: 'upsert', row: { product_id: p.id, purchase_price: purchasePrice, updated_at: t } }
  ];
  if (!old) rows.push(logRow('produit', `Nouveau produit : ${p.name} (vente ${fcfa(p.sale_price)}, achat ${fcfa(purchasePrice)})`, u));
  else {
    if (old.sale_price !== p.sale_price || (oldCost && oldCost.purchase_price !== purchasePrice))
      rows.push(logRow('prix', `Prix de ${p.name} : vente ${fcfa(old.sale_price)} → ${fcfa(p.sale_price)}, achat ${fcfa(oldCost?.purchase_price ?? 0)} → ${fcfa(purchasePrice)}`, u));
    if (old.threshold !== p.threshold) rows.push(logRow('seuil', `Seuil de ${p.name} : ${old.threshold} → ${p.threshold}`, u));
    if (old.active !== p.active) rows.push(logRow('produit', `${p.name} ${p.active ? 'réactivé' : 'désactivé'}`, u));
    if (old.name !== p.name || old.category !== p.category || old.image !== p.image) rows.push(logRow('produit', `Produit modifié : ${p.name}`, u));
  }
  await writeRows(rows);
}

export async function stockEntry(lines: { product: Product; qty: number }[]) {
  const u = me();
  const t = nowIso();
  const valid = lines.filter((l) => l.qty !== 0);
  if (!valid.length) throw new Error('Saisissez au moins une quantité');
  await writeRows([
    ...valid.map((l) => ({
      table: 'stock_movements', mode: 'insert' as const,
      row: { id: uuid(), product_id: l.product.id, qty: l.qty, kind: 'entree', order_id: null, user_id: u.id, created_at: t }
    })),
    logRow('stock', `Entrée en stock : ${valid.map((l) => `${l.qty} × ${l.product.name}`).join(', ')}`, u)
  ]);
}

/** Inventaire : le gérant saisit la quantité réellement comptée, l'écart devient un ajustement */
export async function stockAdjust(lines: { product: Product; counted: number }[]) {
  const u = me();
  const stock = await stockMap();
  const t = nowIso();
  const diffs = lines.map((l) => ({ ...l, diff: l.counted - (stock.get(l.product.id) ?? 0) })).filter((l) => l.diff !== 0);
  if (!diffs.length) throw new Error('Aucun écart : le stock est déjà juste');
  await writeRows([
    ...diffs.map((l) => ({
      table: 'stock_movements', mode: 'insert' as const,
      row: { id: uuid(), product_id: l.product.id, qty: l.diff, kind: 'ajustement', order_id: null, user_id: u.id, created_at: t }
    })),
    logRow('stock', `Inventaire : ${diffs.map((l) => `${l.product.name} ${l.diff > 0 ? '+' : ''}${l.diff} (compté ${l.counted})`).join(', ')}`, u)
  ]);
  return diffs.length;
}

export async function saveSettings(values: Record<string, unknown>) {
  const u = me();
  const t = nowIso();
  await writeRows([
    ...Object.entries(values).map(([key, value]) => ({ table: 'settings', mode: 'upsert' as const, row: { key, value, updated_at: t } })),
    logRow('reglages', 'Réglages du reçu modifiés', u)
  ]);
}

export async function markAlertsRead(ids: string[]) {
  const list = (await db.alerts.bulkGet(ids)).filter(Boolean) as Alert[];
  await writeRows(list.filter((a) => !a.read).map((a) => ({ table: 'alerts', mode: 'upsert' as const, row: { ...a, read: true } as unknown as Record<string, unknown> })));
}
