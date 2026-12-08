import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ClipboardList, Download, LogOut, MoreHorizontal, Lock, Search, Trash2, X, PlusCircle } from 'lucide-react';
import { db } from '../lib/db';
import { addToOrder, billOrder, createOrder } from '../lib/actions';
import type { CartLine } from '../lib/actions';
import { logout, useUser } from '../lib/auth';
import { fcfa, normalize, time } from '../lib/format';
import type { CashSession, Order, Payment, Product } from '../lib/types';
import { Avatar, Btn, Chips, Field, IconBtn, inputCls, ProductImage, Sheet, Stepper, SyncBadge, toast, vibrate } from '../components/ui';
import { PaymentPicker } from '../components/payment';
import { useInstallAction } from '../components/install';
import OrdersPage from './OrdersPage';
import ReceiptView from './ReceiptView';

/**
 * E4 — écran de vente du caissier.
 * Un toucher sur une boisson l'ajoute au panier ; le panier s'encaisse ou se met en attente.
 * Vente simple en 3 gestes : boisson → Encaisser → moyen de paiement (+ prénom du client, RG2).
 */
export default function SaleScreen({ session, onCloseCash }: { session: CashSession; onCloseCash: () => void }) {
  const user = useUser()!;
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('Tout');
  const [cart, setCart] = useState<Map<string, number>>(new Map());
  const [checkout, setCheckout] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [addTarget, setAddTarget] = useState<Order | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const install = useInstallAction();

  const products = useLiveQuery(() => db.products.filter((p) => p.active).sortBy('name'), [], []);
  const pending = useLiveQuery(
    () => db.orders.where('session_id').equals(session.id).filter((o) => o.status === 'en_attente').count(), [session.id], 0);

  const cats = useMemo(() => ['Tout', ...new Set(products.map((p) => p.category))], [products]);
  const shown = useMemo(() => {
    const n = normalize(q);
    return products.filter((p) => (cat === 'Tout' || p.category === cat) && (!n || normalize(p.name).includes(n)));
  }, [products, q, cat]);

  const lines: CartLine[] = useMemo(
    () => [...cart].map(([id, qty]) => ({ product: products.find((p) => p.id === id)!, qty })).filter((l) => l.product && l.qty > 0),
    [cart, products]);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.qty * l.product.sale_price, 0);

  const setQty = (id: string, qty: number) => setCart((c) => {
    const n = new Map(c);
    if (qty <= 0) n.delete(id); else n.set(id, qty);
    return n;
  });
  const add = (p: Product) => { vibrate(); setQty(p.id, (cart.get(p.id) ?? 0) + 1); };
  const reset = () => { setCart(new Map()); setCheckout(false); setAddTarget(null); };

  useEffect(() => { if (checkout && !count) setCheckout(false); }, [checkout, count]);

  return (
    <div className="flex h-full flex-col bg-canvas">
      {/* En-tête */}
      <header className="safe-t sticky top-0 z-20 border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-3">
          <Avatar name={user.name} size={34} />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[15px] font-semibold">{user.name}</div>
            <div className="text-xs text-ink-3">Caisse ouverte · {time(session.opened_at)}</div>
          </div>
          <SyncBadge />
          <IconBtn label="Commandes en cours" badge={pending} onClick={() => setOrdersOpen(true)}><ClipboardList size={21} /></IconBtn>
          <IconBtn label="Menu" onClick={() => setMenu(true)}><MoreHorizontal size={21} /></IconBtn>
        </div>
        <div className="mx-auto max-w-5xl px-4 pb-3">
          <div className="relative mb-3">
            <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-4" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une boisson" type="search"
              className="h-11 w-full rounded-2xl bg-canvas pl-11 pr-10 text-[16px] outline-none placeholder:text-ink-4 focus:ring-4 focus:ring-ink/5" />
            {q && <button aria-label="Effacer" onClick={() => setQ('')} className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-3"><X size={16} /></button>}
          </div>
          <Chips items={cats} value={cat} onChange={setCat} />
        </div>
      </header>

      {addTarget && (
        <div className="mx-auto mt-3 flex w-full max-w-5xl items-center gap-2 px-4">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl bg-wait-soft px-4 py-2.5 text-sm font-medium text-wait">
            <PlusCircle size={17} className="shrink-0" /> <span className="truncate">Ajout pour <b>{addTarget.customer_name}</b> : touchez les boissons</span>
          </div>
          <Btn variant="secondary" size="sm" onClick={reset}>Annuler</Btn>
        </div>
      )}

      {/* Grille des boissons */}
      <main className="flex-1 overflow-y-auto">
        <div className={`mx-auto grid max-w-5xl grid-cols-2 gap-3 px-4 pt-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 ${count ? 'pb-32' : 'pb-8'}`}>
          {shown.map((p) => {
            const n = cart.get(p.id) ?? 0;
            return (
              <button key={p.id} onClick={() => add(p)} aria-label={`Ajouter ${p.name}`}
                className={`relative overflow-hidden rounded-xl2 bg-white text-left shadow-card transition active:scale-[.97] ${n ? 'ring-2 ring-ink' : 'ring-1 ring-line'}`}>
                <ProductImage src={p.image} name={p.name} className="aspect-[4/3] w-full" />
                {n > 0 && <span key={n} className="pop absolute right-2 top-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-ink px-2 text-sm font-bold text-white">{n}</span>}
                <div className="px-3 pb-3 pt-2">
                  <div className="line-clamp-1 text-[15px] font-semibold">{p.name}</div>
                  <div className="tnum mt-0.5 text-sm font-medium text-ink-3">{fcfa(p.sale_price)}</div>
                </div>
              </button>
            );
          })}
        </div>
        {!shown.length && <p className="py-16 text-center text-ink-3">Aucune boisson trouvée</p>}
      </main>

      {/* Barre du panier */}
      {count > 0 && (
        <div className="safe-b fixed inset-x-0 bottom-0 z-30 px-4 pb-4 fade-in">
          <button onClick={() => setCheckout(true)}
            className="mx-auto flex h-16 w-full max-w-md items-center gap-3 rounded-2xl bg-ink px-4 text-white shadow-float active:scale-[.99]">
            <span className="tnum flex h-9 min-w-9 items-center justify-center rounded-full bg-brand px-2 text-sm font-bold text-ink">{count}</span>
            <span className="min-w-0 flex-1 truncate text-left text-[16px] font-semibold">{addTarget ? `Ajouter pour ${addTarget.customer_name}` : 'Voir la commande'}</span>
            <span className="tnum text-[16px] font-bold">{fcfa(total)}</span>
          </button>
        </div>
      )}

      {checkout && count > 0 && (
        <CheckoutSheet lines={lines} total={total} session={session} addTarget={addTarget} setQty={setQty}
          onClose={() => setCheckout(false)}
          onClear={reset}
          onPaid={(id) => { reset(); setReceiptId(id); }}
          onParked={(name) => { reset(); toast(`Commande de ${name} mise en attente`); }}
          onAdded={(name) => { reset(); toast(`Ajouté à la commande de ${name}`); }} />
      )}
      {ordersOpen && (
        <OrdersPage session={session} onClose={() => setOrdersOpen(false)}
          onAdd={(o) => { setCart(new Map()); setAddTarget(o); setOrdersOpen(false); }}
          onReceipt={(id) => { setOrdersOpen(false); setReceiptId(id); }} />
      )}
      {install.sheet}
      {receiptId && <ReceiptView orderId={receiptId} onClose={() => setReceiptId(null)} />}

      <Sheet open={menu} onClose={() => setMenu(false)} title={user.name} subtitle={`Caisse ouverte depuis ${time(session.opened_at)}`}>
        <div className="space-y-2 pb-2">
          <MenuRow icon={<Lock size={19} />} label="Fermer la caisse" onClick={() => { setMenu(false); onCloseCash(); }} />
          <MenuRow icon={<LogOut size={19} />} label="Se déconnecter" onClick={async () => { setMenu(false); await logout(); }} />
          {!install.state.installed && <MenuRow icon={<Download size={19} />} label="Installer l'application" onClick={() => { setMenu(false); void install.run(); }} />}
        </div>
        <p className="py-2 text-center text-xs text-ink-3">Votre caisse reste ouverte. Les ventes partiront dès qu'il y aura du réseau.</p>
      </Sheet>
    </div>
  );
}

function MenuRow({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex h-14 w-full items-center gap-3 rounded-2xl bg-canvas px-4 text-left font-semibold active:bg-line">
      <span className="text-ink-2">{icon}</span>{label}
    </button>
  );
}

/** Feuille de commande : panier, client, puis Encaisser ou En attente */
function CheckoutSheet({ lines, total, session, addTarget, setQty, onClose, onClear, onPaid, onParked, onAdded }: {
  lines: CartLine[]; total: number; session: CashSession; addTarget: Order | null;
  setQty: (id: string, q: number) => void; onClose: () => void; onClear: () => void;
  onPaid: (orderId: string) => void; onParked: (name: string) => void; onAdded: (name: string) => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [step, setStep] = useState<'cart' | 'pay'>('cart');
  const [busy, setBusy] = useState(false);
  const ok = !!name.trim();

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };

  if (step === 'pay') {
    return (
      <Sheet onClose={() => setStep('cart')} title="Moyen de paiement" subtitle={`${name.trim()} · ${fcfa(total)}`}>
        <div className="pb-2 pt-1">
          <PaymentPicker disabled={busy} onPick={(pay: Payment) => run(async () => {
            const o = await createOrder(session, name, phone, lines);
            await billOrder(o.id, pay);
            onPaid(o.id);
          })} />
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet onClose={onClose} title={addTarget ? `Ajouter pour ${addTarget.customer_name}` : 'Commande'}
      footer={
        <>
          <div className="mb-3 flex items-baseline justify-between">
            <span className="text-sm font-medium text-ink-3">Total</span>
            <span className="tnum text-2xl font-bold tracking-tight">{fcfa(total)}</span>
          </div>
          {addTarget ? (
            <Btn size="lg" className="w-full" disabled={busy} onClick={() => run(async () => { await addToOrder(addTarget, lines); onAdded(addTarget.customer_name); })}>
              Ajouter à la commande
            </Btn>
          ) : (
            <div className="grid grid-cols-[1fr_1.4fr] gap-2">
              <Btn size="lg" variant="secondary" disabled={busy || !ok}
                onClick={() => run(async () => { await createOrder(session, name, phone, lines); onParked(name.trim()); })}>En attente</Btn>
              <Btn size="lg" disabled={busy || !ok} onClick={() => setStep('pay')}>Encaisser</Btn>
            </div>
          )}
        </>
      }>
      <ul className="divide-y divide-line">
        {lines.map((l) => (
          <li key={l.product.id} className="flex items-center gap-3 py-3">
            <ProductImage src={l.product.image} name={l.product.name} className="h-12 w-12 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{l.product.name}</div>
              <div className="tnum text-sm text-ink-3">{fcfa(l.product.sale_price * l.qty)}</div>
            </div>
            <Stepper size="sm" value={l.qty} onChange={(n) => setQty(l.product.id, n)} />
          </li>
        ))}
      </ul>
      <button onClick={onClear} className="mb-4 mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-ink-3"><Trash2 size={15} /> Vider</button>

      {!addTarget && (
        <>
          <Field label="Prénom du client">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Obligatoire" autoCapitalize="words" enterKeyHint="next" />
          </Field>
          <Field label="WhatsApp (facultatif)" hint="Pour lui envoyer le reçu">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} placeholder="6XX XX XX XX" inputMode="tel" />
          </Field>
        </>
      )}
    </Sheet>
  );
}
