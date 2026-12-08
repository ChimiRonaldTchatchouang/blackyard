import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Camera, ClipboardCheck, PackagePlus, Plus, Search, UserPlus, Users, RefreshCw, KeyRound, Check } from 'lucide-react';
import { db } from '../lib/db';
import { saveProduct, saveSettings, stockAdjust, stockEntry, stockMap } from '../lib/actions';
import { createStaff, renameStaff, resetStaffPassword, setStaffActive } from '../lib/admin';
import { deactivateDevice, deviceNeedsReactivation, reactivateDevice, useDevice } from '../lib/auth';
import { syncNow, syncState } from '../lib/sync';
import { useSettings } from '../lib/settings';
import type { ReceiptSettings } from '../lib/settings';
import { compressImage } from '../lib/image';
import { dateTime, fcfa, normalize, nowIso, uuid } from '../lib/format';
import { CATEGORIES } from '../lib/types';
import type { Product, Staff } from '../lib/types';
import { IS_DEMO } from '../lib/config';
import { persistStorage, useInstall } from '../lib/install';
import { Avatar, Badge, Btn, Card, Chips, Empty, Field, inputCls, NumInput, Page, ProductImage, SectionTitle, Segmented, Sheet, toast, useSyncInfo } from '../components/ui';

/** E8 — gestion du gérant (G2 à G5). Tout fonctionne sans Internet. */

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-4" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Rechercher" type="search"
        className="h-11 w-full rounded-2xl border border-line bg-white pl-11 pr-3 text-[16px] outline-none placeholder:text-ink-4 focus:border-ink" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Produits et prix (G2, G4)                                          */
/* ------------------------------------------------------------------ */
export function ProductsPane() {
  const [editing, setEditing] = useState<Product | null>(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('Tout');
  const products = useLiveQuery(() => db.products.toCollection().sortBy('name'), [], []);
  const costs = useLiveQuery(async () => new Map((await db.product_costs.toArray()).map((c) => [c.product_id, c.purchase_price])), [], new Map<string, number>());
  const list = products.filter((p) => (cat === 'Tout' || p.category === cat) && (!q || normalize(p.name).includes(normalize(q))));
  const blank = (): Product => ({ id: uuid(), name: '', category: CATEGORIES[0], image: null, sale_price: 0, threshold: 0, active: true, updated_at: nowIso() });

  return (
    <div>
      <SearchBox value={q} onChange={setQ} />
      <div className="my-3"><Chips items={['Tout', ...CATEGORIES]} value={cat} onChange={setCat} /></div>
      {!list.length ? <Empty title="Aucun produit" text="Ajoutez votre première boisson avec le bouton +." /> : (
        <Card className="divide-y divide-line overflow-hidden">
          {list.map((p) => {
            const cost = costs.get(p.id) ?? 0;
            return (
              <button key={p.id} onClick={() => setEditing(p)} className={`flex w-full items-center gap-3 px-3 py-3 text-left active:bg-canvas ${p.active ? '' : 'opacity-50'}`}>
                <ProductImage src={p.image} name={p.name} className="h-12 w-12 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{p.name}</div>
                  <div className="text-xs text-ink-3">{p.active ? p.category : 'Retiré de la vente'}</div>
                </div>
                <div className="text-right">
                  <div className="tnum font-semibold">{fcfa(p.sale_price)}</div>
                  <div className="tnum text-xs text-paid">+{fcfa(p.sale_price - cost)}</div>
                </div>
              </button>
            );
          })}
        </Card>
      )}
      <button aria-label="Nouveau produit" onClick={() => setEditing(blank())}
        className="safe-b fixed bottom-24 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-ink text-white shadow-float active:scale-95">
        <Plus size={26} />
      </button>
      {editing && <ProductSheet product={editing} cost={costs.get(editing.id)} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ProductSheet({ product, cost, onClose }: { product: Product; cost?: number; onClose: () => void }) {
  const [p, setP] = useState<Product>(product);
  const [buy, setBuy] = useState(cost != null ? String(cost) : '');
  const [sell, setSell] = useState(product.sale_price ? String(product.sale_price) : '');
  const [threshold, setThreshold] = useState(String(product.threshold || ''));
  const [busy, setBusy] = useState(false);
  const isNew = !product.name;
  const margin = Number(sell || 0) - Number(buy || 0);

  const pickImage = async (f?: File) => {
    if (!f) return;
    try { setP({ ...p, image: await compressImage(f) }); } catch (e) { toast((e as Error).message, 'err'); }
  };
  const save = async () => {
    if (!p.name.trim() || sell === '' || buy === '') return toast('Nom, prix d’achat et prix de vente requis', 'err');
    setBusy(true);
    try {
      await saveProduct({ ...p, name: p.name.trim(), sale_price: Number(sell), threshold: Number(threshold || 0) }, Number(buy));
      toast('Produit enregistré'); onClose();
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };

  return (
    <Sheet onClose={onClose} title={isNew ? 'Nouveau produit' : 'Modifier le produit'}
      footer={<Btn size="lg" className="w-full" onClick={save} disabled={busy}>Enregistrer</Btn>}>
      <label className="mb-4 flex cursor-pointer items-center gap-4">
        <div className="relative">
          <ProductImage src={p.image} name={p.name || '?'} className="h-20 w-20 rounded-2xl" />
          <span className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-ink text-white"><Camera size={15} /></span>
        </div>
        <span className="text-sm font-medium text-ink-2">{p.image ? 'Changer la photo' : 'Ajouter une photo'}</span>
        <input type="file" accept="image/*" className="hidden" onChange={(e) => void pickImage(e.target.files?.[0])} />
      </label>
      <Field label="Nom"><input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} className={inputCls} placeholder="ex. 33 Export" /></Field>
      <Field label="Catégorie">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button key={c} type="button" onClick={() => setP({ ...p, category: c })}
              className={`h-9 rounded-full px-3.5 text-sm font-medium ${p.category === c ? 'bg-ink text-white' : 'border border-line text-ink-2'}`}>{c}</button>
          ))}
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Prix d'achat"><NumInput value={buy} onChange={setBuy} placeholder="FCFA" /></Field>
        <Field label="Prix de vente"><NumInput value={sell} onChange={setSell} placeholder="FCFA" /></Field>
      </div>
      <div className={`mb-4 flex items-center justify-between rounded-2xl px-4 py-3 text-sm ${margin >= 0 ? 'bg-paid-soft text-paid' : 'bg-alert-soft text-alert'}`}>
        <span className="font-medium">Marge par unité</span>
        <span className="tnum font-bold">{fcfa(margin)}{Number(sell) > 0 && <span className="font-medium opacity-70"> · {Math.round((margin / Number(sell)) * 100)} %</span>}</span>
      </div>
      <Field label="Alerte stock bas" hint="Le gérant est prévenu quand le stock passe sous ce nombre. Laisser vide pour ne pas être alerté.">
        <NumInput value={threshold} onChange={setThreshold} placeholder="ex. 12" />
      </Field>
      <label className="flex items-center justify-between rounded-2xl border border-line px-4 py-3">
        <span className="font-medium">En vente</span>
        <input type="checkbox" checked={p.active} onChange={(e) => setP({ ...p, active: e.target.checked })} className="h-6 w-6 accent-black" />
      </label>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/*  Stock (G3) : entrées et inventaire                                  */
/* ------------------------------------------------------------------ */
export function StockPane() {
  const [mode, setMode] = useState<'entry' | 'inventory' | null>(null);
  const [q, setQ] = useState('');
  const products = useLiveQuery(() => db.products.filter((p) => p.active).sortBy('name'), [], []);
  const stock = useLiveQuery(() => stockMap(), [], new Map<string, number>());
  const lowCount = products.filter((p) => p.threshold > 0 && (stock.get(p.id) ?? 0) < p.threshold).length;
  const beers = products.filter((p) => p.category === 'Bières').reduce((s, p) => s + (stock.get(p.id) ?? 0), 0);
  const list = products.filter((p) => !q || normalize(p.name).includes(normalize(q)));

  return (
    <div>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <Card className="p-4"><p className="text-xs font-medium text-ink-3">Bières en stock</p><p className="tnum mt-1 text-2xl font-bold">{beers}</p></Card>
        <Card className="p-4"><p className="text-xs font-medium text-ink-3">Sous le seuil</p><p className={`tnum mt-1 text-2xl font-bold ${lowCount ? 'text-alert' : ''}`}>{lowCount}</p></Card>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <Btn icon={<PackagePlus size={18} />} onClick={() => setMode('entry')}>Entrée</Btn>
        <Btn variant="secondary" icon={<ClipboardCheck size={18} />} onClick={() => setMode('inventory')}>Inventaire</Btn>
      </div>
      <SearchBox value={q} onChange={setQ} />
      <Card className="mt-3 divide-y divide-line overflow-hidden">
        {list.map((p) => {
          const s = stock.get(p.id) ?? 0;
          const low = p.threshold > 0 && s < p.threshold;
          return (
            <div key={p.id} className="flex items-center gap-3 px-3 py-3">
              <ProductImage src={p.image} name={p.name} className="h-10 w-10 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{p.name}</div>
                {p.threshold > 0 && <div className="text-xs text-ink-3">Alerte sous {p.threshold}</div>}
              </div>
              {low && <Badge tone="alert">Bas</Badge>}
              <span className={`tnum w-12 text-right text-lg font-bold ${low ? 'text-alert' : ''}`}>{s}</span>
            </div>
          );
        })}
      </Card>
      {mode && <StockSheet mode={mode} products={products} stock={stock} onClose={() => setMode(null)} />}
    </div>
  );
}

function StockSheet({ mode, products, stock, onClose }: { mode: 'entry' | 'inventory'; products: Product[]; stock: Map<string, number>; onClose: () => void }) {
  const [val, setVal] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const shown = useMemo(() => products.filter((p) => !q || normalize(p.name).includes(normalize(q))), [products, q]);
  const filled = Object.values(val).filter((v) => v !== '').length;
  const save = async () => {
    try {
      if (mode === 'entry') {
        await stockEntry(products.map((p) => ({ product: p, qty: Number(val[p.id] || 0) })));
        toast('Stock mis à jour');
      } else {
        const n = await stockAdjust(products.filter((p) => val[p.id]).map((p) => ({ product: p, counted: Number(val[p.id]) })));
        toast(`${n} produit(s) corrigé(s)`);
      }
      onClose();
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <Sheet onClose={onClose} title={mode === 'entry' ? 'Entrée en stock' : 'Inventaire'}
      subtitle={mode === 'entry' ? 'Quantités reçues' : 'Quantités réellement comptées ; l\'écart est noté au journal'}
      footer={<Btn size="lg" className="w-full" disabled={!filled} onClick={save}>{mode === 'entry' ? 'Ajouter au stock' : 'Valider l\'inventaire'}{filled ? ` (${filled})` : ''}</Btn>}>
      <div className="mb-2"><SearchBox value={q} onChange={setQ} /></div>
      <div className="divide-y divide-line">
        {shown.map((p) => {
          const v = val[p.id] ?? '';
          const theo = stock.get(p.id) ?? 0;
          const diff = mode === 'inventory' && v !== '' ? Number(v) - theo : 0;
          return (
            <div key={p.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{p.name}</div>
                <div className="text-xs text-ink-3">En stock : {theo}{diff !== 0 && <span className={`ml-2 font-semibold ${diff > 0 ? 'text-paid' : 'text-alert'}`}>{diff > 0 ? '+' : ''}{diff}</span>}</div>
              </div>
              <div className="w-24 shrink-0"><NumInput value={v} onChange={(x) => setVal({ ...val, [p.id]: x })} placeholder={mode === 'entry' ? '+0' : '—'} className="h-11 text-center" /></div>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/*  Caissiers (G5) — sans Internet                                      */
/* ------------------------------------------------------------------ */
export function CashiersPage({ onClose }: { onClose: () => void }) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Staff | null>(null);
  const staff = useLiveQuery(() => db.staff.toCollection().sortBy('name'), [], []);
  const pendingIds = useLiveQuery(async () => new Set((await db.outbox.where('table').equals('staff').toArray()).map((e) => String(e.row.id))), [], new Set<string>());
  return (
    <Page title="Caissiers" onBack={onClose}>
      <Btn size="lg" className="mb-3 w-full" icon={<UserPlus size={19} />} onClick={() => setCreating(true)}>Nouveau caissier</Btn>
      <p className="mb-4 px-1 text-xs text-ink-3">Fonctionne sans Internet. Le compte est utilisable tout de suite sur ce téléphone, et sur les téléphones de caisse après leur prochaine synchronisation.</p>
      {!staff.length ? <Empty icon={<Users size={22} />} title="Aucun caissier" text="Créez un compte pour chaque personne qui encaisse." /> : (
        <Card className="divide-y divide-line overflow-hidden">
          {staff.map((s) => (
            <button key={s.id} onClick={() => setEditing(s)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-canvas">
              <Avatar name={s.name} />
              <div className="min-w-0 flex-1">
                <div className={`truncate font-semibold ${s.active ? '' : 'text-ink-3 line-through'}`}>{s.name}</div>
                <div className="truncate text-xs text-ink-3">{s.login}{!IS_DEMO && pendingIds.has(s.id) ? ' · en attente d\'envoi' : ''}</div>
              </div>
              {s.active ? <Badge tone="paid">Actif</Badge> : <Badge tone="alert">Désactivé</Badge>}
            </button>
          ))}
        </Card>
      )}
      {creating && <CreateCashier onClose={() => setCreating(false)} />}
      {editing && <EditCashier staff={editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}

function CreateCashier({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [login, setLogin] = useState('');
  const [touched, setTouched] = useState(false);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ name: string; login: string; pw: string } | null>(null);
  const autoLogin = normalize(name).replace(/[^a-z0-9]/g, '');

  if (done) {
    return (
      <Sheet onClose={onClose}>
        <div className="pb-2 pt-4 text-center">
          <div className="pop mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-paid text-white"><Check size={28} strokeWidth={3} /></div>
          <h2 className="text-lg font-semibold">Compte de {done.name} créé</h2>
          <p className="mt-1 text-sm text-ink-3">Donnez-lui ces informations :</p>
          <div className="mx-auto mt-4 max-w-xs space-y-2 rounded-2xl bg-canvas p-4 text-left">
            <div className="flex justify-between"><span className="text-ink-3">Identifiant</span><b className="font-mono">{done.login}</b></div>
            <div className="flex justify-between"><span className="text-ink-3">Mot de passe</span><b className="font-mono">{done.pw}</b></div>
          </div>
          <Btn size="lg" className="mt-5 w-full" onClick={onClose}>Terminé</Btn>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet onClose={onClose} title="Nouveau caissier"
      footer={<Btn size="lg" className="w-full" disabled={busy} onClick={async () => {
        setBusy(true);
        try { const s = await createStaff(name, touched ? login : autoLogin, pw); setDone({ name: s.name, login: s.login, pw }); }
        catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
      }}>Créer le compte</Btn>}>
      <Field label="Nom"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="ex. Aïcha" autoCapitalize="words" /></Field>
      <Field label="Identifiant de connexion" hint="Sans espace ni accent.">
        <input value={touched ? login : autoLogin} onChange={(e) => { setTouched(true); setLogin(e.target.value); }} autoCapitalize="none" autoCorrect="off" className={inputCls} placeholder="ex. aicha" />
      </Field>
      <Field label="Mot de passe" hint="4 caractères minimum ; un code à 4 chiffres suffit.">
        <input value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls} placeholder="ex. 2580" autoCapitalize="none" />
      </Field>
    </Sheet>
  );
}

function EditCashier({ staff, onClose }: { staff: Staff; onClose: () => void }) {
  const [name, setName] = useState(staff.name);
  const [pw, setPw] = useState('');
  const run = async (fn: () => Promise<void>, ok: string) => {
    try { await fn(); toast(ok); onClose(); } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <Sheet onClose={onClose} title={staff.name} subtitle={`Identifiant : ${staff.login}`}>
      <Field label="Nom">
        <div className="flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          {name.trim() !== staff.name && <Btn onClick={() => run(() => renameStaff(staff, name), 'Nom modifié')}>OK</Btn>}
        </div>
      </Field>
      <Field label="Nouveau mot de passe">
        <div className="flex gap-2">
          <input value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls} placeholder="4 caractères minimum" autoCapitalize="none" />
          <Btn disabled={pw.length < 4} icon={<KeyRound size={17} />} onClick={() => run(() => resetStaffPassword(staff, pw), 'Mot de passe changé')}>OK</Btn>
        </div>
      </Field>
      <Btn size="lg" className="mt-2 w-full" variant={staff.active ? 'secondary' : 'success'}
        onClick={() => run(() => setStaffActive(staff, !staff.active), staff.active ? 'Compte désactivé' : 'Compte réactivé')}>
        <span className={staff.active ? 'text-alert' : ''}>{staff.active ? 'Désactiver le compte' : 'Réactiver le compte'}</span>
      </Btn>
      {staff.active && <p className="mt-2 pb-2 text-center text-xs text-ink-3">Il ne pourra plus se connecter et sera déconnecté à la prochaine synchronisation.</p>}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/*  Reçu et imprimante                                                  */
/* ------------------------------------------------------------------ */
export function ReceiptSettingsPage({ onClose }: { onClose: () => void }) {
  const current = useSettings();
  const [v, setV] = useState<ReceiptSettings | null>(null);
  const val = v ?? current;
  const set = (k: keyof ReceiptSettings, x: string | number) => setV({ ...val, [k]: x });
  return (
    <Page title="Reçu et imprimante" onBack={onClose}>
      <Card className="p-4">
        <Field label="Nom de l'établissement"><input value={val.name} onChange={(e) => set('name', e.target.value)} className={inputCls} /></Field>
        <Field label="Adresse ou slogan"><input value={val.tagline} onChange={(e) => set('tagline', e.target.value)} className={inputCls} /></Field>
        <Field label="Téléphone"><input value={val.phone} onChange={(e) => set('phone', e.target.value)} className={inputCls} /></Field>
        <Field label="Message en bas du reçu"><input value={val.thanks} onChange={(e) => set('thanks', e.target.value)} className={inputCls} /></Field>
        <p className="mb-1.5 text-[13px] font-medium text-ink-2">Largeur du papier</p>
        <Segmented value={String(val.width)} onChange={(w) => set('width', Number(w))} items={[{ id: '32', label: '58 mm' }, { id: '48', label: '80 mm' }]} />
      </Card>
      <Btn size="lg" className="mt-4 w-full" disabled={!v} onClick={async () => {
        try { await saveSettings({ ...val }); setV(null); toast('Réglages enregistrés'); } catch (e) { toast((e as Error).message, 'err'); }
      }}>Enregistrer</Btn>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/*  Téléphone et synchronisation                                        */
/* ------------------------------------------------------------------ */
export function PhonePage({ onClose }: { onClose: () => void }) {
  const device = useDevice();
  const { pending, online, lastSync } = useSyncInfo();
  const rejected = useLiveQuery(() => db.rejected.toArray(), [], []);
  const [busy, setBusy] = useState(false);
  const inst = useInstall();
  const Row = ({ k, v }: { k: string; v: string }) => (
    <div className="flex justify-between gap-3 px-4 py-3 text-sm"><span className="text-ink-3">{k}</span><span className="text-right font-medium">{v}</span></div>
  );
  return (
    <Page title="Téléphone et synchronisation" onBack={onClose}>
      {deviceNeedsReactivation() && <p className="mb-3 rounded-2xl bg-wait-soft p-3 text-sm font-medium text-wait">Synchronisation en pause : réactivez ce téléphone (avec Internet). Les données sont gardées.</p>}
      <Card className="divide-y divide-line">
        <Row k="Type" v={device?.mode === 'gerant' ? 'Téléphone du gérant' : 'Téléphone de caisse'} />
        <Row k="Compte d'activation" v={device?.email ?? '—'} />
        <Row k="Réseau" v={IS_DEMO ? 'Démo (local)' : online ? 'Connecté' : 'Hors ligne'} />
        <Row k="En attente d'envoi" v={String(pending)} />
        <Row k="Dernière synchro" v={lastSync ? dateTime(lastSync) : '—'} />
        <Row k="Application installée" v={inst.installed ? 'Oui' : 'Non (ouverte dans le navigateur)'} />
        <Row k="Prête sans Internet" v={inst.offlineReady ? 'Oui' : inst.preparing ? 'Téléchargement…' : 'Non'} />
        <Row k="Données protégées" v={inst.persisted ? 'Oui' : inst.persisted === false ? 'Non' : '—'} />
        {syncState.lastError && <Row k="Dernier problème" v={syncState.lastError} />}
      </Card>
      {!IS_DEMO && <Btn size="lg" className="mt-4 w-full" disabled={busy || !online} icon={<RefreshCw size={18} />}
        onClick={async () => { setBusy(true); await syncNow(); setBusy(false); toast(syncState.lastError || 'Synchronisé', syncState.lastError ? 'err' : 'ok'); }}>Synchroniser maintenant</Btn>}
      {inst.persisted === false && (
        <Btn variant="secondary" className="mt-3 w-full" onClick={() => void persistStorage().then(() => toast('Demande envoyée au téléphone'))}>Protéger les données de ce téléphone</Btn>
      )}
      {rejected.length > 0 && (
        <>
          <SectionTitle>Refusé par le serveur ({rejected.length})</SectionTitle>
          <Card className="divide-y divide-line">{rejected.slice(-5).map((r) => <p key={r.seq} className="px-4 py-3 text-sm text-alert">{r.table} : {r.error}</p>)}</Card>
        </>
      )}
      <SectionTitle>Avancé</SectionTitle>
      <Card className="divide-y divide-line overflow-hidden">
        {!IS_DEMO && (
          <button onClick={() => void reactivateDevice()} className="w-full px-4 py-3.5 text-left active:bg-canvas">
            <p className="font-medium">Réactiver ce téléphone</p>
            <p className="text-xs text-ink-3">Si la synchro est en pause ou si le mot de passe du compte a changé. Les données sont gardées.</p>
          </button>
        )}
        <button onClick={async () => { try { await deactivateDevice(); } catch (e) { toast((e as Error).message, 'err'); } }} className="w-full px-4 py-3.5 text-left active:bg-canvas">
          <p className="font-medium text-alert">{IS_DEMO ? 'Réinitialiser la démo' : 'Retirer l\'activation et effacer'}</p>
          {!IS_DEMO && <p className="text-xs text-ink-3">Refusé tant que des ventes n'ont pas été envoyées.</p>}
        </button>
      </Card>
    </Page>
  );
}
