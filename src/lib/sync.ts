import { db, getMeta, setMeta, SYNC_TABLES } from './db';
import { supabase } from './supabase';
import { IS_DEMO } from './config';
import type { Alert, OutboxEntry, Profile } from './types';

const RECENT_DAYS = 3;
import { notifyAlert } from './notify';

/**
 * Synchronisation hors ligne → en ligne (RG12)
 * 1. Toute écriture va d'abord dans la base du téléphone + une file d'envoi (outbox).
 * 2. Dès que le réseau est là : on envoie la file dans l'ordre, puis on récupère
 *    ce qui a changé sur le serveur depuis la dernière fois (curseur synced_at).
 * Les envois sont idempotents (identifiants générés sur le téléphone) : renvoyer deux fois ne crée pas de doublon.
 */

type Listener = () => void;
const listeners = new Set<Listener>();
export const syncState = { syncing: false, lastSync: '' as string, lastError: '' as string, online: navigator.onLine };
const emit = () => listeners.forEach((l) => l());
export const subscribeSync = (l: Listener) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Écrit une ligne en local et la met dans la file d'envoi, en une seule transaction */
export async function writeRows(entries: { table: string; mode: 'insert' | 'upsert'; row: Record<string, unknown> }[]) {
  const tables = [...new Set(entries.map((e) => e.table))].map((t) => db.table(t));
  await db.transaction('rw', [...tables, db.outbox], async () => {
    for (const e of entries) {
      await db.table(e.table).put(e.row);
      if (!IS_DEMO) await db.outbox.add({ table: e.table, mode: e.mode, row: e.row });
    }
  });
  scheduleSync(300);
}

/** Appelé après chaque récupération : vérifie par ex. qu'un caissier n'a pas été désactivé (RG11) */
let afterPull: (() => Promise<void>) | null = null;
export const setAfterPull = (fn: () => Promise<void>) => (afterPull = fn);
let onDeviceRevoked: (() => void) | null = null;
export const setDeviceRevokedHandler = (fn: () => void) => (onDeviceRevoked = fn);

const isNetworkError = (msg: string) => /fetch|network|failed to fetch|load failed|timeout/i.test(msg);

async function pushOutbox() {
  if (!supabase) return;
  for (;;) {
    const batch = await db.outbox.orderBy('seq').limit(200).toArray();
    if (!batch.length) return;
    // Regrouper les entrées consécutives de même table et même mode, pour garder l'ordre
    const first = batch[0];
    const group: OutboxEntry[] = [];
    for (const e of batch) {
      if (e.table !== first.table || e.mode !== first.mode) break;
      group.push(e);
    }
    const key = SYNC_TABLES.find((t) => t.name === first.table)?.key ?? 'id';
    // Si la même ligne apparaît plusieurs fois, on n'envoie que sa dernière version
    const byKey = new Map<unknown, Record<string, unknown>>();
    group.forEach((e) => byKey.set(e.row[key], e.row));
    const rows = [...byKey.values()].map(({ synced_at, ...r }) => r);

    const { error } = await supabase
      .from(first.table)
      .upsert(rows, { onConflict: key, ignoreDuplicates: first.mode === 'insert' });

    if (error) {
      if (isNetworkError(error.message)) throw new Error('Réseau indisponible');
      if (/JWT|token/i.test(error.message)) throw new Error('Session expirée');
      // Refus du serveur (droits, contrainte) : on isole les lignes fautives une par une
      for (const e of group) {
        const { synced_at, ...r } = e.row;
        const { error: e1 } = await supabase.from(first.table)
          .upsert([r], { onConflict: key, ignoreDuplicates: first.mode === 'insert' });
        if (e1 && isNetworkError(e1.message)) throw new Error('Réseau indisponible');
        if (e1) await db.rejected.add({ ...e, error: e1.message });
        await db.outbox.delete(e.seq!);
      }
      continue;
    }
    await db.outbox.bulkDelete(group.map((e) => e.seq!));
  }
}

async function pull(isManager: boolean, myId: string) {
  if (!supabase) return;
  const keyOf = (table: string) => SYNC_TABLES.find((t) => t.name === table)?.key ?? 'id';
  const pendingKeys = new Set((await db.outbox.toArray()).map((e) => `${e.table}:${String(e.row[keyOf(e.table)])}`));
  const since = new Date(Date.now() - RECENT_DAYS * 86400000).toISOString();
  const firstRun = !(await getMeta<string>('pull:alerts', ''));

  for (const t of SYNC_TABLES) {
    if (t.managerOnly && !isManager) continue;
    let cursor = await getMeta<string>(`pull:${t.name}`, '1970-01-01T00:00:00Z');
    for (;;) {
      let query = supabase.from(t.name).select('*').gte('synced_at', cursor);
      if (t.recentCol && !isManager) query = query.gte(t.recentCol, since);
      const { data, error } = await query.order('synced_at', { ascending: true }).limit(1000);
      if (error) throw new Error(error.message);
      if (!data?.length) break;
      const fresh = data.filter((r) => !pendingKeys.has(`${t.name}:${String(r[t.key])}`));
      await db.table(t.name).bulkPut(fresh);
      const last = data[data.length - 1].synced_at as string;
      const advanced = last !== cursor;
      cursor = last;
      await setMeta(`pull:${t.name}`, cursor);
      if (t.name === 'alerts' && isManager) await announceAlerts(fresh as Alert[], firstRun);
      if (data.length < 1000 || !advanced) break;
    }
  }

  // Compte d'activation désactivé dans Supabase → téléphone à réactiver (les données restent)
  const me = (await db.profiles.get(myId)) as Profile | undefined;
  if (me && !me.active) onDeviceRevoked?.();
  await afterPull?.();
}

async function announceAlerts(alerts: Alert[], silent: boolean) {
  const seen = new Set(await getMeta<string[]>('notified', []));
  for (const a of alerts) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    if (!silent && !a.read) notifyAlert(a);
  }
  await setMeta('notified', [...seen].slice(-1000));
}

let running: Promise<void> | null = null;
let current: { isManager: boolean; id: string } | null = null;

export async function syncNow(): Promise<void> {
  if (IS_DEMO || !supabase || !current) return;
  if (!navigator.onLine) {
    syncState.online = false;
    emit();
    return;
  }
  if (running) return running;
  running = (async () => {
    syncState.syncing = true;
    emit();
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error('Session expirée');
      await pushOutbox();
      await pull(current!.isManager, current!.id);
      syncState.lastSync = new Date().toISOString();
      syncState.lastError = '';
    } catch (e) {
      const msg = (e as Error).message;
      syncState.lastError = msg;
      if (msg === 'Session expirée' && navigator.onLine) {
        // Tentative de renouvellement ; en cas d'échec, le téléphone continue hors ligne
        // et demande au gérant de le réactiver. Aucune donnée n'est perdue.
        const { error } = await supabase.auth.refreshSession();
        if (error && !isNetworkError(error.message)) onDeviceRevoked?.();
      }
    } finally {
      syncState.syncing = false;
      running = null;
      emit();
    }
  })();
  return running;
}

let timer: ReturnType<typeof setTimeout> | null = null;
export function scheduleSync(delay = 1000) {
  if (IS_DEMO) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

let stopFns: (() => void)[] = [];
/** La synchro tourne dès que le téléphone est activé, même quand personne n'est connecté */
export function startSync(device: { authId: string; mode: 'gerant' | 'caisse' }) {
  stopSync();
  current = { id: device.authId, isManager: device.mode === 'gerant' };
  if (IS_DEMO || !supabase) return;
  const onOnline = () => { syncState.online = true; emit(); scheduleSync(200); };
  const onOffline = () => { syncState.online = false; emit(); };
  const onVisible = () => document.visibilityState === 'visible' && scheduleSync(200);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisible);
  const interval = setInterval(() => void syncNow(), 30_000);

  // Temps réel : tout changement sur le serveur déclenche une récupération
  const channel = supabase.channel('by-changes');
  SYNC_TABLES.forEach((t) => {
    if (t.managerOnly && !current!.isManager) return;
    channel.on('postgres_changes', { event: '*', schema: 'public', table: t.name }, () => scheduleSync(500));
  });
  channel.subscribe();

  stopFns = [
    () => window.removeEventListener('online', onOnline),
    () => window.removeEventListener('offline', onOffline),
    () => document.removeEventListener('visibilitychange', onVisible),
    () => clearInterval(interval),
    () => void supabase!.removeChannel(channel)
  ];
  void syncNow();
}

export function stopSync() {
  stopFns.forEach((f) => f());
  stopFns = [];
  current = null;
}
