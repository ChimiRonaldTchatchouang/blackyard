import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { saveProduct, stockEntry, stockMap } from '../lib/actions';
import { createServer, resetServerPassword, setServerActive } from '../lib/admin';
import { compressImage } from '../lib/image';
import { fcfa, normalize, nowIso, uuid } from '../lib/format';
import { CATEGORIES } from '../lib/types';
import type { Product, Profile } from '../lib/types';
import { IS_DEMO } from '../lib/config';
import { Btn, Field, inputCls, Modal, NumInput, ProductImage, Tabs, toast } from '../components/ui';

/** E8 — gestion : produits (G2, G4), stock (G3), serveurs (G5) */
export default function Manage() {
  const [tab, setTab] = useState<'produits' | 'stock' | 'serveurs'>('produits');
  return (
    <div className="fade-in pt-2">
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'produits', label: 'Produits' }, { id: 'stock', label: 'Stock' }, { id: 'serveurs', label: 'Serveurs' }]} />
      <div className="mt-4">
        {tab === 'produits' && <Products />}
        {tab === 'stock' && <Stock />}
        {tab === 'serveurs' && <Servers />}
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
      <Btn big className="mb-4 w-full" onClick={() => setEntry(true)}>+ Entrée en stock</Btn>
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
            <span className="flex-1 truncate">{p.name}</span>
            <NumInput value={qty[p.id] ?? ''} onChange={(v) => setQty({ ...qty, [p.id]: v })} placeholder="0" className="w-24 text-center" />
          </div>
        ))}
      </div>
      <Btn big className="w-full" onClick={save}>Valider l'entrée</Btn>
    </Modal>
  );
}

// ---------------- Serveurs ----------------
function Servers() {
  const [creating, setCreating] = useState(false);
  const [resetting, setResetting] = useState<Profile | null>(null);
  const servers = useLiveQuery(() => db.profiles.where('role').equals('serveur').sortBy('name'), [], []);
  const run = async (fn: () => Promise<void>, ok: string) => {
    try { await fn(); toast(ok); } catch (e) { toast((e as Error).message, 'err'); }
  };
  return (
    <div>
      {!IS_DEMO && <p className="mb-3 text-xs text-gray-400">La création et la modification des comptes nécessitent Internet.</p>}
      <Btn big className="mb-4 w-full" onClick={() => setCreating(true)}>+ Nouveau serveur</Btn>
      <ul className="space-y-2">
        {servers.map((s) => (
          <li key={s.id} className="rounded-2xl bg-ink-800 p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-semibold">{s.name}</div>
                <div className="text-xs text-gray-400">{s.email}</div>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${s.active ? 'bg-paid/20 text-green-300' : 'bg-alert/20 text-red-300'}`}>{s.active ? 'Actif' : 'Désactivé'}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Btn variant={s.active ? 'danger' : 'success'} onClick={() => run(() => setServerActive(s.id, s.name, !s.active), s.active ? 'Compte désactivé' : 'Compte réactivé')}>
                {s.active ? 'Désactiver' : 'Réactiver'}
              </Btn>
              <Btn variant="dark" onClick={() => setResetting(s)}>Nouveau mot de passe</Btn>
            </div>
          </li>
        ))}
      </ul>
      {creating && <CreateServer onClose={() => setCreating(false)} />}
      {resetting && <ResetPassword server={resetting} onClose={() => setResetting(null)} />}
    </div>
  );
}

function CreateServer({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title="Nouveau serveur">
      <Field label="Nom"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
      <Field label="E-mail"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} /></Field>
      <Field label="Mot de passe provisoire" hint="6 caractères minimum. À communiquer au serveur.">
        <input value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls} />
      </Field>
      <Btn big className="w-full" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await createServer(name, email, pw); toast('Compte créé'); onClose(); }
        catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(false); }
      }}>Créer le compte</Btn>
    </Modal>
  );
}

function ResetPassword({ server, onClose }: { server: Profile; onClose: () => void }) {
  const [pw, setPw] = useState('');
  return (
    <Modal open onClose={onClose} title={`Mot de passe de ${server.name}`}>
      <Field label="Nouveau mot de passe provisoire"><input value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls} /></Field>
      <Btn big className="w-full" onClick={async () => {
        try { await resetServerPassword(server.id, server.name, server.email, pw); toast('Mot de passe changé'); onClose(); }
        catch (e) { toast((e as Error).message, 'err'); }
      }}>Enregistrer</Btn>
    </Modal>
  );
}
