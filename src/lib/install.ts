import { useEffect, useState } from 'react';

/**
 * Installation de l'application et préparation du hors ligne.
 * - Chrome Android : capture l'invitation d'installation pour l'afficher sur NOTRE bouton.
 * - iPhone : pas d'invitation automatique, on explique « Partager → Sur l'écran d'accueil ».
 * - Le service worker télécharge toute l'application ; quand il est actif, elle s'ouvre sans réseau.
 * - Le stockage est demandé en « persistant » pour que le téléphone n'efface pas les ventes.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface InstallState {
  canPrompt: boolean;      // le bouton peut ouvrir l'invitation du navigateur
  installed: boolean;      // ouverte depuis l'icône de l'écran d'accueil (ou installée à l'instant)
  ios: boolean;            // iPhone / iPad : installation manuelle
  offlineReady: boolean;   // tous les fichiers sont téléchargés
  preparing: boolean;      // téléchargement des fichiers en cours
  supported: boolean;      // service worker disponible
  updateReady: boolean;    // une nouvelle version vient d'être téléchargée
  persisted: boolean | null;
}

let deferred: BeforeInstallPromptEvent | null = null;
const state: InstallState = {
  canPrompt: false,
  installed: isStandalone(),
  ios: /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  offlineReady: false,
  preparing: false,
  supported: 'serviceWorker' in navigator,
  updateReady: false,
  persisted: null
};
const listeners = new Set<() => void>();
const set = (patch: Partial<InstallState>) => { Object.assign(state, patch); listeners.forEach((l) => l()); };

function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

/** À appeler une seule fois, au tout début (avant React) pour ne pas rater l'invitation */
export function initInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    set({ canPrompt: true });
  });
  window.addEventListener('appinstalled', () => { deferred = null; set({ canPrompt: false, installed: true }); void persistStorage(); });
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', () => set({ installed: isStandalone() }));

  if (!state.supported) return;
  if (!import.meta.env.PROD) return;
  const hadController = !!navigator.serviceWorker.controller;
  set({ offlineReady: hadController, preparing: !hadController });
  navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
    // Nouvelle version téléchargée en arrière-plan
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (!w) return;
      if (hadController) set({ preparing: true });
      w.addEventListener('statechange', () => {
        if (w.state === 'activated') set({ preparing: false, offlineReady: true });
      });
    });
    // Vérifier régulièrement s'il y a une nouvelle version (au retour sur l'appli)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg.update().catch(() => undefined); });
    return navigator.serviceWorker.ready;
  }).then(() => set({ offlineReady: true, preparing: false })).catch(() => set({ preparing: false }));

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Le premier contrôle n'est pas une mise à jour ; les suivants si
    if (hadController) set({ updateReady: true });
    set({ offlineReady: true, preparing: false });
  });
  void persistStorage(true);
}

/** Demande au téléphone de ne jamais effacer les données de l'application */
export async function persistStorage(checkOnly = false) {
  try {
    if (!navigator.storage?.persisted) return;
    let p = await navigator.storage.persisted();
    if (!p && !checkOnly && navigator.storage.persist) p = await navigator.storage.persist();
    set({ persisted: p });
  } catch { /* non pris en charge */ }
}

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferred) return 'unavailable';
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  set({ canPrompt: false, installed: outcome === 'accepted' || state.installed });
  if (outcome === 'accepted') void persistStorage();
  return outcome;
}

export function useInstall(): InstallState {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return { ...state };
}
