import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { addToOrder, billOrder, cancelOrder, createOrder } from '../lib/actions';
import { logout, useUser } from '../lib/auth';
import { fcfa, normalize, time } from '../lib/format';
import { PAYMENTS } from '../lib/types';
import type { CashSession, Order, Payment, Product } from '../lib/types';
import { Btn, Field, inputCls, Modal, ProductImage, SyncBadge, toast } from '../components/ui';
import ReceiptView from './ReceiptView';

/** E4 — écran de vente du serveur (S3 à S10) */
export default function SaleScreen({ session, onCloseCash }: { session: CashSession; onCloseCash: () => void }) {
  const user = useUser()!;
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('Tous');
  const [picked, setPicked] = useState<Product | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState(false);
  const [addTarget, setAddTarget] = useState<Order | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);

  const products = useLiveQuery(() => db.products.filter((p) => p.active).sortBy('name'), [], []);
  const pending = useLiveQuery(
    () => db.orders.where('session_id').equals(session.id).filter((o) => o.status === 'en_attente').count(), [session.id], 0);

  const cats = useMemo(() => ['Tous', ...new Set(products.map((p) => p.category))], [products]);
  const shown = useMemo(() => {
    const n = normalize(q);
    return products.filter((p) => (cat === 'Tous' || p.category === cat) && (!n || normalize(p.name).includes(n)));
  }, [products, q, cat]);

  return (
    <div className="flex h-full flex-col">
      {/* En-tête */}
      <header className="sticky top-0 z-20 bg-ink/95 px-4 pb-3 pt-3 backdrop-blur">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <div className="text-xs text-gray-400">Caisse ouverte à {time(session.opened_at)}</div>
            <div className="font-bold">{user.name}</div>
          </div>
          <div className="flex items-center gap-2">
            <SyncBadge />
            <button onClick={() => setMenu(true)} className="h-10 w-10 rounded-full bg-ink-700 text-xl" aria-label="Menu">⋮</button>
          </div>
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une boisson…" className={`${inputCls} mb-3`} type="search" />
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {cats.map((c) => (
            <button key={c} onClick={() => setCat(c)}
              className={`h-9 shrink-0 rounded-full px-4 text-sm font-semibold ${cat === c ? 'bg-brand text-black' : 'bg-ink-700 text-gray-300'}`}>{c}</button>
          ))}
        </div>
        {addTarget && (
          <div className="mt-3 flex items-center justify-between rounded-xl bg-wait px-3 py-2 text-sm font-semibold">
            <span>Ajout à la commande de {addTarget.customer_name}</span>
            <button onClick={() => setAddTarget(null)} className="rounded-lg bg-black/25 px-3 py-1">Terminer</button>
          </div>
        )}
      </header>

      {/* Grille des boissons */}
      <main className="grid flex-1 auto-rows-max content-start grid-cols-2 gap-3 overflow-y-auto px-4 pb-28 pt-1 sm:grid-cols-3 md:grid-cols-4">
        {shown.map((p) => (
          <button key={p.id} onClick={() => setPicked(p)} className="overflow-hidden rounded-2xl bg-ink-800 text-left active:scale-[.98] transition-transform">
            <ProductImage src={p.image} name={p.name} className="aspect-square w-full" />
            <div className="p-3">
              <div className="truncate font-semibold">{p.name}</div>
              <div className="font-bold text-brand">{fcfa(p.sale_price)}</div>
            </div>
          </button>
        ))}
        {!shown.length && <p className="col-span-full py-10 text-center text-gray-400">Aucune boisson trouvée</p>}
      </main>

      {/* Bouton latéral Commandes en cours (S6) */}
      <button onClick={() => setDrawer(true)}
        className="fixed bottom-6 right-4 z-30 flex h-16 items-center gap-2 rounded-full bg-wait px-5 font-bold shadow-2xl active:scale-95">
        Commandes
        <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-white px-2 text-sm text-black">{pending}</span>
      </button>

      {picked && (
        <SalePopup product={picked} session={session} addTarget={addTarget} onClose={() => setPicked(null)}
          onPaid={(id) => { setPicked(null); setReceiptId(id); }}
          onAdded={(o) => { setPicked(null); setAddTarget(o); toast(`Ajouté à la commande de ${o.customer_name}`); }} />
      )}
      {drawer && (
        <OrdersDrawer session={session} onClose={() => setDrawer(false)}
          onAdd={(o) => { setAddTarget(o); setDrawer(false); }}
          onReceipt={(id) => { setDrawer(false); setReceiptId(id); }} />
      )}
      {receiptId && <ReceiptView orderId={receiptId} onClose={() => setReceiptId(null)} />}

      <Modal open={menu} onClose={() => setMenu(false)} title="Menu">
        <Btn big variant="warn" className="mb-3 w-full" onClick={() => { setMenu(false); onCloseCash(); }}>Fermer la caisse</Btn>
        <Btn big variant="ghost" className="w-full" onClick={async () => {
          if (navigator.onLine === false && (await db.outbox.count()) > 0 && !confirm('Des ventes ne sont pas encore envoyées. Elles resteront sur ce téléphone. Se déconnecter quand même ?')) return;
          setMenu(false);
          await logout();
        }}>Se déconnecter</Btn>
      </Modal>
    </div>
  );
}

/** E5 — popup de vente (S5) ; aussi utilisé pour compléter une commande (S7) */
function SalePopup({ product, session, addTarget, onClose, onPaid, onAdded }: {
  product: Product; session: CashSession; addTarget: Order | null;
  onClose: () => void; onPaid: (orderId: string) => void; onAdded: (o: Order) => void;
}) {
  const [qty, setQty] = useState(1);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const total = qty * product.sale_price;
  const lines = [{ product, qty }];

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose}>
      <div className="mb-4 flex items-center gap-4">
        <ProductImage src={product.image} name={product.name} className="h-20 w-20 rounded-2xl" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xl font-bold">{product.name}</div>
          <div className="text-brand">{fcfa(product.sale_price)}</div>
        </div>
        <button onClick={onClose} className="h-10 w-10 shrink-0 rounded-full bg-ink-700 text-xl" aria-label="Fermer">×</button>
      </div>

      <div className="mb-4 flex items-center justify-between rounded-2xl bg-ink-700 p-2">
        <button onClick={() => setQty((n) => Math.max(1, n - 1))} className="h-14 w-14 rounded-xl bg-ink-600 text-3xl">−</button>
        <div className="text-center"><div className="text-3xl font-black">{qty}</div><div className="text-sm text-gray-400">{fcfa(total)}</div></div>
        <button onClick={() => setQty((n) => n + 1)} className="h-14 w-14 rounded-xl bg-ink-600 text-3xl">+</button>
      </div>

      {addTarget ? (
        <Btn big className="w-full" disabled={busy}
          onClick={() => run(async () => onAdded(await addToOrder(addTarget, lines)))}>
          Ajouter à la commande de {addTarget.customer_name}
        </Btn>
      ) : (
        <>
          <Field label="Prénom du client *">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Ex. Paul" autoCapitalize="words" />
          </Field>
          <Field label="Numéro WhatsApp (facultatif)">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} placeholder="6XX XX XX XX" inputMode="tel" />
          </Field>
          {!paying ? (
            <div className="mt-2 grid grid-cols-2 gap-3">
              <Btn big variant="warn" disabled={busy || !name.trim()}
                onClick={() => run(async () => { await createOrder(session, name, phone, lines); toast(`Commande de ${name.trim()} mise en attente`); onClose(); })}>
                Mettre en attente
              </Btn>
              <Btn big variant="success" disabled={busy || !name.trim()} onClick={() => setPaying(true)}>Encaisser</Btn>
            </div>
          ) : (
            <PaymentButtons disabled={busy} onPick={(pay) => run(async () => {
              const o = await createOrder(session, name, phone, lines);
              await billOrder(o.id, pay);
              onPaid(o.id);
            })} />
          )}
          {!name.trim() && <p className="mt-2 text-center text-xs text-gray-400">Le prénom du client est obligatoire</p>}
        </>
      )}
    </Modal>
  );
}

function PaymentButtons({ onPick, disabled }: { onPick: (p: Payment) => void; disabled?: boolean }) {
  return (
    <div className="mt-2 grid gap-3">
      <div className="text-center text-sm text-gray-300">Moyen de paiement</div>
      {PAYMENTS.map((p) => (
        <button key={p.id} disabled={disabled} onClick={() => onPick(p.id)}
          className={`${p.color} h-16 rounded-2xl text-lg font-bold active:scale-[.98] disabled:opacity-40`}>{p.label}</button>
      ))}
    </div>
  );
}

/** Commandes en cours (S6 à S9) et reçus de la caisse */
function OrdersDrawer({ session, onClose, onAdd, onReceipt }: {
  session: CashSession; onClose: () => void; onAdd: (o: Order) => void; onReceipt: (id: string) => void;
}) {
  const [tab, setTab] = useState<'en_attente' | 'payee'>('en_attente');
  const [billing, setBilling] = useState<Order | null>(null);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [reason, setReason] = useState('');
  const data = useLiveQuery(async () => {
    const orders = (await db.orders.where('session_id').equals(session.id).toArray())
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const items = await db.order_items.where('order_id').anyOf(orders.map((o) => o.id)).toArray();
    return { orders, items };
  }, [session.id], { orders: [], items: [] });

  const list = data.orders.filter((o) => (tab === 'payee' ? o.status !== 'en_attente' : o.status === 'en_attente'));
  const itemsOf = (id: string) => {
    const m = new Map<string, number>();
    data.items.filter((i) => i.order_id === id).forEach((i) => m.set(i.product_name, (m.get(i.product_name) ?? 0) + i.qty));
    return [...m].map(([n, q]) => `${q} × ${n}`).join(', ');
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/60 fade-in" onClick={onClose}>
      <aside className="slide-left flex h-full w-full max-w-md flex-col bg-ink-800" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-4">
          <h2 className="text-xl font-bold">Commandes</h2>
          <button onClick={onClose} className="h-10 w-10 rounded-full bg-ink-700 text-xl">×</button>
        </div>
        <div className="mb-3 flex gap-2 px-4">
          {(['en_attente', 'payee'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`h-10 flex-1 rounded-full text-sm font-semibold ${tab === t ? 'bg-brand text-black' : 'bg-ink-700 text-gray-300'}`}>
              {t === 'en_attente' ? 'En cours' : 'Terminées'}
            </button>
          ))}
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto px-4 pb-8">
          {!list.length && <p className="py-10 text-center text-gray-400">Rien pour l'instant</p>}
          {list.map((o) => (
            <div key={o.id} className={`rounded-2xl border-l-4 bg-ink-700 p-4 ${o.status === 'payee' ? 'border-paid' : o.status === 'annulee' ? 'border-alert' : 'border-wait'}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-lg font-bold">{o.customer_name}</div>
                  <div className="text-xs text-gray-400">{time(o.created_at)} · {o.number}</div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-brand">{fcfa(o.total)}</div>
                  <div className={`text-xs font-semibold ${o.status === 'payee' ? 'text-green-400' : o.status === 'annulee' ? 'text-red-400' : 'text-orange-400'}`}>
                    {o.status === 'payee' ? `Payée · ${PAYMENTS.find((p) => p.id === o.payment)?.short}` : o.status === 'annulee' ? 'Annulée' : 'En attente'}
                  </div>
                </div>
              </div>
              <p className="mt-2 text-sm text-gray-300">{itemsOf(o.id)}</p>
              {o.status === 'en_attente' && (
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <Btn variant="dark" onClick={() => onAdd(o)}>Ajouter</Btn>
                  <Btn variant="success" onClick={() => setBilling(o)}>Facturer</Btn>
                  <Btn variant="danger" onClick={() => { setReason(''); setCancelling(o); }}>Annuler</Btn>
                </div>
              )}
              {o.status === 'payee' && <Btn variant="ghost" className="mt-3 w-full" onClick={() => onReceipt(o.id)}>Voir le reçu</Btn>}
              {o.status === 'annulee' && o.cancel_reason && <p className="mt-2 text-xs text-red-300">Motif : {o.cancel_reason}</p>}
            </div>
          ))}
        </div>
      </aside>

      <Modal open={!!billing} onClose={() => setBilling(null)} title={`Facturer ${billing?.customer_name ?? ''}`}>
        <div className="mb-2 text-center text-3xl font-black text-brand">{fcfa(billing?.total ?? 0)}</div>
        <PaymentButtons onPick={async (pay) => {
          try {
            const id = billing!.id;
            await billOrder(id, pay);
            setBilling(null);
            onReceipt(id);
          } catch (e) { toast((e as Error).message, 'err'); }
        }} />
      </Modal>

      <Modal open={!!cancelling} onClose={() => setCancelling(null)} title="Annuler la commande">
        <p className="mb-3 text-gray-300">{cancelling?.customer_name} · {fcfa(cancelling?.total ?? 0)}. Le gérant sera alerté.</p>
        <Field label="Motif *">
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={`${inputCls} h-auto py-2`} placeholder="Ex. le client est parti" />
        </Field>
        <Btn big variant="danger" className="w-full" disabled={!reason.trim()} onClick={async () => {
          try { await cancelOrder(cancelling!.id, reason); setCancelling(null); toast('Commande annulée'); }
          catch (e) { toast((e as Error).message, 'err'); }
        }}>Confirmer l'annulation</Btn>
      </Modal>
    </div>
  );
}
