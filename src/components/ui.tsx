import { ReactNode, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, X, CheckCircle2, AlertCircle, CloudOff, RefreshCw, Cloud } from 'lucide-react';
import { db } from '../lib/db';
import { subscribeSync, syncNow, syncState } from '../lib/sync';
import { IS_DEMO } from '../lib/config';

/* ------------------------------------------------------------------ */
/*  Boutons                                                            */
/* ------------------------------------------------------------------ */
type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'success' | 'soft';
export function Btn({ children, onClick, variant = 'primary', className = '', disabled, type = 'button', size = 'md', icon }: {
  children?: ReactNode; onClick?: () => void; variant?: Variant; className?: string; disabled?: boolean;
  type?: 'button' | 'submit'; size?: 'sm' | 'md' | 'lg'; icon?: ReactNode;
}) {
  const v = {
    primary: 'bg-ink text-white active:bg-ink-2',
    accent: 'bg-brand text-ink active:brightness-95',
    secondary: 'bg-white text-ink border border-line active:bg-canvas',
    ghost: 'bg-transparent text-ink-2 active:bg-black/5',
    danger: 'bg-alert text-white active:brightness-95',
    success: 'bg-paid text-white active:brightness-95',
    soft: 'bg-canvas text-ink active:bg-line'
  }[variant];
  const s = { sm: 'h-10 px-3 text-sm rounded-xl', md: 'h-12 px-4 text-[15px] rounded-2xl', lg: 'h-14 px-5 text-base rounded-2xl' }[size];
  return (
    <button type={type} disabled={disabled} onClick={onClick}
      className={`${v} ${s} inline-flex items-center justify-center gap-2 font-semibold transition active:scale-[.98] disabled:pointer-events-none disabled:opacity-40 ${className}`}>
      {icon}{children}
    </button>
  );
}

export function IconBtn({ children, onClick, label, className = '', badge }: { children: ReactNode; onClick?: () => void; label: string; className?: string; badge?: number }) {
  return (
    <button onClick={onClick} aria-label={label}
      className={`relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-2 transition active:bg-black/5 ${className}`}>
      {children}
      {!!badge && <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-alert px-1 text-[11px] font-bold text-white">{badge > 9 ? '9+' : badge}</span>}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Feuille du bas (modale mobile) et page plein écran                */
/* ------------------------------------------------------------------ */
export function Sheet({ open = true, onClose, title, subtitle, children, footer }: {
  open?: boolean; onClose: () => void; title?: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 backdrop-blur-[2px] fade-in sm:items-center" onClick={onClose}>
      <div className="sheet-in flex max-h-[92dvh] w-full flex-col rounded-t-[28px] bg-white shadow-sheet sm:max-w-md sm:rounded-[28px]" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-line sm:hidden" />
        {(title || subtitle) && (
          <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-2 pt-3">
            <div className="min-w-0">
              {title && <h2 className="text-lg font-semibold leading-tight">{title}</h2>}
              {subtitle && <p className="mt-0.5 text-sm text-ink-3">{subtitle}</p>}
            </div>
            <IconBtn label="Fermer" onClick={onClose} className="-mr-2 -mt-1 bg-canvas"><X size={18} /></IconBtn>
          </div>
        )}
        <div className="overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="safe-b shrink-0 border-t border-line px-5 pb-4 pt-3">{footer}</div>}
        {!footer && <div className="safe-b" />}
      </div>
    </div>
  );
}

export function Page({ title, onBack, children, right }: { title: string; onBack: () => void; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="page-in fixed inset-0 z-40 flex flex-col bg-canvas">
      <header className="safe-t sticky top-0 z-10 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-1 px-2">
          <IconBtn label="Retour" onClick={onBack}><ChevronLeft size={22} /></IconBtn>
          <h1 className="flex-1 truncate text-[17px] font-semibold">{title}</h1>
          {right}
        </div>
      </header>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-4 pb-10 pt-4">{children}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Champs                                                              */
/* ------------------------------------------------------------------ */
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="mb-4 block">
      <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-ink-3">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'h-12 w-full rounded-2xl border border-line bg-white px-4 text-[16px] text-ink placeholder-ink-4 outline-none transition focus:border-ink focus:ring-4 focus:ring-ink/5';

export function NumInput({ value, onChange, placeholder, autoFocus, className = '' }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; className?: string }) {
  return (
    <input inputMode="numeric" pattern="[0-9]*" autoFocus={autoFocus} placeholder={placeholder} value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))} className={`${inputCls} tnum ${className}`} />
  );
}

export function Stepper({ value, onChange, min = 0, size = 'md' }: { value: number; onChange: (n: number) => void; min?: number; size?: 'sm' | 'md' }) {
  const b = size === 'sm' ? 'h-8 w-8 text-lg' : 'h-11 w-11 text-xl';
  return (
    <div className="inline-flex shrink-0 items-center gap-1 rounded-full bg-canvas p-1">
      <button aria-label="Moins" onClick={() => onChange(Math.max(min, value - 1))} className={`${b} rounded-full bg-white font-medium shadow-card active:scale-95`}>−</button>
      <span className={`tnum min-w-8 text-center font-semibold ${size === 'sm' ? 'text-sm' : 'text-lg'}`}>{value}</span>
      <button aria-label="Plus" onClick={() => onChange(value + 1)} className={`${b} rounded-full bg-ink font-medium text-white active:scale-95`}>+</button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Navigation                                                          */
/* ------------------------------------------------------------------ */
export function Segmented<T extends string>({ items, value, onChange, className = '' }: { items: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void; className?: string }) {
  return (
    <div className={`flex rounded-2xl bg-black/[.05] p-1 ${className}`}>
      {items.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)}
          className={`h-9 flex-1 rounded-xl px-3 text-sm font-semibold transition ${value === t.id ? 'bg-white text-ink shadow-card' : 'text-ink-3'}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Chips<T extends string>({ items, value, onChange }: { items: T[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
      {items.map((c) => (
        <button key={c} onClick={() => onChange(c)}
          className={`h-9 shrink-0 rounded-full px-4 text-sm font-medium transition ${value === c ? 'bg-ink text-white' : 'border border-line bg-white text-ink-2'}`}>
          {c}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Blocs                                                               */
/* ------------------------------------------------------------------ */
export function Card({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return <div onClick={onClick} className={`rounded-xl2 border border-line bg-white shadow-card ${onClick ? 'cursor-pointer active:bg-canvas' : ''} ${className}`}>{children}</div>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between px-1">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-ink-3">{children}</h2>
      {action}
    </div>
  );
}

export function Empty({ icon, title, text }: { icon?: ReactNode; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {icon && <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-ink-3 shadow-card">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-xs text-sm text-ink-3">{text}</p>}
    </div>
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'paid' | 'wait' | 'alert' | 'brand'; children: ReactNode }) {
  const t = { neutral: 'bg-canvas text-ink-2', paid: 'bg-paid-soft text-paid', wait: 'bg-wait-soft text-wait', alert: 'bg-alert-soft text-alert', brand: 'bg-brand-soft text-brand-ink' }[tone];
  return <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${t}`}>{children}</span>;
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-full bg-ink text-[13px] font-semibold text-white">
      {initials}
    </div>
  );
}

export function Logo({ light, compact }: { light?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-[13px] font-black tracking-tight text-ink">BY</div>
      {!compact && <span className={`text-[17px] font-bold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>Black Yard</span>}
    </div>
  );
}

export function ProductImage({ src, name, className = '' }: { src: string | null; name: string; className?: string }) {
  if (src) return <img src={src} alt="" loading="lazy" className={`bg-canvas object-cover ${className}`} />;
  return (
    <div className={`flex items-center justify-center bg-brand-soft text-lg font-bold text-brand-ink ${className}`}>
      {name.slice(0, 2).toUpperCase()}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  État de la synchronisation                                         */
/* ------------------------------------------------------------------ */
export function useSyncInfo() {
  const [, force] = useState(0);
  useEffect(() => { const off = subscribeSync(() => force((n) => n + 1)); return () => { off(); }; }, []);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    window.addEventListener('online', f);
    window.addEventListener('offline', f);
    return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, []);
  const pending = useLiveQuery(() => db.outbox.count(), [], 0);
  return { pending, online: navigator.onLine, syncing: syncState.syncing, error: syncState.lastError, lastSync: syncState.lastSync };
}

/** Pastille discrète : verte = à jour, grise = hors ligne (normal), orange = problème */
export function SyncBadge() {
  const { pending, online, syncing, error } = useSyncInfo();
  if (IS_DEMO) return <Badge>Démo</Badge>;
  const label = !online ? (pending ? `Hors ligne · ${pending}` : 'Hors ligne') : syncing ? 'Synchro' : pending ? `${pending} à envoyer` : 'À jour';
  const icon = !online ? <CloudOff size={13} /> : syncing ? <RefreshCw size={13} className="animate-spin" /> : <Cloud size={13} />;
  const tone = !online ? 'bg-canvas text-ink-3' : error ? 'bg-wait-soft text-wait' : 'bg-paid-soft text-paid';
  return (
    <button onClick={() => void syncNow()} className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold ${tone}`}>
      {icon}{label}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Messages courts                                                     */
/* ------------------------------------------------------------------ */
let toastFn: ((m: string, kind?: 'ok' | 'err') => void) | null = null;
export const toast = (m: string, kind: 'ok' | 'err' = 'ok') => toastFn?.(m, kind);
export function Toaster() {
  const [msg, setMsg] = useState<{ m: string; kind: string } | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    toastFn = (m, kind = 'ok') => {
      setMsg({ m, kind });
      clearTimeout(t);
      t = setTimeout(() => setMsg(null), 2800);
    };
    return () => { toastFn = null; };
  }, []);
  if (!msg) return null;
  return (
    <div className="safe-t pointer-events-none fixed inset-x-0 top-3 z-[70] flex justify-center px-4">
      <div className="pop flex max-w-sm items-center gap-2 rounded-2xl bg-ink px-4 py-3 text-sm font-medium text-white shadow-float">
        {msg.kind === 'err' ? <AlertCircle size={18} className="shrink-0 text-red-400" /> : <CheckCircle2 size={18} className="shrink-0 text-green-400" />}
        <span>{msg.m}</span>
      </div>
    </div>
  );
}

export const vibrate = (ms = 12) => { try { navigator.vibrate?.(ms); } catch { /* sans vibreur */ } };
