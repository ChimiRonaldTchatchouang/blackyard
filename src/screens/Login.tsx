import { FormEvent, InputHTMLAttributes, ReactNode, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Smartphone, Store, User, WifiOff } from 'lucide-react';
import { activateDevice, login, takeNotice, useDevice } from '../lib/auth';
import { IS_DEMO } from '../lib/config';
import { DEMO_ACCOUNTS } from '../lib/demo';
import { Btn, Logo, SyncBadge } from '../components/ui';
import { InstallCard } from '../components/install';
import { useInstall } from '../lib/install';

/** E2 — activation du téléphone (une fois) puis connexion, avec ou sans Internet. Aucune inscription (RG10). */
export default function Login() {
  const device = useDevice();
  return device ? <PersonLogin /> : <Activation />;
}

/** Mise en page : bandeau sombre en haut sur téléphone, deux colonnes sur grand écran */
function Shell({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-col bg-ink lg:flex-row">
      <aside className="relative overflow-hidden px-6 pb-16 pt-10 safe-t lg:flex lg:w-1/2 lg:flex-col lg:justify-center lg:px-16 lg:pb-10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-72 w-72 rounded-full bg-brand/10 blur-3xl" />
        <div className="relative">
          <Logo light />
          <h1 className="mt-8 text-[30px] font-bold leading-tight tracking-tight text-white lg:text-5xl">{title}</h1>
          <p className="mt-2 max-w-sm text-[15px] text-white/60">{text}</p>
        </div>
      </aside>
      <main className="relative -mt-8 flex flex-1 flex-col rounded-t-[32px] bg-white px-6 pb-8 pt-8 lg:mt-0 lg:items-center lg:justify-center lg:rounded-none lg:bg-canvas">
        <div className="w-full max-w-sm lg:rounded-[32px] lg:bg-white lg:p-10 lg:shadow-float">{children}</div>
      </main>
    </div>
  );
}

function Input({ icon, right, ...p }: InputHTMLAttributes<HTMLInputElement> & { icon: ReactNode; right?: ReactNode }) {
  return (
    <div className="relative mb-3">
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-4">{icon}</span>
      <input {...p} className="h-14 w-full rounded-2xl border border-line bg-canvas pl-12 pr-12 text-[16px] outline-none transition placeholder:text-ink-4 focus:border-ink focus:bg-white focus:ring-4 focus:ring-ink/5" />
      {right && <span className="absolute right-2 top-1/2 -translate-y-1/2">{right}</span>}
    </div>
  );
}

function Password({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [show, setShow] = useState(false);
  return (
    <Input icon={<Lock size={19} />} type={show ? 'text' : 'password'} autoComplete="current-password" required placeholder="Mot de passe"
      value={value} onChange={(e) => onChange(e.target.value)}
      right={<button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Masquer' : 'Afficher'} className="flex h-10 w-10 items-center justify-center rounded-full text-ink-3 active:bg-black/5">{show ? <EyeOff size={19} /> : <Eye size={19} />}</button>} />
  );
}

const ErrorBox = ({ msg }: { msg: string }) => msg ? <p className="mb-3 rounded-2xl bg-alert-soft px-4 py-3 text-sm font-medium text-alert">{msg}</p> : null;

function Activation() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await activateDevice(email, password); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Activer ce téléphone" text="Une seule fois, avec Internet. Ensuite, l'application fonctionne même sans réseau.">
      <ActivationInstall />
      <div className="mb-6 grid grid-cols-2 gap-2">
        {[{ i: <Store size={18} />, t: 'Compte gérant', d: 'Téléphone du patron' }, { i: <Smartphone size={18} />, t: 'Compte caisse', d: 'Téléphone d\'un serveur' }].map((o) => (
          <div key={o.t} className="rounded-2xl border border-line p-3">
            <div className="mb-2 text-ink-2">{o.i}</div>
            <div className="text-sm font-semibold">{o.t}</div>
            <div className="text-xs text-ink-3">{o.d}</div>
          </div>
        ))}
      </div>
      <form onSubmit={submit}>
        <Input icon={<Mail size={19} />} type="email" required placeholder="E-mail du compte" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Password value={password} onChange={setPassword} />
        <ErrorBox msg={error} />
        <Btn type="submit" size="lg" className="mt-2 w-full" disabled={busy}>{busy ? 'Activation…' : 'Activer'}</Btn>
      </form>
    </Shell>
  );
}

function ActivationInstall() {
  const s = useInstall();
  if (s.installed) return null;
  return (
    <div className="mb-6">
      <InstallCard step="Étape 1" />
      <p className="mt-5 text-[11px] font-semibold uppercase tracking-wide text-brand-ink">Étape 2 · Activer</p>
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
    setBusy(true); setError('');
    try { await login(id, password); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Bon retour" text="Connectez-vous pour ouvrir votre caisse.">
      <div className="mb-6 flex items-center justify-between">
        <span className="inline-flex items-center gap-2 text-sm font-medium text-ink-2">
          {device.mode === 'gerant' ? <Store size={16} /> : <Smartphone size={16} />}
          {device.mode === 'gerant' ? 'Téléphone du gérant' : 'Téléphone de caisse'}
        </span>
        <SyncBadge />
      </div>
      <form onSubmit={submit}>
        <Input icon={<User size={19} />} autoCapitalize="none" autoCorrect="off" autoComplete="username" required placeholder="Identifiant"
          value={id} onChange={(e) => setId(e.target.value)} />
        <Password value={password} onChange={setPassword} />
        <ErrorBox msg={error} />
        <Btn type="submit" size="lg" className="mt-2 w-full" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</Btn>
      </form>
      <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-ink-3"><WifiOff size={13} /> Fonctionne avec ou sans Internet</p>
      <div className="mt-5"><InstallCard /></div>
      {IS_DEMO && (
        <div className="mt-6 border-t border-line pt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-3">Comptes de démonstration</p>
          <div className="flex flex-wrap gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <button key={a.login} type="button" onClick={() => { setId(a.login); setPassword(a.password); }}
                className="rounded-full border border-line px-3 py-1.5 text-xs font-medium text-ink-2 active:bg-canvas">
                {a.role === 'gerant' ? 'Gérant' : a.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </Shell>
  );
}
