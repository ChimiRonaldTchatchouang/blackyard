import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart3, Bell, ChevronLeft, ChevronRight, Home, LogOut, Menu, Package, Receipt, Smartphone, Users,
  AlertTriangle, PackageX, Wallet, Ban, Download
} from 'lucide-react';
import { db } from '../lib/db';
import { logout } from '../lib/auth';
import { markAlertsRead, stockMap } from '../lib/actions';
import { askNotificationPermission, subscribePush } from '../lib/notify';
import { dateTime, fcfa, num, time } from '../lib/format';
import { PAYMENTS } from '../lib/types';
import type { Alert, SessionUser } from '../lib/types';
import { Avatar, Badge, Btn, Card, Empty, IconBtn, inputCls, Page, SectionTitle, Segmented, SyncBadge } from '../components/ui';
import { CashiersPage, PhonePage, ProductsPane, ReceiptSettingsPage, StockPane } from './Manage';
import { useInstallAction } from '../components/install';

type Tab = 'home' | 'reports' | 'stock' | 'more';

/** Espace gérant : navigation par onglets en bas, pensée pour une main */
export default function ManagerApp({ user }: { user: SessionUser }) {
  const [tab, setTab] = useState<Tab>('home');
  const [alertsOpen, setAlertsOpen] = useState(false);
  const unread = useLiveQuery(() => db.alerts.filter((a) => !a.read).count(), [], 0);
  useEffect(() => { void askNotificationPermission().then(() => subscribePush(user.id)); }, [user.id]);

  const titles: Record<Tab, string> = { home: 'Accueil', reports: 'Rapports', stock: 'Stock', more: 'Plus' };
  return (
    <div className="flex h-full flex-col bg-canvas">
      <header className="safe-t sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-2 px-4">
          <h1 className="min-w-0 flex-1 truncate text-[19px] font-bold tracking-tight">{tab === 'home' ? `Bonjour, ${user.name}` : titles[tab]}</h1>
          <SyncBadge />
          <IconBtn label="Alertes" badge={unread} onClick={() => setAlertsOpen(true)}><Bell size={21} /></IconBtn>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-4 pb-28 pt-4">
          {tab === 'home' && <HomeTab onAlerts={() => setAlertsOpen(true)} onStock={() => setTab('stock')} />}
          {tab === 'reports' && <ReportsTab />}
          {tab === 'stock' && <StockTab />}
          {tab === 'more' && <MoreTab user={user} />}
        </div>
      </main>

      <nav className="safe-b fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 backdrop-blur">
        <div className="mx-auto grid h-16 max-w-2xl grid-cols-4">
          {([['home', 'Accueil', Home], ['reports', 'Rapports', BarChart3], ['stock', 'Stock', Package], ['more', 'Plus', Menu]] as const).map(([id, label, Icon]) => (
            <button key={id} onClick={() => setTab(id)} className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${tab === id ? 'text-ink' : 'text-ink-4'}`}>
              <Icon size={22} strokeWidth={tab === id ? 2.4 : 2} />{label}
            </button>
          ))}
        </div>
      </nav>

      {alertsOpen && <AlertsPage onClose={() => setAlertsOpen(false)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Calculs (sur le téléphone : marchent hors ligne)                   */
/* ------------------------------------------------------------------ */
type Period = 'jour' | 'semaine' | 'mois';
function range(period: Period, offset: number) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  let start: Date, end: Date;
  if (period === 'jour') { start = new Date(d); start.setDate(d.getDate() + offset); end = new Date(start); end.setDate(start.getDate() + 1); }
  else if (period === 'semaine') { const dow = (d.getDay() + 6) % 7; start = new Date(d); start.setDate(d.getDate() - dow + offset * 7); end = new Date(start); end.setDate(start.getDate() + 7); }
  else { start = new Date(d.getFullYear(), d.getMonth() + offset, 1); end = new Date(d.getFullYear(), d.getMonth() + offset + 1, 1); }
  const label = period === 'jour'
    ? (offset === 0 ? "Aujourd'hui" : offset === -1 ? 'Hier' : start.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))
    : period === 'semaine' ? (offset === 0 ? 'Cette semaine' : `Semaine du ${start.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`)
      : start.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return { start: start.toISOString(), end: end.toISOString(), label };
}

async function computeStats(start: string, end: string) {
  const orders = (await db.orders.where('status').equals('payee').toArray()).filter((o) => (o.paid_at ?? o.created_at) >= start && (o.paid_at ?? o.created_at) < end);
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
    t.qty += i.qty; t.amount += amount; top.set(i.product_name, t);
  }
  const pay = PAYMENTS.map((p) => ({ ...p, amount: orders.filter((o) => o.payment === p.id).reduce((s, o) => s + o.total, 0) }));
  const byServer = new Map<string, { count: number; amount: number }>();
  orders.forEach((o) => { const s = byServer.get(o.user_name) ?? { count: 0, amount: 0 }; s.count++; s.amount += o.total; byServer.set(o.user_name, s); });
  const cancelled = (await db.orders.where('status').equals('annulee').toArray()).filter((o) => o.updated_at >= start && o.updated_at < end).length;
  const sessions = (await db.cash_sessions.toArray()).filter((s) => (s.opened_at >= start && s.opened_at < end) || s.status === 'ouverte')
    .sort((a, b) => b.opened_at.localeCompare(a.opened_at));
  return {
    revenue, profit: revenue - cost, count: orders.length, cancelled, avg: orders.length ? revenue / orders.length : 0,
    top: [...top].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.qty - a.qty).slice(0, 6),
    pay, byServer: [...byServer].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.amount - a.amount), sessions
  };
}

/* ------------------------------------------------------------------ */
/*  Accueil                                                             */
/* ------------------------------------------------------------------ */
function HomeTab({ onAlerts, onStock }: { onAlerts: () => void; onStock: () => void }) {
  const today = useMemo(() => range('jour', 0), []);
  const s = useLiveQuery(() => computeStats(today.start, today.end), [today.start]);
  const alerts = useLiveQuery(() => db.alerts.orderBy('created_at').reverse().filter((a) => !a.read).limit(3).toArray(), [], [] as Alert[]);
  const low = useLiveQuery(async () => {
    const st = await stockMap();
    return (await db.products.filter((p) => p.active && p.threshold > 0).toArray())
      .map((p) => ({ p, n: st.get(p.id) ?? 0 })).filter((x) => x.n < x.p.threshold).sort((a, b) => a.n - b.n);
  }, [], []);
  const open = (s?.sessions ?? []).filter((c) => c.status === 'ouverte');

  return (
    <div className="fade-in">
      <p className="mb-3 px-1 text-sm capitalize text-ink-3">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <div className="relative overflow-hidden rounded-[28px] bg-ink p-5 text-white">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-brand/25 blur-3xl" />
        <p className="relative text-sm text-white/60">Chiffre d'affaires du jour</p>
        <p className="tnum relative mt-1 text-[34px] font-bold leading-none tracking-tight">{fcfa(s?.revenue ?? 0)}</p>
        <div className="relative mt-5 grid grid-cols-3 gap-3 border-t border-white/10 pt-4">
          <Mini label="Bénéfice" value={fcfa(s?.profit ?? 0)} />
          <Mini label="Ventes" value={num(s?.count ?? 0)} />
          <Mini label="Panier moyen" value={fcfa(s?.avg ?? 0)} />
        </div>
      </div>

      {alerts.length > 0 && (
        <>
          <SectionTitle action={<button onClick={onAlerts} className="text-sm font-semibold text-ink">Tout voir</button>}>À surveiller</SectionTitle>
          <Card className="divide-y divide-line overflow-hidden">{alerts.map((a) => <AlertRow key={a.id} a={a} />)}</Card>
        </>
      )}

      <SectionTitle>Caisses ouvertes</SectionTitle>
      {open.length ? (
        <Card className="divide-y divide-line">
          {open.map((c) => (
            <div key={c.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={c.user_name} size={34} />
              <div className="min-w-0 flex-1"><div className="truncate font-semibold">{c.user_name}</div><div className="text-xs text-ink-3">Depuis {time(c.opened_at)}</div></div>
              {c.open_counted_beers !== c.open_expected_beers ? <Badge tone="alert">Écart</Badge> : <Badge tone="paid">En service</Badge>}
            </div>
          ))}
        </Card>
      ) : <Card className="px-4 py-4 text-sm text-ink-3">Aucune caisse ouverte pour le moment.</Card>}

      {low.length > 0 && (
        <>
          <SectionTitle action={<button onClick={onStock} className="text-sm font-semibold text-ink">Gérer</button>}>Stock bas</SectionTitle>
          <Card className="divide-y divide-line">
            {low.slice(0, 5).map(({ p, n }) => (
              <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-alert-soft text-alert"><PackageX size={18} /></span>
                <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                <span className="tnum font-bold text-alert">{n}</span><span className="text-xs text-ink-3">/ {p.threshold}</span>
              </div>
            ))}
          </Card>
        </>
      )}
    </div>
  );
}

const Mini = ({ label, value }: { label: string; value: string }) => (
  <div className="min-w-0"><p className="text-xs text-white/55">{label}</p><p className="tnum mt-0.5 truncate text-[15px] font-semibold">{value}</p></div>
);

const ALERT_ICON: Record<string, ReactNode> = {
  seuil: <PackageX size={18} />, ecart_ouverture: <AlertTriangle size={18} />, ecart_fermeture: <Wallet size={18} />, annulation: <Ban size={18} />
};
function AlertRow({ a, onClick }: { a: Alert; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={`flex gap-3 px-4 py-3 ${onClick ? 'cursor-pointer active:bg-canvas' : ''}`}>
      <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${a.read ? 'bg-canvas text-ink-3' : 'bg-alert-soft text-alert'}`}>{ALERT_ICON[a.type] ?? <Bell size={18} />}</span>
      <div className="min-w-0 flex-1">
        <p className={`text-[14px] leading-snug ${a.read ? 'text-ink-2' : 'font-medium text-ink'}`}>{a.message}</p>
        <p className="mt-0.5 text-xs text-ink-3">{dateTime(a.created_at)}</p>
      </div>
      {!a.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-alert" />}
    </div>
  );
}

function AlertsPage({ onClose }: { onClose: () => void }) {
  const alerts = useLiveQuery(() => db.alerts.orderBy('created_at').reverse().limit(300).toArray(), [], [] as Alert[]);
  const unread = alerts.filter((a) => !a.read);
  return (
    <Page title="Alertes" onBack={onClose}
      right={unread.length > 0 ? <Btn variant="ghost" size="sm" onClick={() => void markAlertsRead(unread.map((a) => a.id))}>Tout lu</Btn> : undefined}>
      {!alerts.length ? <Empty icon={<Bell size={22} />} title="Aucune alerte" text="Stock bas, écarts de caisse et annulations apparaîtront ici." /> : (
        <Card className="divide-y divide-line overflow-hidden">
          {alerts.map((a) => <AlertRow key={a.id} a={a} onClick={() => !a.read && void markAlertsRead([a.id])} />)}
        </Card>
      )}
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/*  Rapports : statistiques et journal                                 */
/* ------------------------------------------------------------------ */
function ReportsTab() {
  const [view, setView] = useState<'stats' | 'journal'>('stats');
  return (
    <div className="fade-in">
      <Segmented className="mb-4" value={view} onChange={setView} items={[{ id: 'stats', label: 'Statistiques' }, { id: 'journal', label: 'Journal' }]} />
      {view === 'stats' ? <Stats /> : <Journal />}
    </div>
  );
}

function Bar({ label, value, max, right, color = 'bg-ink' }: { label: string; value: number; max: number; right: string; color?: string }) {
  return (
    <div className="py-2">
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm"><span className="truncate font-medium">{label}</span><span className="tnum shrink-0 text-ink-3">{right}</span></div>
      <div className="h-1.5 rounded-full bg-canvas"><div className={`h-1.5 rounded-full ${color}`} style={{ width: `${max && value ? Math.max(2, (value / max) * 100) : 0}%` }} /></div>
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
      <Segmented value={period} onChange={(p) => { setPeriod(p); setOffset(0); }} items={[{ id: 'jour', label: 'Jour' }, { id: 'semaine', label: 'Semaine' }, { id: 'mois', label: 'Mois' }]} />
      <div className="my-3 flex items-center justify-between">
        <IconBtn label="Période précédente" onClick={() => setOffset((o) => o - 1)} className="bg-white shadow-card"><ChevronLeft size={20} /></IconBtn>
        <div className="font-semibold capitalize">{r.label}</div>
        <IconBtn label="Période suivante" onClick={() => setOffset((o) => Math.min(0, o + 1))} className={`bg-white shadow-card ${offset === 0 ? 'opacity-30' : ''}`}><ChevronRight size={20} /></IconBtn>
      </div>
      {s && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Kpi label="Chiffre d'affaires" value={fcfa(s.revenue)} strong />
            <Kpi label="Bénéfice" value={fcfa(s.profit)} strong />
            <Kpi label="Ventes" value={num(s.count)} />
            <Kpi label="Annulations" value={num(s.cancelled)} alert={s.cancelled > 0} />
          </div>
          <SectionTitle>Meilleures ventes</SectionTitle>
          <Card className="px-4 py-2">{s.top.length ? s.top.map((t) => <Bar key={t.name} label={t.name} value={t.qty} max={s.top[0].qty} right={`${t.qty} · ${fcfa(t.amount)}`} />) : <p className="py-3 text-sm text-ink-3">Aucune vente sur la période</p>}</Card>
          <SectionTitle>Encaissements</SectionTitle>
          <Card className="px-4 py-2">
            {s.pay.map((p) => <Bar key={p.id} label={p.label} value={p.amount} max={Math.max(1, ...s.pay.map((x) => x.amount))} right={fcfa(p.amount)}
              color={p.id === 'especes' ? 'bg-paid' : p.id === 'om' ? 'bg-[#FF6600]' : 'bg-brand'} />)}
          </Card>
          <SectionTitle>Par caissier</SectionTitle>
          <Card className="px-4 py-2">{s.byServer.length ? s.byServer.map((b) => <Bar key={b.name} label={b.name} value={b.amount} max={s.byServer[0].amount} right={`${b.count} · ${fcfa(b.amount)}`} />) : <p className="py-3 text-sm text-ink-3">Aucune vente sur la période</p>}</Card>
          <SectionTitle>Caisses</SectionTitle>
          {s.sessions.length ? (
            <div className="space-y-2">
              {s.sessions.map((c) => {
                const dOpen = c.open_counted_beers - c.open_expected_beers;
                const dB = c.close_counted_beers != null ? c.close_counted_beers - (c.close_expected_beers ?? 0) : 0;
                const dC = c.counted_cash != null ? c.counted_cash - (c.expected_cash ?? 0) : 0;
                return (
                  <Card key={c.id} className="p-4 text-sm">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate font-semibold">{c.user_name} <span className="font-normal text-ink-3">· {time(c.opened_at)}{c.closed_at ? ` → ${time(c.closed_at)}` : ''}</span></span>
                      {c.status === 'ouverte' ? <Badge tone="wait">Ouverte</Badge> : (dOpen || dB || dC) ? <Badge tone="alert">Écart</Badge> : <Badge tone="paid">Juste</Badge>}
                    </div>
                    <Line k="Bières à l'ouverture" v={`${c.open_counted_beers} / ${c.open_expected_beers}`} bad={!!dOpen} />
                    {c.status === 'fermee' && <>
                      <Line k="Bières à la fermeture" v={`${c.close_counted_beers} / ${c.close_expected_beers}`} bad={!!dB} />
                      <Line k="Espèces" v={`${fcfa(c.counted_cash ?? 0)} / ${fcfa(c.expected_cash ?? 0)}`} bad={!!dC} />
                    </>}
                  </Card>
                );
              })}
              <p className="px-1 text-xs text-ink-3">Compté / attendu.</p>
            </div>
          ) : <Card className="p-4 text-sm text-ink-3">Aucune caisse sur la période</Card>}
        </>
      )}
    </div>
  );
}

const Line = ({ k, v, bad }: { k: string; v: string; bad?: boolean }) => (
  <div className="flex justify-between gap-3 py-0.5"><span className="text-ink-3">{k}</span><span className={`tnum font-medium ${bad ? 'text-alert' : ''}`}>{v}</span></div>
);

function Kpi({ label, value, strong, alert }: { label: string; value: string; strong?: boolean; alert?: boolean }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-ink-3">{label}</p>
      <p className={`tnum mt-1 truncate font-bold tracking-tight ${strong ? 'text-xl' : 'text-lg'} ${alert ? 'text-alert' : ''}`}>{value}</p>
    </Card>
  );
}

const LOG_TYPES: Record<string, string> = {
  vente: 'Vente', commande: 'Commande', annulation: 'Annulation', ouverture_caisse: 'Ouverture', fermeture_caisse: 'Fermeture',
  ecart: 'Écart', stock: 'Stock', prix: 'Prix', seuil: 'Seuil', produit: 'Produit', compte: 'Compte', recu: 'Reçu', reglages: 'Réglages',
  connexion: 'Connexion', deconnexion: 'Déconnexion'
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
  const sel = `${inputCls} h-11 px-3 text-sm`;
  return (
    <div>
      <div className="mb-3 grid grid-cols-2 gap-2">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${sel} col-span-2`} />
        <select value={userId} onChange={(e) => setUserId(e.target.value)} className={sel}>
          <option value="">Tout le monde</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} className={sel}>
          <option value="">Toutes les actions</option>{Object.entries(LOG_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {!logs.length ? <Empty title="Aucune action" text="Changez la date ou les filtres." /> : (
        <Card className="divide-y divide-line">
          {logs.map((l) => (
            <div key={l.id} className="px-4 py-3">
              <div className="mb-0.5 flex items-center justify-between gap-2 text-xs text-ink-3">
                <span className="truncate">{time(l.created_at)} · {l.user_name}</span>
                <Badge tone={['ecart', 'annulation'].includes(l.type) ? 'alert' : l.type === 'vente' ? 'paid' : 'neutral'}>{LOG_TYPES[l.type] ?? l.type}</Badge>
              </div>
              <p className="text-[14px] leading-snug">{l.details}</p>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Stock et Plus                                                       */
/* ------------------------------------------------------------------ */
function StockTab() {
  const [view, setView] = useState<'products' | 'stock'>('stock');
  return (
    <div className="fade-in">
      <Segmented className="mb-4" value={view} onChange={setView} items={[{ id: 'stock', label: 'Stock' }, { id: 'products', label: 'Produits & prix' }]} />
      {view === 'stock' ? <StockPane /> : <ProductsPane />}
    </div>
  );
}

function MoreTab({ user }: { user: SessionUser }) {
  const [page, setPage] = useState<'cashiers' | 'receipt' | 'phone' | null>(null);
  const staff = useLiveQuery(() => db.staff.count(), [], 0);
  const install = useInstallAction();
  const Row = ({ icon, label, note, onClick }: { icon: ReactNode; label: string; note?: string; onClick: () => void }) => (
    <button onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-canvas">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-canvas text-ink-2">{icon}</span>
      <span className="flex-1 font-medium">{label}</span>
      {note && <span className="text-sm text-ink-3">{note}</span>}
      <ChevronRight size={18} className="text-ink-4" />
    </button>
  );
  return (
    <div className="fade-in">
      <Card className="mb-4 flex items-center gap-3 p-4">
        <Avatar name={user.name} size={44} />
        <div className="min-w-0"><p className="font-semibold">{user.name}</p><p className="truncate text-sm text-ink-3">Gérant · {user.login}</p></div>
      </Card>
      <Card className="divide-y divide-line overflow-hidden">
        <Row icon={<Users size={18} />} label="Caissiers" note={String(staff)} onClick={() => setPage('cashiers')} />
        <Row icon={<Receipt size={18} />} label="Reçu et imprimante" onClick={() => setPage('receipt')} />
        <Row icon={<Smartphone size={18} />} label="Téléphone et synchronisation" onClick={() => setPage('phone')} />
        {!install.state.installed && <Row icon={<Download size={18} />} label="Installer l'application" onClick={() => void install.run()} />}
      </Card>
      {install.sheet}
      <Btn variant="secondary" size="lg" className="mt-4 w-full" icon={<LogOut size={18} />} onClick={() => void logout()}>Se déconnecter</Btn>
      {page === 'cashiers' && <CashiersPage onClose={() => setPage(null)} />}
      {page === 'receipt' && <ReceiptSettingsPage onClose={() => setPage(null)} />}
      {page === 'phone' && <PhonePage onClose={() => setPage(null)} />}
    </div>
  );
}
