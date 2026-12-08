import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { bootAuth, deviceNeedsReactivation, useDevice, useUser } from './lib/auth';
import { db } from './lib/db';
import { Toaster } from './components/ui';
import { UpdateBanner } from './components/install';
import Login from './screens/Login';
import CashScreen from './screens/CashScreen';
import SaleScreen from './screens/SaleScreen';
import ManagerApp from './screens/ManagerApp';

/** Parcours : activation (une fois) → connexion → caissier (caisse puis vente) ou gérant */
export default function App() {
  const [ready, setReady] = useState(false);
  const user = useUser();
  const device = useDevice();

  useEffect(() => {
    const start = Date.now();
    bootAuth().finally(() => setTimeout(() => setReady(true), Math.max(0, 700 - (Date.now() - start))));
  }, []);

  if (!ready) return <Splash />;
  return (
    <>
      <Toaster />
      <UpdateBanner />
      {device && deviceNeedsReactivation() && (
        <div className="safe-t bg-wait px-4 py-2 text-center text-xs font-semibold text-white">
          Synchronisation en pause : le gérant doit réactiver ce téléphone. Vos ventes restent enregistrées.
        </div>
      )}
      {!user || !device ? <Login /> : user.role === 'gerant' ? <ManagerApp user={user} /> : <ServerApp userId={user.id} />}
    </>
  );
}

function Splash() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-ink fade-in">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand text-xl font-black text-ink">BY</div>
      <div className="text-lg font-bold tracking-tight text-white">Black Yard</div>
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
