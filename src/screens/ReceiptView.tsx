import { ReactNode, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ChevronDown, MessageCircle, Printer, X } from 'lucide-react';
import { db } from '../lib/db';
import { escposBytes, receiptLines, receiptWhatsApp } from '../lib/receipt';
import { bluetoothSupported, printBluetooth, printRawBT } from '../lib/printer';
import { fcfa, waPhone } from '../lib/format';
import { logAction } from '../lib/actions';
import { useSettings } from '../lib/settings';
import { Btn, IconBtn, toast } from '../components/ui';
import { PAY_UI } from '../components/payment';

/** E6 — confirmation de paiement, reçu, impression Bluetooth et WhatsApp (S10) */
export default function ReceiptView({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [more, setMore] = useState(false);
  const settings = useSettings();
  const data = useLiveQuery(async () => {
    const order = await db.orders.get(orderId);
    const items = await db.order_items.where('order_id').equals(orderId).sortBy('created_at');
    return order ? { order, items } : null;
  }, [orderId]);
  if (!data) return null;
  const { order, items } = data;
  const lines = receiptLines(order, items, settings);

  const print = async () => {
    if (!bluetoothSupported()) { setMore(true); return toast("Bluetooth direct indisponible : utilisez RawBT", 'err'); }
    setBusy(true);
    try {
      await printBluetooth(escposBytes(lines));
      toast('Reçu imprimé');
      await logAction('recu', `Reçu ${order.number} imprimé`);
    } catch (e) {
      const msg = (e as Error).message;
      if (!/cancel/i.test(msg)) { toast(msg, 'err'); setMore(true); }
    } finally { setBusy(false); }
  };
  const whatsapp = async () => {
    window.open(`https://wa.me/${waPhone(order.customer_phone!)}?text=${encodeURIComponent(receiptWhatsApp(order, items, settings))}`, '_blank');
    await logAction('recu', `Reçu ${order.number} envoyé par WhatsApp`);
  };

  return (
    <div className="page-in fixed inset-0 z-50 flex flex-col bg-white">
      <div className="safe-t flex justify-end px-2 pt-2"><IconBtn label="Fermer" onClick={onClose}><X size={22} /></IconBtn></div>
      <div className="flex-1 overflow-y-auto px-6">
        <div className="mx-auto max-w-sm text-center">
          <div className="pop mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-paid text-white"><Check size={32} strokeWidth={3} /></div>
          <p className="text-sm font-medium text-ink-3">Paiement reçu</p>
          <p className="tnum mt-1 text-4xl font-bold tracking-tight">{fcfa(order.total)}</p>
          <p className="mt-2 text-[15px] text-ink-2">{order.customer_name} · {order.payment ? PAY_UI[order.payment].label : ''}</p>
          <p className="text-xs text-ink-4">Reçu n° {order.number}</p>

          <div className="mt-8 grid grid-cols-2 gap-3">
            <ActionTile icon={<Printer size={22} />} label="Imprimer" onClick={print} disabled={busy} />
            <ActionTile icon={<MessageCircle size={22} />} label="WhatsApp" onClick={whatsapp} disabled={!order.customer_phone}
              note={!order.customer_phone ? 'Pas de numéro' : undefined} />
          </div>

          <button onClick={() => setPreview((p) => !p)} className="mt-6 inline-flex items-center gap-1 text-sm font-medium text-ink-3">
            {preview ? 'Masquer le reçu' : 'Voir le reçu'} <ChevronDown size={16} className={`transition ${preview ? 'rotate-180' : ''}`} />
          </button>
          {preview && (
            <pre id="print-area" style={{ width: `calc(${settings.width}ch + 2rem)` }}
              className={`fade-in mx-auto mt-3 max-w-full overflow-x-auto whitespace-pre rounded-2xl border border-line bg-white p-4 text-left font-mono leading-snug text-ink ${settings.width > 32 ? 'text-[10.5px]' : 'text-[12px]'}`}>
              {lines.join('\n')}
            </pre>
          )}

          {more ? (
            <div className="mt-4 grid grid-cols-2 gap-2 fade-in">
              <Btn variant="soft" size="sm" onClick={() => printRawBT(escposBytes(lines))}>Via RawBT</Btn>
              <Btn variant="soft" size="sm" onClick={() => { setPreview(true); setTimeout(() => window.print(), 50); }}>Impression système</Btn>
            </div>
          ) : (
            <div><button onClick={() => setMore(true)} className="mt-3 text-xs font-medium text-ink-4 underline-offset-2 active:underline">Autres façons d'imprimer</button></div>
          )}
        </div>
      </div>
      <div className="safe-b mx-auto w-full max-w-sm px-6 pb-6 pt-3">
        <Btn size="lg" className="w-full" onClick={onClose}>Nouvelle vente</Btn>
      </div>
    </div>
  );
}

function ActionTile({ icon, label, onClick, disabled, note }: { icon: ReactNode; label: string; onClick: () => void; disabled?: boolean; note?: string }) {
  return (
    <button onClick={onClick} disabled={disabled}
      className="flex h-24 flex-col items-center justify-center gap-1.5 rounded-2xl border border-line bg-canvas font-semibold transition active:scale-[.98] disabled:opacity-40">
      {icon}<span className="text-[15px]">{label}</span>
      {note && <span className="-mt-1 text-[11px] font-normal text-ink-3">{note}</span>}
    </button>
  );
}
