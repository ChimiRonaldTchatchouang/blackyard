import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { logout } from '../lib/auth';
import { markAlertsRead } from '../lib/actions';
import { askNotificationPermission, subscribePush } from '../lib/notify';
import { dateTime, fcfa, num, time } from '../lib/format';
import { PAYMENTS } from '../lib/types';
import type { Alert, SessionUser } from '../lib/types';
import { Btn, inputCls, Logo, SyncBadge, Tabs } from '../components/ui';
import Manage from './Manage';

/** Espace gérant : E7 tableau de bord et E8 gestion */
export default function ManagerApp({ user }: { user: SessionUser }) {
  const [view, setView] = useState<'dash' | 'manage'>('dash');
  useEffect(() => {
    void askNotificationPermission().then(() => subscribePush(user.id));
  }, [user.id]);

  return (
    <div className="mx-auto flex min-h-full max-w-3xl flex-col">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-ink/95 px-4 py-3 backdrop-blur">
        <Logo size="text-lg" />
        <div className="flex items-center gap-2">
          <SyncBadge />
          <button onClick={() => void logout()} className="rounded-full bg-ink-700 px-3 py-1 text-xs text-gray-300">Déconnexion</button>
        </div>
      </header>
      <div className="px-4 pb-24">{view === 'dash' ? <Dashboard /> : <Manage />}</div>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 border-t border-ink-600 bg-ink-800">
        {(['dash', 'manage'] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} className={`h-16 font-semibold ${view === v ? 'text-brand' : 'text-gray-400'}`}>
            {v === 'dash' ? 'Tableau de bord' : 'Gestion'}
          </button>
        ))}
      </nav>
    </div>
  );
}

// ---------------------------------------------------------------------------
type Period = 'jour' | 'semaine' | 'mois';

function range(period: Period, offset: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  let start: Date, end: Date;
  if (period === 'jour') {
    start = new Date(d); start.setDate(d.getDate() + offset);
    end = new Date(start); end.setDate(start.getDate() + 1);
  } else if (period === 'semaine') {
    const dow = (d.getDay() + 6) % 7; // lundi = 0
    start = new Date(d); start.setDate(d.getDate() - dow + offset * 7);
    end = new Date(start); end.setDate(start.getDate() + 7);
  } else {
    start = new Date(d.getFullYear(), d.getMonth() + offset, 1);
    end = new Date(d.getFullYear(), d.getMonth() + offset + 1, 1);
  }
  const label = period === 'jour'
    ? start.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
    : period === 'semaine'
      ? `Semaine du ${start.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`
      : start.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return { start: start.toISOString(), end: end.toISOString(), label };
}

/** Calcule les statistiques (G7) à partir des données du téléphone : marche hors ligne */
async function computeStats(start: string, end: string) {
  const orders = (await db.orders.where('status').equals('payee').toArray())
    .filter((o) => (o.paid_at ?? o.created_at) >= start && (o.paid_at ?? o.created_at) < end);
  const ids = orders.map((o) => o.id);
  const items = ids.length ? await db.order_items.where('order_id').anyOf(ids).toArray() : [];
  const frozen = new Map((await db.order_item_costs.bulkGet(items.map((i) => i.id))).filter(Boolean).map((c) => [c!.order_item_id, c!.unit_cost]));
  const current = new Map((await db.product_costs.toArray()).map((c) => [c.product_id, c.purchase_price]));

  let revenue = 0, cost = 0;
  const top = new Map<string, { qty: number; amount: number }>();
  for (const i of items) {
    const amount = i.qty * i.unit_price;
    revenue += amount;
    cost += i.qty * (frozen.get(i.id) ?? current.get(i.product_id) ?? 0);
    const t = top.get(i.product_name) ?? { qty: 0, amount: 0 };
    t.qty += i.qty; t.amount += amount;
    top.set(i.product_name, t);
  }
  const pay = PAYMENTS.map((p) => ({ ...p, amount: orders.filter((o) => o.payment === p.id).reduce((s, o) => s + o.total, 0) }));
  const byServer = new Map<string, { count: number; amount: number }>();
  orders.forEach((o) => {
    const s = byServer.get(o.user_name) ?? { count: 0, amount: 0 };
    s.count++; s.amount += o.total;
    byServer.set(o.user_name, s);
  });
  const cancelled = (await db.orders.where('status').equals('annulee').toArray()).filter((o) => o.updated_at >= start && o.updated_at < end).length;
  const sessions = (await db.cash_sessions.toArray()).filter((s) => s.opened_at >= start && s.opened_at < end)
    .sort((a, b) => b.opened_at.localeCompare(a.opened_at));
  return {
    revenue, profit: revenue - cost, count: orders.length, cancelled,
    top: [...top].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.qty - a.qty).slice(0, 8),
    pay, byServer: [...byServer].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.amount - a.amount), sessions
  };
}

function Dashboard() {
  const [tab, setTab] = useState<'stats' | 'journal' | 'alertes'>('stats');
  const today = useMemo(() => range('jour', 0), []);
  const stats = useLiveQuery(() => computeStats(today.start, today.end), [today.start]);
  const unread = useLiveQuery(() => db.alerts.filter((a) => !a.read).count(), [], 0);

  return (
    <div className="fade-in">
      <h1 className="mb-1 mt-2 text-sm uppercase tracking-wider text-gray-400">Aujourd'hui</h1>
      <div className="mb-5 grid grid-cols-2 gap-3">
        <Kpi label="Chiffre d'affaires" value={fcfa(stats?.revenue ?? 0)} big />
        <Kpi label="Bénéfice" value={fcfa(stats?.profit ?? 0)} big />
        <Kpi label="Ventes" value={num(stats?.count ?? 0)} />
        <Kpi label="Alertes non lues" value={num(unread)} danger={unread > 0} onClick={() => setTab('alertes')} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'stats', label: 'Statistiques' }, { id: 'journal', label: 'Journal' },
        { id: 'alertes', label: <>Alertes{unread > 0 && <span className="ml-1 rounded-full bg-alert px-2 text-white">{unread}</span>}</> }
      ]} />
      <div className="mt-4">
        {tab === 'stats' && <Stats />}
        {tab === 'journal' && <Journal />}
        {tab === 'alertes' && <Alerts />}
      </div>
    </div>
  );
}

function Kpi({ label, value, big, danger, onClick }: { label: string; value: string; big?: boolean; danger?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} className={`rounded-2xl p-4 text-left ${danger ? 'bg-alert' : 'bg-ink-800'}`}>
      <div className={`text-xs ${danger ? 'text-red-100' : 'text-gray-400'}`}>{label}</div>
      <div className={`${big ? 'text-2xl' : 'text-xl'} font-black`}>{value}</div>
    </button>
  );
}

function Bar({ label, value, max, right, color = 'bg-brand' }: { label: string; value: number; max: number; right: string; color?: string }) {
  return (
    <div className="mb-2">
      <div className="mb-1 flex justify-between text-sm"><span>{label}</span><span className="text-gray-300">{right}</span></div>
      <div className="h-2 rounded-full bg-ink-600"><div className={`h-2 rounded-full ${color}`} style={{ width: `${max ? (value / max) * 100 : 0}%` }} /></div>
    </div>
  );
}

function Stats() {
  const [period, setPeriod] = useState<Period>('jour');
  const [offset, setOffset] = useState(0);
  const r = range(period, offset);
  const s = useLiveQuery(() => computeStats(r.start, r.end), [r.start, r.end]);
  return (
    <div>
      <Tabs value={period} onChange={(p) => { setPeriod(p); setOffset(0); }}
        tabs={[{ id: 'jour', label: 'Jour' }, { id: 'semaine', label: 'Semaine' }, { id: 'mois', label: 'Mois' }]} />
      <div className="my-3 flex items-center justify-between">
        <button onClick={() => setOffset((o) => o - 1)} className="h-10 w-10 rounded-full bg-ink-700">‹</button>
        <div className="font-semibold capitalize">{r.label}</div>
        <button onClick={() => setOffset((o) => Math.min(0, o + 1))} disabled={offset === 0} className="h-10 w-10 rounded-full bg-ink-700 disabled:opacity-30">›</button>
      </div>
      {s && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <Kpi label="Chiffre d'affaires" value={fcfa(s.revenue)} />
            <Kpi label="Bénéfice" value={fcfa(s.profit)} />
            <Kpi label="Ventes" value={num(s.count)} />
            <Kpi label="Annulations" value={num(s.cancelled)} danger={s.cancelled > 0} />
          </div>
          <Card title="Top produits">
            {!s.top.length && <Empty />}
            {s.top.map((t) => <Bar key={t.name} label={t.name} value={t.qty} max={s.top[0].qty} right={`${t.qty} · ${fcfa(t.amount)}`} />)}
          </Card>
          <Card title="Espèces / Orange Money / MoMo">
            {s.pay.map((p) => <Bar key={p.id} label={p.label} value={p.amount} max={Math.max(...s.pay.map((x) => x.amount))} right={fcfa(p.amount)}
              color={p.id === 'especes' ? 'bg-emerald-500' : p.id === 'om' ? 'bg-orange-500' : 'bg-yellow-400'} />)}
          </Card>
          <Card title="Ventes par serveur">
            {!s.byServer.length && <Empty />}
            {s.byServer.map((b) => <Bar key={b.name} label={b.name} value={b.amount} max={s.byServer[0].amount} right={`${b.count} ventes · ${fcfa(b.amount)}`} />)}
          </Card>
          <Card title="Caisses">
            {!s.sessions.length && <Empty />}
            {s.sessions.map((c) => {
              const dOpen = c.open_counted_beers - c.open_expected_beers;
              const dB = c.close_counted_beers != null ? c.close_counted_beers - (c.close_expected_beers ?? 0) : 0;
              const dC = c.counted_cash != null ? c.counted_cash - (c.expected_cash ?? 0) : 0;
              const bad = dOpen || dB || dC;
              return (
                <div key={c.id} className={`mb-2 rounded-xl border-l-4 bg-ink-700 p-3 text-sm ${bad ? 'border-alert' : 'border-paid'}`}>
                  <div className="flex justify-between font-semibold"><span>{c.user_name}</span><span>{c.status === 'ouverte' ? 'Ouverte' : 'Fermée'}</span></div>
                  <div className="text-gray-300">{time(c.opened_at)}{c.closed_at ? ` → ${time(c.closed_at)}` : ''}</div>
                  <div className="text-gray-300">Ouverture : {c.open_counted_beers} bières (théorique {c.open_expected_beers})</div>
                  {c.status === 'fermee' && <>
                    <div className="text-gray-300">Fermeture : {c.close_counted_beers} bières (théorique {c.close_expected_beers})</div>
                    <div className="text-gray-300">Espèces : {fcfa(c.counted_cash ?? 0)} (attendu {fcfa(c.expected_cash ?? 0)})</div>
                  </>}
                </div>
              );
            })}
          </Card>
        </>
      )}
    </div>
  );
}

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mb-4 rounded-2xl bg-ink-800 p-4"><h3 className="mb-3 font-bold">{title}</h3>{children}</section>
);
const Empty = () => <p className="text-sm text-gray-400">Aucune donnée sur la période</p>;

const LOG_TYPES: Record<string, string> = {
  connexion: 'Connexion', deconnexion: 'Déconnexion', ouverture_caisse: 'Ouverture caisse', fermeture_caisse: 'Fermeture caisse',
  commande: 'Commande', vente: 'Vente', annulation: 'Annulation', stock: 'Entrée stock', prix: 'Prix', seuil: 'Seuil',
  produit: 'Produit', ecart: 'Écart', compte: 'Compte', recu: 'Reçu', reglages: 'Réglages'
};

function Journal() {
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE'));
  const [userId, setUserId] = useState('');
  const [type, setType] = useState('');
  const users = useLiveQuery(async () => {
    const m = new Map<string, string>();
    (await db.staff.toArray()).forEach((s) => m.set(s.id, s.name));
    await db.logs.each((l) => { if (!m.has(l.user_id)) m.set(l.user_id, l.user_name); });
    return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [], []);
  const logs = useLiveQuery(async () => {
    let list = await db.logs.orderBy('created_at').reverse().toArray();
    if (date) {
      const s = new Date(date + 'T00:00:00').toISOString();
      const e = new Date(new Date(date + 'T00:00:00').getTime() + 86400000).toISOString();
      list = list.filter((l) => l.created_at >= s && l.created_at < e);
    }
    if (userId) list = list.filter((l) => l.user_id === userId);
    if (type) list = list.filter((l) => l.type === type);
    return list.slice(0, 500);
  }, [date, userId, type], []);

  return (
    <div>
      <div className="mb-3 grid grid-cols-3 gap-2">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputCls} px-2 text-sm`} />
        <select value={userId} onChange={(e) => setUserId(e.target.value)} className={`${inputCls} px-2 text-sm`}>
          <option value="">Tous</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} className={`${inputCls} px-2 text-sm`}>
          <option value="">Toutes actions</option>
          {Object.entries(LOG_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {!logs.length && <p className="py-6 text-center text-gray-400">Aucune action</p>}
      <ul className="space-y-2">
        {logs.map((l) => (
          <li key={l.id} className={`rounded-xl bg-ink-800 p-3 text-sm ${['ecart', 'annulation'].includes(l.type) ? 'border-l-4 border-alert' : ''}`}>
            <div className="mb-1 flex justify-between text-xs text-gray-400">
              <span>{time(l.created_at)} · {l.user_name}</span>
              <span className="rounded-full bg-ink-600 px-2">{LOG_TYPES[l.type] ?? l.type}</span>
            </div>
            <div>{l.details}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Alerts() {
  const alerts = useLiveQuery(() => db.alerts.orderBy('created_at').reverse().limit(300).toArray(), [], [] as Alert[]);
  const unread = alerts.filter((a) => !a.read);
  const icon: Record<string, string> = { seuil: '📦', ecart_ouverture: '🍺', ecart_fermeture: '💰', annulation: '✖' };
  return (
    <div>
      {unread.length > 0 && <Btn variant="ghost" className="mb-3 w-full" onClick={() => void markAlertsRead(unread.map((a) => a.id))}>Tout marquer comme lu</Btn>}
      {!alerts.length && <p className="py-6 text-center text-gray-400">Aucune alerte</p>}
      <ul className="space-y-2">
        {alerts.map((a) => (
          <li key={a.id} onClick={() => !a.read && void markAlertsRead([a.id])}
            className={`rounded-xl p-3 text-sm ${a.read ? 'bg-ink-800 text-gray-300' : 'border-l-4 border-alert bg-alert/15'}`}>
            <div className="mb-1 flex justify-between text-xs text-gray-400">
              <span>{icon[a.type] ?? '!'} {dateTime(a.created_at)}</span>
              {!a.read && <span className="font-bold text-red-300">Nouveau</span>}
            </div>
            <div>{a.message}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
