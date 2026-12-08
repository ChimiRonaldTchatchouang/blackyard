import { ReactNode, useState } from 'react';
import { Beer, Banknote, ChevronLeft, LogOut, CheckCircle2, AlertTriangle } from 'lucide-react';
import { closeCash, openCash } from '../lib/actions';
import { logout, useUser } from '../lib/auth';
import type { CashSession } from '../lib/types';
import { Avatar, Btn, IconBtn, SyncBadge, toast } from '../components/ui';

/** E3 — ouverture (S2) et fermeture (S11). Le caissier ne voit jamais les chiffres attendus. */
export default function CashScreen({ mode, session, onBack, onDone }: { mode: 'open' | 'close'; session?: CashSession; onBack?: () => void; onDone?: () => void }) {
  const user = useUser()!;
  const [beers, setBeers] = useState('');
  const [cash, setCash] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'ok' | 'gap' | null>(null);
  const ready = beers !== '' && (mode === 'open' || cash !== '');

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      if (mode === 'open') {
        const { diff } = await openCash(Number(beers));
        toast(diff === 0 ? 'Caisse ouverte, bonnes ventes !' : 'Caisse ouverte. Écart signalé au gérant.', diff === 0 ? 'ok' : 'err');
      } else {
        const r = await closeCash(session!, Number(beers), Number(cash));
        setResult(r.dB === 0 && r.dC === 0 ? 'ok' : 'gap');
      }
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center bg-white px-6 text-center fade-in">
        <div className={`mb-5 flex h-16 w-16 items-center justify-center rounded-full ${result === 'ok' ? 'bg-paid-soft text-paid' : 'bg-wait-soft text-wait'}`}>
          {result === 'ok' ? <CheckCircle2 size={32} /> : <AlertTriangle size={30} />}
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Caisse fermée</h1>
        <p className="mt-2 max-w-xs text-ink-3">{result === 'ok' ? 'Aucun écart. Merci et bon repos !' : 'Un écart a été transmis au gérant.'}</p>
        <div className="mt-8 w-full max-w-xs space-y-3">
          <Btn size="lg" className="w-full" onClick={onDone}>Ouvrir une nouvelle caisse</Btn>
          <Btn size="lg" variant="secondary" className="w-full" onClick={() => void logout()}>Se déconnecter</Btn>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col bg-white">
      <header className="safe-t">
        <div className="mx-auto flex h-14 max-w-md items-center justify-between px-3">
          {onBack ? <IconBtn label="Retour" onClick={onBack}><ChevronLeft size={22} /></IconBtn> : (
            <div className="flex items-center gap-2.5 pl-1"><Avatar name={user.name} size={32} /><span className="font-semibold">{user.name}</span></div>
          )}
          <div className="flex items-center gap-1">
            <SyncBadge />
            {!onBack && <IconBtn label="Se déconnecter" onClick={() => void logout()}><LogOut size={19} /></IconBtn>}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md flex-1 px-6 pt-6">
        <p className="text-sm font-medium text-brand-ink">{mode === 'open' ? 'Début de service' : 'Fin de service'}</p>
        <h1 className="mt-1 text-[28px] font-bold leading-tight tracking-tight">{mode === 'open' ? 'Ouvrir la caisse' : 'Fermer la caisse'}</h1>
        <p className="mt-2 text-[15px] text-ink-3">
          {mode === 'open' ? 'Comptez toutes les bières présentes avant la première vente.' : 'Comptez les bières restantes et les espèces dans la caisse.'}
        </p>

        <div className="mt-8 space-y-4">
          <BigNumber icon={<Beer size={20} />} label="Bières comptées" value={beers} onChange={setBeers} autoFocus />
          {mode === 'close' && <BigNumber icon={<Banknote size={20} />} label="Espèces en caisse" suffix="FCFA" value={cash} onChange={setCash} />}
        </div>
      </main>

      <footer className="safe-b sticky bottom-0 mx-auto w-full max-w-md bg-white px-6 pb-6 pt-3">
        <Btn size="lg" className="w-full" onClick={submit} disabled={busy || !ready}>{mode === 'open' ? 'Ouvrir la caisse' : 'Fermer la caisse'}</Btn>
      </footer>
    </div>
  );
}

function BigNumber({ icon, label, value, onChange, suffix, autoFocus }: { icon: ReactNode; label: string; value: string; onChange: (v: string) => void; suffix?: string; autoFocus?: boolean }) {
  return (
    <label className="block rounded-3xl border border-line bg-canvas p-4 transition focus-within:border-ink focus-within:bg-white">
      <span className="flex items-center gap-2 text-sm font-medium text-ink-2">{icon}{label}</span>
      <div className="mt-2 flex items-baseline gap-2">
        <input inputMode="numeric" pattern="[0-9]*" autoFocus={autoFocus} placeholder="0" value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))}
          className="tnum w-full bg-transparent text-4xl font-bold tracking-tight outline-none placeholder:text-ink-4" />
        {suffix && <span className="text-sm font-semibold text-ink-3">{suffix}</span>}
      </div>
    </label>
  );
}
