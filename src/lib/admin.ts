import { db, getMeta, setMeta } from './db';
import { supabase } from './supabase';
import { IS_DEMO } from './config';
import { nowIso, uuid } from './format';
import { logAction } from './actions';
import { scheduleSync } from './sync';

/** Gestion des comptes serveurs (G5) — nécessite Internet (sauf en mode démo) */
async function call(body: Record<string, unknown>) {
  if (!navigator.onLine) throw new Error('La gestion des comptes nécessite Internet');
  const { data, error } = await supabase!.functions.invoke('admin-users', { body });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as unknown as { context?: Response }).context;
      if (ctx) msg = (await ctx.json()).error ?? msg;
    } catch { /* message par défaut */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  scheduleSync(300);
  return data;
}

export async function createServer(name: string, email: string, password: string) {
  email = email.trim().toLowerCase();
  if (!name.trim() || !email || password.length < 6) throw new Error('Nom, e-mail et mot de passe (6 caractères min.) requis');
  if (IS_DEMO) {
    if ((await db.profiles.toArray()).some((p) => p.email === email)) throw new Error('Cet e-mail existe déjà');
    await db.profiles.put({ id: uuid(), name: name.trim(), email, role: 'serveur', active: true, created_at: nowIso() });
    const pw = await getMeta<Record<string, string>>('demoPasswords', {});
    await setMeta('demoPasswords', { ...pw, [email]: password });
  } else {
    await call({ action: 'create', name: name.trim(), email, password });
  }
  await logAction('compte', `Compte serveur créé : ${name.trim()} (${email})`);
}

export async function setServerActive(id: string, name: string, active: boolean) {
  if (IS_DEMO) await db.profiles.update(id, { active });
  else {
    await call({ action: 'set_active', id, active });
    await db.profiles.update(id, { active });
  }
  await logAction('compte', `Compte de ${name} ${active ? 'réactivé' : 'désactivé'}`);
}

export async function resetServerPassword(id: string, name: string, email: string, password: string) {
  if (password.length < 6) throw new Error('6 caractères minimum');
  if (IS_DEMO) {
    const pw = await getMeta<Record<string, string>>('demoPasswords', {});
    await setMeta('demoPasswords', { ...pw, [email]: password });
  } else await call({ action: 'reset_password', id, password });
  await logAction('compte', `Mot de passe réinitialisé pour ${name}`);
}
