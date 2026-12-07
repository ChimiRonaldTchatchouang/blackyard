import { FormEvent, useState } from 'react';
import { activateDevice, login, takeNotice, useDevice } from '../lib/auth';
import { IS_DEMO } from '../lib/config';
import { DEMO_ACCOUNTS } from '../lib/demo';
import { Btn, Field, inputCls, Logo, SyncBadge } from '../components/ui';

const Brand = () => (
  <div className="mb-8 text-center">
    <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-3xl border-4 border-brand text-3xl font-black text-brand">BY</div>
    <Logo size="text-2xl" />
  </div>
);

/** E2 — activation du téléphone (une fois) puis connexion sans Internet. Aucun lien de création de compte (RG10). */
export default function Login() {
  const device = useDevice();
  return device ? <PersonLogin /> : <Activation />;
}

function Activation() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await activateDevice(email, password); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 py-10 fade-in">
      <Brand />
      <h1 className="mb-2 text-2xl font-black">Activer ce téléphone</h1>
      <p className="mb-6 text-sm text-gray-400">
        À faire <b className="text-white">une seule fois</b>, avec Internet.
        Avec le compte <b className="text-white">gérant</b> : téléphone du gérant.
        Avec le compte <b className="text-white">caisse</b> : téléphone d'un serveur.
        Ensuite l'application marche sans Internet.
      </p>
      <form onSubmit={submit}>
        <Field label="E-mail du compte">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} placeholder="caisse@blackyard.cm" />
        </Field>
        <Field label="Mot de passe">
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
        </Field>
        {error && <p className="mb-3 rounded-xl bg-alert/20 p-3 text-sm text-red-200">{error}</p>}
        <Btn type="submit" big className="mt-2 w-full" disabled={busy}>{busy ? 'Activation…' : 'Activer'}</Btn>
      </form>
    </div>
  );
}

function PersonLogin() {
  const device = useDevice()!;
  const [id, setId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(takeNotice());
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await login(id, password); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 py-10 fade-in">
      <Brand />
      <div className="mb-6 flex items-center justify-between rounded-2xl bg-ink-800 px-4 py-3 text-sm">
        <span className="text-gray-300">{device.mode === 'gerant' ? 'Téléphone du gérant' : 'Téléphone de caisse'}</span>
        <SyncBadge />
      </div>
      <form onSubmit={submit}>
        <Field label="Identifiant">
          <input autoCapitalize="none" autoCorrect="off" autoComplete="username" required value={id} onChange={(e) => setId(e.target.value)} className={inputCls} placeholder="ex. aicha" />
        </Field>
        <Field label="Mot de passe">
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
        </Field>
        {error && <p className="mb-3 rounded-xl bg-alert/20 p-3 text-sm text-red-200">{error}</p>}
        <Btn type="submit" big className="mt-2 w-full" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</Btn>
      </form>
      <p className="mt-4 text-center text-xs text-gray-500">Fonctionne avec ou sans Internet</p>
      {IS_DEMO && (
        <div className="mt-6 rounded-2xl bg-ink-800 p-4 text-sm text-gray-300">
          <p className="mb-2 font-semibold text-brand">Mode démo — comptes d'essai</p>
          {DEMO_ACCOUNTS.map((a) => (
            <button key={a.login} type="button" onClick={() => { setId(a.login); setPassword(a.password); }}
              className="mb-1 block w-full rounded-lg bg-ink-700 px-3 py-2 text-left">
              {a.role === 'gerant' ? 'Gérant' : 'Caissier'} · {a.login} · {a.password}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
