import { ReactNode, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { subscribeSync, syncNow, syncState } from '../lib/sync';
import { IS_DEMO } from '../lib/config';
import { time } from '../lib/format';

export function Btn({ children, onClick, variant = 'primary', className = '', disabled, type = 'button', big }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'ghost' | 'danger' | 'success' | 'warn' | 'dark';
  className?: string; disabled?: boolean; type?: 'button' | 'submit'; big?: boolean;
}) {
  const styles = {
    primary: 'bg-brand text-black active:bg-brand-dark',
    ghost: 'bg-transparent border border-ink-500 text-white active:bg-ink-700',
    danger: 'bg-alert text-white active:opacity-80',
    success: 'bg-paid text-white active:opacity-80',
    warn: 'bg-wait text-white active:opacity-80',
    dark: 'bg-ink-700 text-white active:bg-ink-600'
  }[variant];
  return (
    <button type={type} disabled={disabled} onClick={onClick}
      className={`${styles} ${big ? 'h-16 text-lg' : 'h-12'} rounded-2xl px-4 font-semibold transition-transform duration-100 active:scale-[.98] disabled:opacity-40 ${className}`}>
      {children}
    </button>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 fade-in sm:items-center" onClick={onClose}>
      <div className={`slide-up max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-ink-800 p-5 pb-8 sm:rounded-3xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}
        onClick={(e) => e.stopPropagation()}>
        {title && (
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-bold">{title}</h2>
            <button onClick={onClose} className="h-10 w-10 rounded-full bg-ink-700 text-xl" aria-label="Fermer">×</button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 block text-sm text-gray-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-gray-400">{hint}</span>}
    </label>
  );
}

export const inputCls = 'h-12 w-full rounded-xl border border-ink-500 bg-ink-700 px-3 text-white placeholder-gray-500 outline-none focus:border-brand';

export function NumInput({ value, onChange, placeholder, autoFocus, className = '' }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; className?: string }) {
  return (
    <input inputMode="numeric" pattern="[0-9]*" autoFocus={autoFocus} placeholder={placeholder} value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))} className={`${inputCls} ${className}`} />
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="no-scrollbar flex gap-2 overflow-x-auto">
      {tabs.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)}
          className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${value === t.id ? 'bg-brand text-black' : 'bg-ink-700 text-gray-300'}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Indicateur réseau + nombre d'opérations en attente d'envoi */
export function SyncBadge() {
  const [, force] = useState(0);
  useEffect(() => { const off = subscribeSync(() => force((n) => n + 1)); return () => { off(); }; }, []);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    window.addEventListener('online', f);
    window.addEventListener('offline', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, []);
  const pending = useLiveQuery(() => db.outbox.count(), [], 0);
  if (IS_DEMO) return <span className="rounded-full bg-ink-700 px-3 py-1 text-xs text-gray-300">Mode démo</span>;
  const online = navigator.onLine;
  const color = !online ? 'bg-gray-500' : syncState.lastError ? 'bg-wait' : 'bg-paid';
  const label = !online ? 'Hors ligne' : syncState.syncing ? 'Synchro…' : pending ? `${pending} à envoyer` : 'À jour';
  return (
    <button onClick={() => void syncNow()} className="flex items-center gap-2 rounded-full bg-ink-700 px-3 py-1 text-xs text-gray-200"
      title={syncState.lastSync ? `Dernière synchro ${time(syncState.lastSync)}` : ''}>
      <span className={`h-2 w-2 rounded-full ${color} ${syncState.syncing ? 'animate-pulse' : ''}`} />
      {label}{!online && pending > 0 ? ` · ${pending} en attente` : ''}
    </button>
  );
}

let toastFn: ((m: string, kind?: 'ok' | 'err') => void) | null = null;
export const toast = (m: string, kind: 'ok' | 'err' = 'ok') => toastFn?.(m, kind);
export function Toaster() {
  const [msg, setMsg] = useState<{ m: string; kind: string } | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    toastFn = (m, kind = 'ok') => {
      setMsg({ m, kind });
      clearTimeout(t);
      t = setTimeout(() => setMsg(null), 3200);
    };
    return () => { toastFn = null; };
  }, []);
  if (!msg) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex justify-center px-4">
      <div className={`fade-in rounded-2xl px-4 py-3 text-sm font-semibold shadow-xl ${msg.kind === 'err' ? 'bg-alert' : 'bg-paid'}`}>{msg.m}</div>
    </div>
  );
}

export function Logo({ size = 'text-3xl' }: { size?: string }) {
  return (
    <div className={`font-black tracking-[0.2em] ${size}`}>
      <span className="text-white">BLACK</span> <span className="text-brand">YARD</span>
    </div>
  );
}

export function ProductImage({ src, name, className = '' }: { src: string | null; name: string; className?: string }) {
  if (src) return <img src={src} alt={name} loading="lazy" className={`object-cover ${className}`} />;
  return (
    <div className={`flex items-center justify-center bg-ink-600 text-2xl font-black text-brand ${className}`}>
      {name.slice(0, 2).toUpperCase()}
    </div>
  );
}
