import { FormEvent, useState } from 'react';
import { login, takeLogoutReason } from '../lib/auth';
import { IS_DEMO } from '../lib/config';
import { DEMO_ACCOUNTS } from '../lib/demo';
import { Btn, Field, inputCls, Logo } from '../components/ui';

/** E2 — aucun lien de création de compte (RG10) */
export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(takeLogoutReason());
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-6 py-10 fade-in">
      <div className="mb-10 text-center">
        <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-3xl border-4 border-brand text-3xl font-black text-brand">BY</div>
        <Logo size="text-2xl" />
      </div>
      <form onSubmit={submit}>
        <Field label="E-mail">
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} placeholder="vous@exemple.com" />
        </Field>
        <Field label="Mot de passe">
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
        </Field>
        {error && <p className="mb-3 rounded-xl bg-alert/20 p-3 text-sm text-red-200">{error}</p>}
        <Btn type="submit" big className="mt-2 w-full" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</Btn>
      </form>
      {IS_DEMO && (
        <div className="mt-8 rounded-2xl bg-ink-800 p-4 text-sm text-gray-300">
          <p className="mb-2 font-semibold text-brand">Mode démo — comptes d'essai</p>
          {DEMO_ACCOUNTS.map((a) => (
            <button key={a.email} type="button" onClick={() => { setEmail(a.email); setPassword(a.password); }}
              className="mb-1 block w-full rounded-lg bg-ink-700 px-3 py-2 text-left">
              {a.role === 'gerant' ? 'Gérant' : 'Serveur'} · {a.email} · {a.password}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
