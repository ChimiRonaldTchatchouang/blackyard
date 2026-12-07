import { useEffect, useState } from 'react';
import { db, clearAllData, getMeta, setMeta } from './db';
import { supabase } from './supabase';
import { IS_DEMO } from './config';
import { seedDemo } from './demo';
import { startSync, stopSync, setSignedOutHandler, syncNow } from './sync';
import { logAction } from './actions';
import type { Profile } from './types';

const KEY = 'by:user';
type L = (u: Profile | null) => void;
const listeners = new Set<L>();

export function getUser(): Profile | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
}
function setUser(u: Profile | null) {
  if (u) localStorage.setItem(KEY, JSON.stringify(u));
  else localStorage.removeItem(KEY);
  listeners.forEach((l) => l(u));
}
export function useUser() {
  const [u, setU] = useState<Profile | null>(getUser());
  useEffect(() => {
    listeners.add(setU);
    return () => void listeners.delete(setU);
  }, []);
  return u;
}

/** Au démarrage : la session reste ouverte jusqu'à déconnexion, même sans réseau (G1) */
export async function bootAuth() {
  setSignedOutHandler(() => void forceLogout('Compte désactivé par le gérant'));
  if (IS_DEMO) await seedDemo();
  const u = getUser();
  if (u) startSync(u);
}

export async function login(email: string, password: string): Promise<Profile> {
  email = email.trim().toLowerCase();
  if (IS_DEMO) {
    await seedDemo();
    const pw = await getMeta<Record<string, string>>('demoPasswords', {});
    const p = (await db.profiles.toArray()).find((x) => x.email.toLowerCase() === email);
    if (!p || pw[email] !== password) throw new Error('E-mail ou mot de passe incorrect');
    if (!p.active) throw new Error('Ce compte est désactivé');
    setUser(p);
    await logAction('connexion', `Connexion de ${p.name}`, p);
    return p;
  }
  if (!navigator.onLine) throw new Error('Première connexion : il faut Internet. Ensuite l’application marche hors ligne.');
  const { data, error } = await supabase!.auth.signInWithPassword({ email, password });
  if (error) throw new Error(/invalid/i.test(error.message) ? 'E-mail ou mot de passe incorrect' : /banned/i.test(error.message) ? 'Ce compte est désactivé' : error.message);
  const { data: prof, error: e2 } = await supabase!.from('profiles').select('*').eq('id', data.user.id).single();
  if (e2 || !prof) {
    await supabase!.auth.signOut();
    throw new Error('Compte sans profil : contactez le gérant');
  }
  if (!prof.active) {
    await supabase!.auth.signOut();
    throw new Error('Ce compte est désactivé');
  }
  // Un autre utilisateur sur ce téléphone : on repart d'une base locale propre
  const previous = await getMeta<string>('ownerId', '');
  if (previous && previous !== prof.id) {
    if ((await db.outbox.count()) > 0) {
      await supabase!.auth.signOut({ scope: 'local' });
      throw new Error('Des opérations du compte précédent ne sont pas encore envoyées. Reconnectez ce compte avec Internet, puis déconnectez-le.');
    }
    await clearAllData();
  }
  await setMeta('ownerId', prof.id);
  await db.profiles.put(prof);
  setUser(prof as Profile);
  await logAction('connexion', `Connexion de ${prof.name}`, prof as Profile);
  startSync(prof as Profile);
  await syncNow();
  return prof as Profile;
}

export async function pendingCount() {
  return db.outbox.count();
}

export async function logout() {
  const u = getUser();
  if (u) await logAction('deconnexion', `Déconnexion de ${u.name}`, u);
  if (!IS_DEMO) await syncNow();
  stopSync();
  if (!IS_DEMO) {
    // Les données en attente d'envoi restent sur le téléphone tant qu'elles ne sont pas parties
    if ((await db.outbox.count()) === 0) await clearAllData();
    await supabase!.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
  setUser(null);
}

let logoutReason = '';
export const takeLogoutReason = () => {
  const r = logoutReason;
  logoutReason = '';
  return r;
};
async function forceLogout(reason: string) {
  logoutReason = reason;
  stopSync();
  if (!IS_DEMO) {
    await supabase!.auth.signOut({ scope: 'local' }).catch(() => undefined);
    await clearAllData();
  }
  setUser(null);
}
