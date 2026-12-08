import { useEffect, useState } from 'react';
import { db, clearAllData, getMeta, setMeta } from './db';
import { supabase } from './supabase';
import { IS_DEMO } from './config';
import { seedDemo } from './demo';
import { startSync, stopSync, setAfterPull, setDeviceRevokedHandler, syncNow } from './sync';
import { hashPassword, newSalt, verifyPassword } from './crypto';
import { logAction } from './actions';
import type { DeviceMode, SessionUser } from './types';
import { persistStorage } from './install';

/**
 * Deux niveaux, pour que tout marche hors ligne sans ambiguïté :
 *
 * 1. ACTIVATION DU TÉLÉPHONE (une seule fois, avec Internet)
 *    - avec le compte du gérant  → « téléphone du gérant » (tout voir, tout gérer) ;
 *    - avec le compte caisse      → « téléphone de caisse » (vendre uniquement).
 *    Le téléphone reste activé et se synchronise tout seul, même quand personne n'est connecté.
 *
 * 2. CONNEXION DES PERSONNES (à tout moment, AVEC OU SANS Internet)
 *    Identifiant + mot de passe vérifiés sur le téléphone :
 *    - le gérant (sur son téléphone) ;
 *    - les caissiers créés par le gérant dans l'application.
 */

export interface Device { mode: DeviceMode; authId: string; email: string; name: string; activatedAt: string }
interface ManagerCred { id: string; name: string; login: string; salt: string; hash: string }

const USER_KEY = 'by:user';
const DEVICE_KEY = 'by:device';

type L = () => void;
const listeners = new Set<L>();
const emit = () => listeners.forEach((l) => l());
function useStore<T>(read: () => T): T {
  const [v, setV] = useState<T>(read);
  useEffect(() => {
    const l = () => setV(read());
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

const readJSON = <T,>(k: string): T | null => {
  try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; }
};
const writeJSON = (k: string, v: unknown) => {
  if (v == null) localStorage.removeItem(k);
  else localStorage.setItem(k, JSON.stringify(v));
  emit();
};

export const getUser = () => readJSON<SessionUser>(USER_KEY);
export const getDevice = () => readJSON<Device>(DEVICE_KEY);
export const useUser = () => useStore(getUser);
export const useDevice = () => useStore(getDevice);

let notice = '';
export const takeNotice = () => { const n = notice; notice = ''; return n; };
export const deviceNeedsReactivation = () => localStorage.getItem('by:revoked') === '1';

export async function bootAuth() {
  // Caissier désactivé par le gérant → déconnecté à la synchro suivante (RG11)
  setAfterPull(async () => {
    const u = getUser();
    if (u?.role !== 'serveur') return;
    const s = await db.staff.get(u.id);
    if (!s || !s.active) {
      notice = 'Votre compte a été désactivé par le gérant.';
      writeJSON(USER_KEY, null);
    }
  });
  setDeviceRevokedHandler(() => {
    localStorage.setItem('by:revoked', '1');
    emit();
  });
  if (IS_DEMO) {
    await seedDemo();
    if (!getDevice()) writeJSON(DEVICE_KEY, { mode: 'gerant', authId: 'demo', email: 'gerant@blackyard.cm', name: 'Le Boss', activatedAt: new Date().toISOString() });
    return;
  }
  const d = getDevice();
  if (d) startSync(d);
}

/** Étape 1 : activer le téléphone (Internet obligatoire, une seule fois) */
export async function activateDevice(email: string, password: string) {
  email = email.trim().toLowerCase();
  if (!navigator.onLine) throw new Error("L'activation du téléphone demande Internet (une seule fois).");
  const { data, error } = await supabase!.auth.signInWithPassword({ email, password });
  if (error) throw new Error(/invalid/i.test(error.message) ? 'E-mail ou mot de passe incorrect' : error.message);
  const { data: prof } = await supabase!.from('profiles').select('*').eq('id', data.user.id).single();
  if (!prof || !prof.active) {
    await supabase!.auth.signOut({ scope: 'local' });
    throw new Error("Ce compte n'est pas un compte d'activation (gérant ou caisse).");
  }
  const previousId = getDevice()?.authId ?? (await getMeta<string>('lastAuthId', ''));
  if (previousId && previousId !== prof.id) {
    if ((await db.outbox.count()) > 0) {
      throw new Error('Des opérations de ce téléphone ne sont pas encore envoyées. Attendez la synchronisation avant de changer de compte.');
    }
    await clearAllData();
  }
  const device: Device = { mode: prof.role, authId: prof.id, email, name: prof.name, activatedAt: new Date().toISOString() };
  await db.profiles.put(prof);
  await setMeta('lastAuthId', prof.id);
  if (prof.role === 'gerant') {
    // Le gérant pourra ensuite se reconnecter sur ce téléphone sans Internet
    const salt = newSalt();
    await setMeta('managerCred', { id: prof.id, name: prof.name, login: email, salt, hash: await hashPassword(password, salt) } satisfies ManagerCred);
  }
  localStorage.removeItem('by:revoked');
  writeJSON(DEVICE_KEY, device);
  startSync(device);
  await syncNow();
  if (prof.role === 'gerant') await openSession({ id: prof.id, name: prof.name, role: 'gerant', login: email });
  return device;
}

async function openSession(u: SessionUser) {
  void persistStorage(); // les ventes ne doivent jamais être effacées par le téléphone
  writeJSON(USER_KEY, u);
  await logAction('connexion', `Connexion de ${u.name}`, u);
}

/** Étape 2 : connexion d'une personne — fonctionne sans Internet */
export async function login(identifier: string, password: string): Promise<SessionUser> {
  const device = getDevice();
  if (!device) throw new Error("Ce téléphone n'est pas encore activé.");
  const id = identifier.trim().toLowerCase();

  const cred = await getMeta<ManagerCred | null>('managerCred', null);
  if (cred && cred.login === id) {
    if (device.mode !== 'gerant') throw new Error('Le gérant se connecte sur son propre téléphone.');
    if (!(await verifyPassword(password, cred.salt, cred.hash))) throw new Error('Identifiant ou mot de passe incorrect');
    const u: SessionUser = { id: cred.id, name: cred.name, role: 'gerant', login: id };
    await openSession(u);
    return u;
  }

  const staff = await db.staff.where('login').equals(id).first();
  if (!staff || !(await verifyPassword(password, staff.pass_salt, staff.pass_hash))) {
    throw new Error(
      (await db.staff.count()) === 0 && device.mode === 'caisse'
        ? "Aucun compte caissier sur ce téléphone. Le gérant doit en créer un, puis ce téléphone doit se synchroniser une fois (Internet)."
        : 'Identifiant ou mot de passe incorrect'
    );
  }
  if (!staff.active) throw new Error('Ce compte est désactivé');
  const u: SessionUser = { id: staff.id, name: staff.name, role: 'serveur', login: staff.login };
  await openSession(u);
  return u;
}

/** Déconnexion de la personne : le téléphone reste activé et continue d'envoyer les ventes en attente */
export async function logout() {
  const u = getUser();
  if (u) await logAction('deconnexion', `Déconnexion de ${u.name}`, u);
  writeJSON(USER_KEY, null);
}

/** Réactiver (session expirée, mot de passe du compte changé) : les données du téléphone sont gardées */
export async function reactivateDevice() {
  stopSync();
  if (!IS_DEMO) await supabase!.auth.signOut({ scope: 'local' }).catch(() => undefined);
  writeJSON(USER_KEY, null);
  writeJSON(DEVICE_KEY, null);
}

/** Retirer l'activation (téléphone remplacé, perdu…) — refusé s'il reste des données non envoyées */
export async function deactivateDevice(force = false) {
  if (!IS_DEMO) {
    await syncNow();
    if (!force && (await db.outbox.count()) > 0) {
      throw new Error("Il reste des opérations non envoyées. Connectez-vous à Internet et attendez « À jour » avant de désactiver.");
    }
    stopSync();
    await supabase!.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
  await clearAllData();
  localStorage.removeItem('by:revoked');
  writeJSON(USER_KEY, null);
  writeJSON(DEVICE_KEY, null);
  if (IS_DEMO) location.reload();
}
