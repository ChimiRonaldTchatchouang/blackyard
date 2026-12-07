// Fonction Supabase « push » (optionnelle) : envoie une notification push au gérant
// même quand l'application est fermée. Appelée par un Database Webhook sur INSERT dans « alerts ».
// Secrets à définir : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (ex. mailto:contact@nextiaa.com)
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';

Deno.serve(async (req) => {
  const payload = await req.json();
  const alert = payload.record;
  if (!alert) return new Response('no record', { status: 200 });

  webpush.setVapidDetails(
    Deno.env.get('VAPID_SUBJECT') ?? 'mailto:contact@nextiaa.com',
    Deno.env.get('VAPID_PUBLIC_KEY')!,
    Deno.env.get('VAPID_PRIVATE_KEY')!
  );
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: managers } = await admin.from('profiles').select('id').eq('role', 'gerant').eq('active', true);
  const ids = (managers ?? []).map((m) => m.id);
  if (!ids.length) return new Response('ok');
  const { data: subs } = await admin.from('push_subscriptions').select('*').in('user_id', ids);

  const message = JSON.stringify({ title: 'Black Yard — alerte', body: alert.message, tag: alert.id });
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification(s.subscription, message);
    } catch (e) {
      // Abonnement expiré : on le supprime
      if ((e as { statusCode?: number }).statusCode === 410) {
        await admin.from('push_subscriptions').delete().eq('endpoint', s.endpoint);
      }
    }
  }));
  return new Response('ok');
});
