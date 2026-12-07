// Fonction Supabase « admin-users » : seul le gérant crée, désactive ou réinitialise les comptes (G5, RG10, RG11)
// Déploiement : supabase functions deploy admin-users
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Vérifier que l'appelant est un gérant actif
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return json({ error: 'Non connecté' }, 401);
  const { data: me } = await admin.from('profiles').select('role, active').eq('id', caller.user.id).single();
  if (!me || me.role !== 'gerant' || !me.active) return json({ error: 'Réservé au gérant' }, 403);

  const body = await req.json();
  try {
    switch (body.action) {
      case 'create': {
        const { email, password, name } = body;
        if (!email || !password || !name) return json({ error: 'Nom, e-mail et mot de passe requis' }, 400);
        if (String(password).length < 6) return json({ error: 'Mot de passe : 6 caractères minimum' }, 400);
        const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
        if (error) return json({ error: error.message }, 400);
        const { error: e2 } = await admin.from('profiles')
          .insert({ id: data.user.id, email, name, role: 'serveur', active: true });
        if (e2) return json({ error: e2.message }, 400);
        return json({ id: data.user.id });
      }
      case 'set_active': {
        const { id, active } = body;
        const { error } = await admin.from('profiles').update({ active }).eq('id', id).eq('role', 'serveur');
        if (error) return json({ error: error.message }, 400);
        // Un compte désactivé ne peut plus se connecter ni renouveler sa session (RG11)
        await admin.auth.admin.updateUserById(id, { ban_duration: active ? 'none' : '876000h' });
        return json({ ok: true });
      }
      case 'reset_password': {
        const { id, password } = body;
        if (String(password ?? '').length < 6) return json({ error: 'Mot de passe : 6 caractères minimum' }, 400);
        const { error } = await admin.auth.admin.updateUserById(id, { password });
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true });
      }
      default:
        return json({ error: 'Action inconnue' }, 400);
    }
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
