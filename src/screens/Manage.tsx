import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { saveProduct, saveSettings, stockAdjust, stockEntry, stockMap } from '../lib/actions';
import { createStaff, renameStaff, resetStaffPassword, setStaffActive } from '../lib/admin';
import { deactivateDevice, deviceNeedsReactivation, reactivateDevice, useDevice } from '../lib/auth';
import { subscribeSync, syncNow, syncState } from '../lib/sync';
import { useSettings, ReceiptSettings } from '../lib/settings';
import { dateTime } from '../lib/format';
import { compressImage } from '../lib/image';
import { fcfa, normalize, nowIso, uuid } from '../lib/format';
import { CATEGORIES } from '../lib/types';
import type { Product, Staff } from '../lib/types';
import { IS_DEMO } from '../lib/config';
import { Btn, Field, inputCls, Modal, NumInput, ProductImage, Tabs, toast } from '../components/ui';

type ManageTab = 'produits' | 'stock' | 'caissiers' | 'recu' | 'telephone';

/** E8 — gestion : produits (G2, G4), stock (G3), caissiers (G5), reçu, téléphone. Tout marche hors ligne. */
export default function Manage() {
  const [tab, setTab] = useState<ManageTab>('produits');
  return (
    <div className="fade-in pt-2">
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'produits', label: 'Produits' }, { id: 'stock', label: 'Stock' }, { id: 'caissiers', label: 'Caissiers' },
        { id: 'recu', label: 'Reçu' }, { id: 'telephone', label: 'Téléphone' }
      ]} />
      <div className="mt-4">
        {tab === 'produits' && <Products />}
        {tab === 'stock' && <Stock />}
        {tab === 'caissiers' && <Cashiers />}
        {tab === 'recu' && <ReceiptSettingsForm />}
        {tab === 'telephone' && <PhoneStatus />}
      </div>
    </div>
  );
}

// ---------------- Produits ----------------
function Products() {
  const [editing, setEditing] = useState<Product | null>(null);
  const [q, setQ] = useState('');
  const products = useLiveQuery(() => db.products.toCollection().sortBy('name'), [], []);
  const costs = useLiveQuery(async () => new Map((await db.product_costs.toArray()).map((c) => [c.product_id, c.purchase_price])), [], new Map<string, number>());
  const list = products.filter((p) => !q || normalize(p.name).includes(normalize(q)));
  const blank = (): Product => ({ id: uuid(), name: '', category: CATEGORIES[0], image: null, sale_price: 0, threshold: 0, active: true, updated_at: nowIso() });

  return (
    <div>
      <div className="mb-3 flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher…" className={inputCls} type="search" />
        <Btn onClick={() => setEditing(blank())} className="shrink-0">+ Produit</Btn>
      </div>
      <ul className="space-y-2">
        {list.map((p) => {
          const cost = costs.get(p.id) ?? 0;
          return (
            <li key={p.id} onClick={() => setEditing(p)} className={`flex items-center gap-3 rounded-2xl bg-ink-800 p-3 ${p.active ? '' : 'opacity-50'}`}>
              <ProductImage src={p.image} name={p.name} className="h-14 w-14 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{p.name}{!p.active && ' · désactivé'}</div>
                <div className="text-xs text-gray-400">{p.category} · achat {fcfa(cost)}</div>
              </div>
              <div className="text-right">
                <div className="font-bold text-brand">{fcfa(p.sale_price)}</div>
                <div className="text-xs text-green-400">marge {fcfa(p.sale_price - cost)}</div>
              </div>
            </li>
          );
        })}
      </ul>
      {editing && <ProductForm product={editing} cost={costs.get(editing.id)} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ProductForm({ product, cost, onClose }: { product: Product; cost?: number; onClose: () => void }) {
  const [p, setP] = useState<Product>(product);
  const [buy, setBuy] = useState(cost != null ? String(cost) : '');
  const [sell, setSell] = useState(product.sale_price ? String(product.sale_price) : '');
  const [threshold, setThreshold] = useState(String(product.threshold || ''));
  const [busy, setBusy] = useState(false);
  const margin = Number(sell || 0) - Number(buy || 0);
  const isNew = !cost && !product.name;

  const pickImage = async (f?: File) => {
    if (!f) return;
    try { setP({ ...p, image: await compressImage(f) }); } catch (e) { toast((e as Error).message, 'err'); }
  };
  const save = async () => {
    if (!p.name.trim() || sell === '' || buy === '') return toast('Nom, prix d’achat et prix de vente requis', 'err');
    setBusy(true);
    try {
      await saveProduct({ ...p, name: p.name.trim(), sale_price: Number(sell), threshold: Number(threshold || 0) }, Number(buy));
      toast('Produit enregistré');
      onClose();
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={isNew ? 'Nouveau produit' : 'Modifier le produit'}>
      <label className="mb-4 flex cursor-pointer items-center gap-4">
        <ProductImage src={p.image} name={p.name || '?'} className="h-24 w-24 rounded-2xl" />
        <span className="rounded-xl bg-ink-700 px-4 py-3 text-sm">Choisir une photo</span>
        <input type="file" accept="image/*" className="hidden" onChange={(e) => void pickImage(e.target.files?.[0])} />
      </label>
      <Field label="Nom"><input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} className={inputCls} /></Field>
      <Field label="Catégorie">
        <select value={p.category} onChange={(e) => setP({ ...p, category: e.target.value })} className={inputCls}>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Prix d'achat (FCFA)"><NumInput value={buy} onChange={setBuy} /></Field>
        <Field label="Prix de vente (FCFA)"><NumInput value={sell} onChange={setSell} /></Field>
      </div>
      <div className={`mb-3 rounded-xl p-3 text-sm ${margin >= 0 ? 'bg-paid/20 text-green-300' : 'bg-alert/20 text-red-300'}`}>
        Marge : <b>{fcfa(margin)}</b>{Number(sell) > 0 && ` (${Math.round((margin / Number(sell)) * 100)} % du prix de vente)`}
      </div>
      <Field label="Seuil d'alerte (quantité minimale)" hint="Une alerte part quand le stock passe sous ce nombre. 0 = pas d'alerte.">
        <NumInput value={threshold} onChange={setThreshold} />
      </Field>
      <label className="mb-4 flex items-center justify-between rounded-xl bg-ink-700 p-3">
        <span>Produit en vente</span>
        <input type="checkbox" checked={p.active} onChange={(e) => setP({ ...p, active: e.target.checked })} className="h-6 w-6 accent-amber-400" />
      </label>
      <Btn big className="w-full" onClick={save} disabled={busy}>Enregistrer</Btn>
    </Modal>
  );
}

// ---------------- Stock ----------------
function Stock() {
  const [entry, setEntry] = useState(false);
  const [inventory, setInventory] = useState(false);
  const products = useLiveQuery(() => db.products.filter((p) => p.active).sortBy('name'), [], []);
  const stock = useLiveQuery(() => stockMap(), [], new Map<string, number>());
  const low = products.filter((p) => p.threshold > 0 && (stock.get(p.id) ?? 0) < p.threshold);
  const beers = products.filter((p) => p.category === 'Bières').reduce((s, p) => s + (stock.get(p.id) ?? 0), 0);

  return (
    <div>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-ink-800 p-4"><div className="text-xs text-gray-400">Bières en stock (théorique)</div><div className="text-2xl font-black">{beers}</div></div>
        <div className={`rounded-2xl p-4 ${low.length ? 'bg-alert' : 'bg-ink-800'}`}><div className="text-xs">Sous le seuil</div><div className="text-2xl font-black">{low.length}</div></div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3">
        <Btn big onClick={() => setEntry(true)}>+ Entrée en stock</Btn>
        <Btn big variant="dark" onClick={() => setInventory(true)}>Inventaire</Btn>
      </div>
      <ul className="space-y-2">
        {products.map((p) => {
          const s = stock.get(p.id) ?? 0;
          const isLow = p.threshold > 0 && s < p.threshold;
          return (
            <li key={p.id} className={`flex items-center gap-3 rounded-2xl bg-ink-800 p-3 ${isLow ? 'border-l-4 border-alert' : ''}`}>
              <ProductImage src={p.image} name={p.name} className="h-12 w-12 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{p.name}</div>
                <div className="text-xs text-gray-400">Seuil : {p.threshold || '—'}</div>
              </div>
              <div className={`text-2xl font-black ${isLow ? 'text-red-400' : ''}`}>{s}</div>
            </li>
          );
        })}
      </ul>
      {entry && <StockEntryForm products={products} onClose={() => setEntry(false)} />}
      {inventory && <InventoryForm products={products} stock={stock} onClose={() => setInventory(false)} />}
    </div>
  );
}

function StockEntryForm({ products, onClose }: { products: Product[]; onClose: () => void }) {
  const [qty, setQty] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const shown = useMemo(() => products.filter((p) => !q || normalize(p.name).includes(normalize(q))), [products, q]);
  const save = async () => {
    try {
      await stockEntry(products.map((p) => ({ product: p, qty: Number(qty[p.id] || 0) })));
      toast('Stock mis à jour');
      onClose();
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <Modal open onClose={onClose} title="Entrée en stock">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher…" className={`${inputCls} mb-3`} type="search" />
      <div className="mb-4 space-y-2">
        {shown.map((p) => (
          <div key={p.id} className="flex items-center gap-3">
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <div className="w-24 shrink-0"><NumInput value={qty[p.id] ?? ''} onChange={(v) => setQty({ ...qty, [p.id]: v })} placeholder="0" className="text-center" /></div>
          </div>
        ))}
      </div>
      <Btn big className="w-full" onClick={save}>Valider l'entrée</Btn>
    </Modal>
  );
}

function InventoryForm({ products, stock, onClose }: { products: Product[]; stock: Map<string, number>; onClose: () => void }) {
  const [counted, setCounted] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const shown = products.filter((p) => !q || normalize(p.name).includes(normalize(q)));
  const save = async () => {
    try {
      const lines = products.filter((p) => counted[p.id] !== undefined && counted[p.id] !== '').map((p) => ({ product: p, counted: Number(counted[p.id]) }));
      const n = await stockAdjust(lines);
      toast(`${n} produit(s) corrigé(s)`);
      onClose();
    } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <Modal open onClose={onClose} title="Inventaire">
      <p className="mb-3 text-sm text-gray-400">Saisissez la quantité réellement comptée. Seuls les produits remplis sont corrigés ; l'écart est inscrit au journal.</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher…" className={`${inputCls} mb-3`} type="search" />
      <div className="mb-4 space-y-2">
        {shown.map((p) => {
          const v = counted[p.id];
          const diff = v ? Number(v) - (stock.get(p.id) ?? 0) : 0;
          return (
            <div key={p.id} className="flex items-center gap-3">
              <span className="min-w-0 flex-1"><span className="block truncate">{p.name}</span><span className="text-xs text-gray-400">théorique {stock.get(p.id) ?? 0}</span></span>
              {v && diff !== 0 && <span className={`text-xs font-bold ${diff > 0 ? 'text-green-400' : 'text-red-400'}`}>{diff > 0 ? '+' : ''}{diff}</span>}
              <div className="w-20 shrink-0"><NumInput value={v ?? ''} onChange={(x) => setCounted({ ...counted, [p.id]: x })} placeholder="—" className="text-center" /></div>
            </div>
          );
        })}
      </div>
      <Btn big className="w-full" onClick={save}>Valider l'inventaire</Btn>
    </Modal>
  );
}

// ---------------- Caissiers (G5) — fonctionne sans Internet ----------------
function Cashiers() {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Staff | null>(null);
  const staff = useLiveQuery(() => db.staff.toCollection().sortBy('name'), [], []);
  const pendingIds = useLiveQuery(async () => new Set((await db.outbox.where('table').equals('staff').toArray()).map((e) => String(e.row.id))), [], new Set<string>());
  return (
    <div>
      <div className="mb-3 rounded-2xl bg-ink-800 p-3 text-sm text-gray-300">
        Créez ici les comptes des caissiers, <b className="text-white">même sans Internet</b>. Le caissier peut se connecter tout de suite
        sur ce téléphone, et sur les téléphones de caisse dès qu'ils se sont synchronisés.
      </div>
      <Btn big className="mb-4 w-full" onClick={() => setCreating(true)}>+ Nouveau caissier</Btn>
      {!staff.length && <p className="py-6 text-center text-gray-400">Aucun caissier pour l'instant</p>}
      <ul className="space-y-2">
        {staff.map((s) => (
          <li key={s.id} onClick={() => setEditing(s)} className={`rounded-2xl bg-ink-800 p-4 ${s.active ? '' : 'opacity-60'}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-semibold">{s.name}</div>
                <div className="text-xs text-gray-400">Identifiant : <span className="font-mono text-gray-200">{s.login}</span></div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${s.active ? 'bg-paid/20 text-green-300' : 'bg-alert/20 text-red-300'}`}>{s.active ? 'Actif' : 'Désactivé'}</span>
                {!IS_DEMO && pendingIds.has(s.id) && <span className="text-[11px] text-orange-300">en attente d'envoi</span>}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {creating && <CreateCashier onClose={() => setCreating(false)} />}
      {editing && <EditCashier staff={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CreateCashier({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [login, setLogin] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ login: string; pw: string } | null>(null);
  if (done) {
    return (
      <Modal open onClose={onClose} title="Compte créé">
        <p className="mb-3 text-gray-300">Communiquez ces informations au caissier :</p>
        <div className="mb-4 rounded-2xl bg-ink-700 p-4 font-mono text-lg">
          <div>Identifiant : <b className="text-brand">{done.login}</b></div>
          <div>Mot de passe : <b className="text-brand">{done.pw}</b></div>
        </div>
        <Btn big className="w-full" onClick={onClose}>Terminé</Btn>
      </Modal>
    );
  }
  return (
    <Modal open onClose={onClose} title="Nouveau caissier">
      <Field label="Nom affiché"><input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => !login && setLogin(normalize(name).replace(/[^a-z0-9]/g, ''))} className={inputCls} placeholder="ex. Aïcha" /></Field>
      <Field label="Identifiant de connexion" hint="Sans espace ni accent, au moins 3 caractères.">
        <input value={login} onChange={(e) => setLogin(e.target.value)} autoCapitalize="none" autoCorrect="off" className={inputCls} placeholder="ex. aicha" />
      </Field>
      <Field label="Mot de passe provisoire" hint="4 caractères minimum (un code à 4 chiffres suffit).">
        <input value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls} />
      </Field>
      <Btn big className="w-full" disabled={busy} onClick={async () => {
        setBusy(true);
        try { const s = await createStaff(name, login, pw); setDone({ login: s.login, pw }); }
        catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
      }}>Créer le compte</Btn>
    </Modal>
  );
}

function EditCashier({ staff, onClose }: { staff: Staff; onClose: () => void }) {
  const [name, setName] = useState(staff.name);
  const [pw, setPw] = useState('');
  const run = async (fn: () => Promise<void>, ok: string) => {
    try { await fn(); toast(ok); onClose(); } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <Modal open onClose={onClose} title={staff.name}>
      <p className="mb-4 text-sm text-gray-400">Identifiant : <span className="font-mono text-white">{staff.login}</span></p>
      <Field label="Nom affiché"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
      {name.trim() !== staff.name && <Btn className="mb-4 w-full" onClick={() => run(() => renameStaff(staff, name), 'Nom modifié')}>Enregistrer le nom</Btn>}
      <Field label="Nouveau mot de passe">
        <input value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls} placeholder="4 caractères minimum" />
      </Field>
      <Btn className="mb-4 w-full" variant="dark" disabled={pw.length < 4} onClick={() => run(() => resetStaffPassword(staff, pw), 'Mot de passe changé')}>Changer le mot de passe</Btn>
      <Btn big className="w-full" variant={staff.active ? 'danger' : 'success'}
        onClick={() => run(() => setStaffActive(staff, !staff.active), staff.active ? 'Compte désactivé' : 'Compte réactivé')}>
        {staff.active ? 'Désactiver le compte' : 'Réactiver le compte'}
      </Btn>
      {staff.active && <p className="mt-2 text-center text-xs text-gray-400">Le caissier sera déconnecté à la prochaine synchronisation de son téléphone.</p>}
    </Modal>
  );
}

// ---------------- Réglages du reçu ----------------
function ReceiptSettingsForm() {
  const current = useSettings();
  const [v, setV] = useState<ReceiptSettings | null>(null);
  const val = v ?? current;
  const set = (k: keyof ReceiptSettings, x: string | number) => setV({ ...val, [k]: x });
  return (
    <div>
      <Field label="Nom de l'établissement"><input value={val.name} onChange={(e) => set('name', e.target.value)} className={inputCls} /></Field>
      <Field label="Sous-titre / adresse"><input value={val.tagline} onChange={(e) => set('tagline', e.target.value)} className={inputCls} /></Field>
      <Field label="Téléphone"><input value={val.phone} onChange={(e) => set('phone', e.target.value)} className={inputCls} /></Field>
      <Field label="Message de remerciement"><input value={val.thanks} onChange={(e) => set('thanks', e.target.value)} className={inputCls} /></Field>
      <Field label="Imprimante">
        <div className="grid grid-cols-2 gap-2">
          {[[32, '58 mm'], [48, '80 mm']].map(([w, l]) => (
            <button key={w} onClick={() => set('width', Number(w))} className={`h-12 rounded-xl font-semibold ${val.width === w ? 'bg-brand text-black' : 'bg-ink-700'}`}>{l}</button>
          ))}
        </div>
      </Field>
      <Btn big className="mt-2 w-full" disabled={!v} onClick={async () => {
        try { await saveSettings({ ...val }); setV(null); toast('Réglages enregistrés'); } catch (e) { toast((e as Error).message, 'err'); }
      }}>Enregistrer</Btn>
    </div>
  );
}

// ---------------- État du téléphone et de la synchronisation ----------------
function PhoneStatus() {
  const device = useDevice();
  const [, force] = useState(0);
  useEffect(() => { const off = subscribeSync(() => force((n) => n + 1)); return () => { off(); }; }, []);
  const pending = useLiveQuery(() => db.outbox.count(), [], 0);
  const rejected = useLiveQuery(() => db.rejected.toArray(), [], []);
  const [busy, setBusy] = useState(false);
  const Row = ({ k, v }: { k: string; v: string }) => (
    <div className="flex justify-between border-b border-ink-600 py-2 text-sm last:border-0"><span className="text-gray-400">{k}</span><span className="text-right">{v}</span></div>
  );
  return (
    <div>
      <section className="mb-4 rounded-2xl bg-ink-800 p-4">
        <Row k="Type" v={device?.mode === 'gerant' ? 'Téléphone du gérant' : 'Téléphone de caisse'} />
        <Row k="Compte d'activation" v={device?.email ?? '—'} />
        <Row k="Réseau" v={IS_DEMO ? 'Mode démo (local)' : navigator.onLine ? 'Connecté' : 'Hors ligne'} />
        <Row k="Opérations en attente d'envoi" v={String(pending)} />
        <Row k="Dernière synchronisation" v={syncState.lastSync ? dateTime(syncState.lastSync) : '—'} />
        {syncState.lastError && <Row k="Dernier problème" v={syncState.lastError} />}
        {deviceNeedsReactivation() && <p className="mt-2 rounded-xl bg-wait p-2 text-sm font-semibold text-black">Synchronisation suspendue : réactivez ce téléphone (bouton ci-dessous, avec Internet).</p>}
      </section>
      {!IS_DEMO && <Btn big className="mb-3 w-full" disabled={busy} onClick={async () => { setBusy(true); await syncNow(); setBusy(false); toast(syncState.lastError ? syncState.lastError : 'Synchronisé', syncState.lastError ? 'err' : 'ok'); }}>Synchroniser maintenant</Btn>}
      {rejected.length > 0 && (
        <section className="mb-4 rounded-2xl bg-alert/15 p-4 text-sm">
          <h3 className="mb-2 font-bold">{rejected.length} opération(s) refusée(s) par le serveur</h3>
          {rejected.slice(-5).map((r) => <p key={r.seq} className="text-red-200">{r.table} : {r.error}</p>)}
        </section>
      )}
      {!IS_DEMO && (
        <>
          <Btn variant="dark" className="mb-2 w-full" onClick={() => void reactivateDevice()}>Réactiver ce téléphone (garde les données)</Btn>
          <p className="mb-4 text-center text-xs text-gray-500">À utiliser si la synchronisation est suspendue ou si le mot de passe du compte a changé.</p>
        </>
      )}
      <Btn variant="ghost" className="w-full" onClick={async () => {
        try { await deactivateDevice(); } catch (e) { toast((e as Error).message, 'err'); }
      }}>{IS_DEMO ? 'Réinitialiser la démo' : 'Retirer l\'activation et effacer ce téléphone'}</Btn>
      {!IS_DEMO && <p className="mt-2 text-center text-xs text-gray-500">Refusé tant que des opérations n'ont pas été envoyées : aucune vente ne peut être perdue.</p>}
    </div>
  );
}
