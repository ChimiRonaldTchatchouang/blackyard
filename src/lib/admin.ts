import { db } from './db';
import { writeRows } from './sync';
import { hashPassword, newSalt } from './crypto';
import { normalize, nowIso, uuid } from './format';
import { logAction } from './actions';
import type { Staff } from './types';

/**
 * Comptes caissiers (G5) — créés, désactivés et réinitialisés par le gérant,
 * AVEC OU SANS Internet. Ils arrivent sur les téléphones de caisse à la synchro suivante.
 */
const cleanLogin = (s: string) => normalize(s).replace(/\s+/g, '');

export async function createStaff(name: string, login: string, password: string) {
  const l = cleanLogin(login);
  if (!name.trim()) throw new Error('Le nom est obligatoire');
  if (l.length < 3) throw new Error("L'identifiant doit faire au moins 3 caractères");
  if (password.length < 4) throw new Error('Le mot de passe doit faire au moins 4 caractères');
  if (await db.staff.where('login').equals(l).count()) throw new Error('Cet identifiant est déjà utilisé');
  const salt = newSalt();
  const t = nowIso();
  const row: Staff = {
    id: uuid(), name: name.trim(), login: l, role: 'serveur', pass_salt: salt,
    pass_hash: await hashPassword(password, salt), active: true, created_at: t, updated_at: t
  };
  await writeRows([{ table: 'staff', mode: 'upsert', row: row as unknown as Record<string, unknown> }]);
  await logAction('compte', `Compte caissier créé : ${row.name} (identifiant « ${l} »)`);
  return row;
}

export async function setStaffActive(s: Staff, active: boolean) {
  await writeRows([{ table: 'staff', mode: 'upsert', row: { ...s, active, updated_at: nowIso() } as unknown as Record<string, unknown> }]);
  await logAction('compte', `Compte de ${s.name} ${active ? 'réactivé' : 'désactivé'}`);
}

export async function resetStaffPassword(s: Staff, password: string) {
  if (password.length < 4) throw new Error('Le mot de passe doit faire au moins 4 caractères');
  const salt = newSalt();
  await writeRows([{ table: 'staff', mode: 'upsert', row: { ...s, pass_salt: salt, pass_hash: await hashPassword(password, salt), updated_at: nowIso() } as unknown as Record<string, unknown> }]);
  await logAction('compte', `Mot de passe réinitialisé pour ${s.name}`);
}

export async function renameStaff(s: Staff, name: string) {
  if (!name.trim()) throw new Error('Le nom est obligatoire');
  await writeRows([{ table: 'staff', mode: 'upsert', row: { ...s, name: name.trim(), updated_at: nowIso() } as unknown as Record<string, unknown> }]);
  await logAction('compte', `Caissier renommé : ${s.name} → ${name.trim()}`);
}
