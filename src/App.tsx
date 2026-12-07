import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { bootAuth, deviceNeedsReactivation, useDevice, useUser } from './lib/auth';
import { db } from './lib/db';
import { Logo, Toaster } from './components/ui';
import Login from './screens/Login';
import CashScreen from './screens/CashScreen';
import SaleScreen from './screens/SaleScreen';
import ManagerApp from './screens/ManagerApp';

/** Parcours : splash → connexion → (serveur) ouverture de caisse ou vente / (gérant) tableau de bord */
export default function App() {
  const [ready, setReady] = useState(false);
  const user = useUser();
  const device = useDevice();

  useEffect(() => {
    const start = Date.now();
    bootAuth().finally(() => setTimeout(() => setReady(true), Math.max(0, 900 - (Date.now() - start))));
  }, []);

  if (!ready) return <Splash />;
  return (
    <>
      <Toaster />
      {device && deviceNeedsReactivation() && (
        <div className="bg-wait px-4 py-2 text-center text-xs font-semibold text-black">
          Synchronisation suspendue : le gérant doit réactiver ce téléphone (Gestion → Téléphone). Les ventes restent enregistrées.
        </div>
      )}
      {!user || !device ? <Login /> : user.role === 'gerant' ? <ManagerApp user={user} /> : <ServerApp userId={user.id} />}
    </>
  );
}

function Splash() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 fade-in">
      <div className="flex h-24 w-24 items-center justify-center rounded-3xl border-4 border-brand text-4xl font-black text-brand">BY</div>
      <Logo />
    </div>
  );
}

function ServerApp({ userId }: { userId: string }) {
  const [closing, setClosing] = useState(false);
  const session = useLiveQuery(
    () => db.cash_sessions.where('user_id').equals(userId).filter((s) => s.status === 'ouverte').first(),
    [userId], null
  );
  if (session === null) return null;
  // RG1 : pas de vente sans caisse ouverte
  if (!session) return <CashScreen mode="open" />;
  if (closing) return <CashScreen mode="close" session={session} onBack={() => setClosing(false)} onDone={() => setClosing(false)} />;
  return <SaleScreen session={session} onCloseCash={() => setClosing(true)} />;
}
