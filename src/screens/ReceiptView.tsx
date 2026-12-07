import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { escposBytes, receiptLines, receiptWhatsApp } from '../lib/receipt';
import { bluetoothSupported, printBluetooth, printRawBT } from '../lib/printer';
import { waPhone } from '../lib/format';
import { logAction } from '../lib/actions';
import { Btn, toast } from '../components/ui';
import { useSettings } from '../lib/settings';

/** E6 — aperçu du reçu, impression Bluetooth et envoi WhatsApp (S10, RG2) */
export default function ReceiptView({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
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
    setBusy(true);
    try {
      await printBluetooth(escposBytes(lines));
      toast('Reçu imprimé');
      await logAction('recu', `Reçu ${order.number} imprimé`);
    } catch (e) {
      const msg = (e as Error).message;
      if (!/cancel/i.test(msg)) toast(msg, 'err');
    } finally {
      setBusy(false);
    }
  };

  const whatsapp = async () => {
    const url = `https://wa.me/${waPhone(order.customer_phone!)}?text=${encodeURIComponent(receiptWhatsApp(order, items, settings))}`;
    window.open(url, '_blank');
    await logAction('recu', `Reçu ${order.number} envoyé par WhatsApp`);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink fade-in">
      <div className="flex items-center justify-between p-4">
        <div>
          <div className="text-sm text-green-400 font-semibold">● Payée</div>
          <h2 className="text-xl font-bold">Reçu {order.number}</h2>
        </div>
        <button onClick={onClose} className="h-10 w-10 rounded-full bg-ink-700 text-xl" aria-label="Fermer">×</button>
      </div>
      <div className="flex-1 overflow-y-auto px-4">
        <pre id="print-area" style={{ width: `calc(${settings.width}ch + 2rem)` }}
          className={`mx-auto max-w-full overflow-x-auto whitespace-pre rounded-xl bg-white p-4 font-mono leading-snug text-black ${settings.width > 32 ? 'text-[10.5px]' : 'text-[12px]'}`}>
          {lines.join('\n')}
        </pre>
      </div>
      <div className="grid gap-3 p-4 pb-6">
        <div className="grid grid-cols-2 gap-3">
          <Btn big onClick={print} disabled={busy || !bluetoothSupported()}>Imprimer</Btn>
          <Btn big variant="success" onClick={whatsapp} disabled={!order.customer_phone}>WhatsApp</Btn>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Btn variant="dark" onClick={() => printRawBT(escposBytes(lines))}>Via RawBT</Btn>
          <Btn variant="dark" onClick={() => window.print()}>Impression système</Btn>
        </div>
        {!order.customer_phone && <p className="text-center text-xs text-gray-400">Pas de numéro client : WhatsApp indisponible</p>}
        <Btn big variant="ghost" onClick={onClose}>Nouvelle vente</Btn>
      </div>
    </div>
  );
}
