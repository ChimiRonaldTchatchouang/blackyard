import { Banknote, ChevronRight, Smartphone } from 'lucide-react';
import type { Payment } from '../lib/types';

export const PAY_UI: Record<Payment, { label: string; short: string; dot: string; icon: JSX.Element }> = {
  especes: { label: 'Espèces', short: 'Espèces', dot: 'bg-paid-soft text-paid', icon: <Banknote size={20} /> },
  om: { label: 'Orange Money', short: 'OM', dot: 'bg-[#FFF0E5] text-[#FF6600]', icon: <Smartphone size={20} /> },
  momo: { label: 'MTN Mobile Money', short: 'MoMo', dot: 'bg-[#FFF8D6] text-[#B88A00]', icon: <Smartphone size={20} /> }
};

/** Choix du moyen de paiement : trois grandes lignes faciles à toucher */
export function PaymentPicker({ onPick, disabled }: { onPick: (p: Payment) => void; disabled?: boolean }) {
  return (
    <div className="space-y-2">
      {(Object.keys(PAY_UI) as Payment[]).map((id) => {
        const p = PAY_UI[id];
        return (
          <button key={id} disabled={disabled} onClick={() => onPick(id)}
            className="flex h-16 w-full items-center gap-3 rounded-2xl border border-line bg-white px-4 text-left transition active:scale-[.99] active:bg-canvas disabled:opacity-40">
            <span className={`flex h-10 w-10 items-center justify-center rounded-full ${p.dot}`}>{p.icon}</span>
            <span className="flex-1 text-[16px] font-semibold">{p.label}</span>
            <ChevronRight size={20} className="text-ink-4" />
          </button>
        );
      })}
    </div>
  );
}
