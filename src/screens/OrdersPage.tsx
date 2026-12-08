import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ClipboardList, Plus, Receipt } from 'lucide-react';
import { db } from '../lib/db';
import { billOrder, cancelOrder } from '../lib/actions';
import { fcfa, time } from '../lib/format';
import type { CashSession, Order } from '../lib/types';
import { Badge, Btn, Card, Empty, inputCls, Page, Segmented, Sheet, toast } from '../components/ui';
import { PAY_UI, PaymentPicker } from '../components/payment';

const REASONS = ['Client parti', 'Erreur de saisie', 'Produit indisponible'];

/** Commandes de la caisse : en cours (ajouter, encaisser, annuler) et terminées (reçus) — S6 à S9 */
export default function OrdersPage({ session, onClose, onAdd, onReceipt }: {
  session: CashSession; onClose: () => void; onAdd: (o: Order) => void; onReceipt: (id: string) => void;
}) {
  const [tab, setTab] = useState<'open' | 'done'>('open');
  const [billing, setBilling] = useState<Order | null>(null);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [reason, setReason] = useState('');
  const data = useLiveQuery(async () => {
    const orders = (await db.orders.where('session_id').equals(session.id).toArray()).sort((a, b) => b.created_at.localeCompare(a.created_at));
    const items = await db.order_items.where('order_id').anyOf(orders.map((o) => o.id)).toArray();
    return { orders, items };
  }, [session.id], { orders: [] as Order[], items: [] });

  const open = data.orders.filter((o) => o.status === 'en_attente');
  const done = data.orders.filter((o) => o.status !== 'en_attente');
  const list = tab === 'open' ? open : done;
  const summary = (id: string) => {
    const m = new Map<string, number>();
    data.items.filter((i) => i.order_id === id).forEach((i) => m.set(i.product_name, (m.get(i.product_name) ?? 0) + i.qty));
    return [...m].map(([n, q]) => `${q} ${n}`).join(' · ');
  };

  return (
    <Page title="Commandes" onBack={onClose}>
      <Segmented className="mb-4" value={tab} onChange={setTab}
        items={[{ id: 'open', label: `En cours${open.length ? ` (${open.length})` : ''}` }, { id: 'done', label: 'Terminées' }]} />
      {!list.length && <Empty icon={<ClipboardList size={22} />} title={tab === 'open' ? 'Aucune commande en cours' : 'Aucune vente pour l\'instant'}
        text={tab === 'open' ? 'Les commandes mises « En attente » apparaissent ici.' : undefined} />}
      <div className="space-y-3">
        {list.map((o) => (
          <Card key={o.id} className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-[17px] font-semibold">{o.customer_name}</div>
                <div className="text-xs text-ink-3">{time(o.created_at)} · n° {o.number}</div>
              </div>
              <div className="text-right">
                <div className="tnum text-[17px] font-bold">{fcfa(o.total)}</div>
                {o.status === 'en_attente' && <Badge tone="wait">En attente</Badge>}
                {o.status === 'payee' && <Badge tone="paid">{PAY_UI[o.payment!].short}</Badge>}
                {o.status === 'annulee' && <Badge tone="alert">Annulée</Badge>}
              </div>
            </div>
            <p className="mt-2 line-clamp-2 text-sm text-ink-2">{summary(o.id)}</p>
            {o.status === 'annulee' && o.cancel_reason && <p className="mt-1 text-xs text-ink-3">Motif : {o.cancel_reason}</p>}
            {o.status === 'en_attente' && (
              <div className="mt-4 flex gap-2">
                <Btn variant="soft" size="sm" className="flex-1" icon={<Plus size={16} />} onClick={() => onAdd(o)}>Ajouter</Btn>
                <Btn variant="ghost" size="sm" className="text-alert" onClick={() => { setReason(''); setCancelling(o); }}>Annuler</Btn>
                <Btn size="sm" className="flex-[1.3]" onClick={() => setBilling(o)}>Encaisser</Btn>
              </div>
            )}
            {o.status === 'payee' && (
              <Btn variant="soft" size="sm" className="mt-4 w-full" icon={<Receipt size={16} />} onClick={() => onReceipt(o.id)}>Reçu</Btn>
            )}
          </Card>
        ))}
      </div>

      <Sheet open={!!billing} onClose={() => setBilling(null)} title={`Encaisser ${billing?.customer_name ?? ''}`} subtitle={fcfa(billing?.total ?? 0)}>
        <div className="pb-2 pt-1">
          <PaymentPicker onPick={async (pay) => {
            try { const id = billing!.id; await billOrder(id, pay); setBilling(null); onReceipt(id); }
            catch (e) { toast((e as Error).message, 'err'); }
          }} />
        </div>
      </Sheet>

      <Sheet open={!!cancelling} onClose={() => setCancelling(null)} title="Annuler la commande"
        subtitle={`${cancelling?.customer_name ?? ''} · ${fcfa(cancelling?.total ?? 0)} — le gérant sera prévenu`}
        footer={<Btn size="lg" variant="danger" className="w-full" disabled={!reason.trim()} onClick={async () => {
          try { await cancelOrder(cancelling!.id, reason); setCancelling(null); toast('Commande annulée'); }
          catch (e) { toast((e as Error).message, 'err'); }
        }}>Confirmer l'annulation</Btn>}>
        <p className="mb-2 text-[13px] font-medium text-ink-2">Motif</p>
        <div className="mb-3 flex flex-wrap gap-2">
          {REASONS.map((r) => (
            <button key={r} onClick={() => setReason(r)}
              className={`rounded-full px-3.5 py-2 text-sm font-medium ${reason === r ? 'bg-ink text-white' : 'border border-line text-ink-2'}`}>{r}</button>
          ))}
        </div>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="Ou écrivez le motif"
          className={`${inputCls} h-auto py-3`} />
      </Sheet>
    </Page>
  );
}
