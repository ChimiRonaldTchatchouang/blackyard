import { useState } from 'react';
import { CheckCircle2, Download, Loader2, MoreVertical, PlusSquare, RefreshCw, Share } from 'lucide-react';
import { promptInstall, useInstall } from '../lib/install';
import { Btn, Sheet, toast } from './ui';

/** Ligne d'état : l'application est-elle prête à fonctionner sans Internet ? */
export function OfflineStatus({ className = '' }: { className?: string }) {
  const s = useInstall();
  if (s.preparing) return <p className={`flex items-center gap-1.5 text-xs font-medium text-ink-3 ${className}`}><Loader2 size={14} className="animate-spin" /> Téléchargement pour le mode hors ligne…</p>;
  if (s.offlineReady) return <p className={`flex items-center gap-1.5 text-xs font-medium text-paid ${className}`}><CheckCircle2 size={14} /> Prête à fonctionner sans Internet</p>;
  return null;
}

/** Explications d'installation quand le navigateur ne propose pas de bouton automatique */
function HowToSheet({ ios, onClose }: { ios: boolean; onClose: () => void }) {
  const steps = ios
    ? [
        { icon: <Share size={20} />, t: 'Touchez le bouton Partager', d: 'En bas de Safari (carré avec une flèche vers le haut).' },
        { icon: <PlusSquare size={20} />, t: '« Sur l\'écran d\'accueil »', d: 'Faites défiler la liste si besoin.' },
        { icon: <CheckCircle2 size={20} />, t: 'Touchez « Ajouter »', d: 'Ouvrez ensuite Black Yard depuis la nouvelle icône.' }
      ]
    : [
        { icon: <MoreVertical size={20} />, t: 'Ouvrez le menu de Chrome', d: 'Les trois points en haut à droite.' },
        { icon: <Download size={20} />, t: '« Installer l\'application »', d: 'Ou « Ajouter à l\'écran d\'accueil » selon le téléphone.' },
        { icon: <CheckCircle2 size={20} />, t: 'Confirmez « Installer »', d: 'Ouvrez ensuite Black Yard depuis la nouvelle icône.' }
      ];
  return (
    <Sheet onClose={onClose} title="Installer Black Yard" subtitle={ios ? 'Sur iPhone, avec Safari' : 'Sur Android, avec Chrome'}>
      <ol className="space-y-3 pb-3">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 rounded-2xl bg-canvas p-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-ink shadow-card">{s.icon}</span>
            <div><p className="font-semibold">{i + 1}. {s.t}</p><p className="text-sm text-ink-3">{s.d}</p></div>
          </li>
        ))}
      </ol>
      {ios && <p className="pb-3 text-xs text-ink-3">Important sur iPhone : installez d'abord, puis activez le téléphone depuis l'icône (Safari et l'icône ne partagent pas leurs données).</p>}
    </Sheet>
  );
}

/** Bouton qui lance l'installation (invitation du navigateur, ou explications) */
export function useInstallAction() {
  const s = useInstall();
  const [howTo, setHowTo] = useState(false);
  const run = async () => {
    if (s.canPrompt) {
      const r = await promptInstall();
      if (r === 'accepted') toast("Installation lancée : l'icône Black Yard arrive sur l'écran d'accueil");
      return;
    }
    setHowTo(true);
  };
  const sheet = howTo ? <HowToSheet ios={s.ios} onClose={() => setHowTo(false)} /> : null;
  return { run, sheet, state: s };
}

/** Carte d'installation, affichée dès l'ouverture du lien tant que l'application n'est pas installée */
export function InstallCard({ step }: { step?: string }) {
  const { run, sheet, state } = useInstallAction();
  if (state.installed) return <OfflineStatus className="justify-center" />;
  return (
    <div className="rounded-3xl border border-line bg-canvas p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand text-ink"><Download size={21} /></span>
        <div className="min-w-0 flex-1">
          {step && <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-ink">{step}</p>}
          <p className="font-semibold leading-tight">Installer l'application</p>
          <p className="mt-0.5 text-sm text-ink-3">Une icône sur l'écran d'accueil, plein écran, et tout fonctionne sans Internet.</p>
        </div>
      </div>
      <Btn variant="accent" className="mt-3 w-full" icon={<Download size={18} />} onClick={() => void run()}>Installer</Btn>
      <OfflineStatus className="mt-2 justify-center" />
      {sheet}
    </div>
  );
}

/** Bandeau de mise à jour : la nouvelle version est déjà téléchargée, il suffit de recharger */
export function UpdateBanner() {
  const s = useInstall();
  if (!s.updateReady) return null;
  return (
    <div className="safe-b fixed inset-x-0 bottom-0 z-[65] px-4 pb-4 fade-in">
      <div className="mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-white shadow-float">
        <RefreshCw size={18} className="shrink-0 text-brand" />
        <p className="flex-1 text-sm font-medium">Nouvelle version prête</p>
        <button onClick={() => window.location.reload()} className="rounded-xl bg-white px-3 py-2 text-sm font-semibold text-ink">Mettre à jour</button>
      </div>
    </div>
  );
}
