import type { Alert } from './types';
import { VAPID_PUBLIC_KEY } from './config';
import { supabase } from './supabase';

/** Notifications locales Android (G6) : affichées via le service worker */
export async function askNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'default') return Notification.requestPermission();
  return Notification.permission;
}

export async function notifyAlert(a: Pick<Alert, 'id' | 'message'>) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = { body: a.message, tag: a.id, icon: './icon-192.png', badge: './icon-192.png' } as NotificationOptions;
    if (reg) await reg.showNotification('Black Yard — alerte', opts);
    else new Notification('Black Yard — alerte', opts);
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    /* notifications indisponibles : l'alerte reste visible dans l'onglet Alertes */
  }
}

const b64ToUint8 = (b64: string) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

/** Abonnement push (optionnel) : le gérant est alerté même application fermée */
export async function subscribePush(userId: string) {
  try {
    if (!VAPID_PUBLIC_KEY || !supabase || !('PushManager' in window)) return;
    if ((await askNotificationPermission()) !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(VAPID_PUBLIC_KEY) }));
    const json = sub.toJSON();
    await supabase.from('push_subscriptions').upsert({ endpoint: json.endpoint, user_id: userId, subscription: json });
  } catch {
    /* hors ligne ou refusé : réessayé à la prochaine ouverture */
  }
}
