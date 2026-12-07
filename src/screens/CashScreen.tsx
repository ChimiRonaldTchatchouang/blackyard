import { useState } from 'react';
import { closeCash, openCash } from '../lib/actions';
import { logout, useUser } from '../lib/auth';
import type { CashSession } from '../lib/types';
import { Btn, Field, NumInput, SyncBadge, toast } from '../components/ui';

/** E3 — ouverture (S2) et fermeture (S11) de caisse */
export default function CashScreen({ mode, session, onBack, onDone }: { mode: 'open' | 'close'; session?: CashSession; onBack?: () => void; onDone?: () => void }) {
  const user = useUser()!;
  const [beers, setBeers] = useState('');
  const [cash, setCash] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const submit = async () => {
    if (beers === '' || (mode === 'close' && cash === '')) return toast('Remplissez tous les champs', 'err');
    setBusy(true);
    try {
      if (mode === 'open') {
        const { diff } = await openCash(Number(beers));
        toast(diff === 0 ? 'Caisse ouverte' : 'Caisse ouverte — écart signalé au gérant', diff === 0 ? 'ok' : 'err');
      } else {
        const r = await closeCash(session!, Number(beers), Number(cash));
        setResult(r.dB === 0 && r.dC === 0 ? 'Caisse fermée sans écart. Bon repos !' : 'Caisse fermée. Un écart a été signalé au gérant.');
      }
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-4 px-6 text-center fade-in">
        <p className="text-xl font-bold">{result}</p>
        <Btn big onClick={onDone}>Rouvrir une caisse</Btn>
        <Btn big variant="ghost" onClick={() => void logout()}>Se déconnecter</Btn>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-full max-w-sm flex-col px-6 py-6 fade-in">
      <div className="mb-8 flex items-center justify-between">
        {onBack ? <button onClick={onBack} className="text-gray-300">← Retour</button> : <span className="text-gray-300">Bonjour {user.name}</span>}
        <SyncBadge />
      </div>
      <h1 className="mb-2 text-3xl font-black">{mode === 'open' ? 'Ouvrir la caisse' : 'Fermer la caisse'}</h1>
      <p className="mb-8 text-gray-400">
        {mode === 'open' ? 'Comptez toutes les bières présentes avant de commencer.' : 'Comptez les bières restantes et les espèces dans la caisse.'}
      </p>
      <Field label="Nombre de bières">
        <NumInput value={beers} onChange={setBeers} autoFocus placeholder="0" className="h-16 text-2xl font-bold" />
      </Field>
      {mode === 'close' && (
        <Field label="Espèces comptées (FCFA)">
          <NumInput value={cash} onChange={setCash} placeholder="0" className="h-16 text-2xl font-bold" />
        </Field>
      )}
      <Btn big className="mt-4 w-full" onClick={submit} disabled={busy}>Valider</Btn>
      {mode === 'open' && <button onClick={() => void logout()} className="mt-auto pt-10 text-sm text-gray-400">Se déconnecter</button>}
    </div>
  );
}
