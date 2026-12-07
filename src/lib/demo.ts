import { db, getMeta, setMeta } from './db';
import { nowIso, uuid } from './format';
import type { Product, Profile } from './types';

/** Données de démonstration : permettent de présenter l'application au Black Yard sans serveur */
const DRINKS: [string, string, number, number, string][] = [
  ['33 Export', 'Bières', 650, 550, '#c8102e'],
  ['Castel Beer', 'Bières', 650, 540, '#1f4e9a'],
  ['Mützig', 'Bières', 700, 580, '#b8860b'],
  ['Guinness', 'Bières', 900, 760, '#111111'],
  ['Booster', 'Bières', 600, 500, '#6b21a8'],
  ['Beaufort Lager', 'Bières', 650, 545, '#047857'],
  ['Top Pamplemousse', 'Sucreries', 500, 380, '#ea580c'],
  ['Coca-Cola', 'Sucreries', 600, 450, '#b91c1c'],
  ['Djino Cocktail', 'Sucreries', 500, 375, '#db2777'],
  ['Malta Guinness', 'Sucreries', 600, 470, '#7c2d12'],
  ['Supermont 1,5 L', 'Eaux', 500, 350, '#0284c7'],
  ['Tangui 0,5 L', 'Eaux', 300, 200, '#0ea5e9'],
  ['Whisky JB (verre)', 'Alcools', 1500, 900, '#a16207'],
  ['Vin rouge (verre)', 'Alcools', 1000, 600, '#7f1d1d']
];

const bottleSvg = (name: string, color: string) => {
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
  <rect width="200" height="200" fill="#1e1e21"/>
  <circle cx="100" cy="100" r="78" fill="${color}"/>
  <rect x="86" y="34" width="28" height="30" rx="6" fill="#fff" opacity=".9"/>
  <rect x="70" y="60" width="60" height="100" rx="18" fill="#fff" opacity=".92"/>
  <text x="100" y="122" font-family="Arial" font-weight="700" font-size="30" text-anchor="middle" fill="${color}">${initials}</text>
</svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
};

export const DEMO_ACCOUNTS = [
  { email: 'gerant@blackyard.cm', password: '123456', name: 'Le Boss', role: 'gerant' as const },
  { email: 'serveur@blackyard.cm', password: '123456', name: 'Aïcha', role: 'serveur' as const },
  { email: 'serveur2@blackyard.cm', password: '123456', name: 'Junior', role: 'serveur' as const }
];

export async function seedDemo() {
  if (await getMeta('demoSeeded', false)) return;
  const t = nowIso();
  const passwords: Record<string, string> = {};
  const profiles: Profile[] = DEMO_ACCOUNTS.map((a) => {
    const id = uuid();
    passwords[a.email] = a.password;
    return { id, name: a.name, email: a.email, role: a.role, active: true, created_at: t };
  });
  const boss = profiles[0];
  const products: Product[] = DRINKS.map(([name, category, price, , color]) => ({
    id: uuid(), name, category, image: bottleSvg(name, color), sale_price: price,
    threshold: category === 'Bières' ? 12 : 6, active: true, updated_at: t
  }));
  await db.transaction('rw', [db.profiles, db.products, db.product_costs, db.stock_movements, db.meta], async () => {
    await db.profiles.bulkPut(profiles);
    await db.products.bulkPut(products);
    await db.product_costs.bulkPut(products.map((p, i) => ({ product_id: p.id, purchase_price: DRINKS[i][3], updated_at: t })));
    await db.stock_movements.bulkPut(products.map((p) => ({
      id: uuid(), product_id: p.id, qty: p.category === 'Bières' ? 48 : 24, kind: 'entree' as const,
      order_id: null, user_id: boss.id, created_at: t
    })));
    await db.meta.put({ key: 'demoPasswords', value: passwords });
  });
  await setMeta('demoSeeded', true);
}
