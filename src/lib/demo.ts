import { db, getMeta, setMeta } from './db';
import { nowIso, uuid } from './format';
import type { Product, Staff } from './types';
import { hashPassword, newSalt } from './crypto';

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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180">
  <rect width="240" height="180" fill="${color}" fill-opacity=".10"/>
  <circle cx="120" cy="96" r="62" fill="${color}" fill-opacity=".12"/>
  <rect x="110" y="22" width="20" height="26" rx="5" fill="${color}"/>
  <path d="M104 48h32c0 14 14 18 14 34v62a12 12 0 0 1-12 12h-36a12 12 0 0 1-12-12V82c0-16 14-20 14-34z" fill="${color}"/>
  <rect x="92" y="92" width="56" height="34" rx="6" fill="#fff" fill-opacity=".92"/>
  <text x="120" y="115" font-family="Arial" font-weight="700" font-size="12" text-anchor="middle" fill="${color}">${name.split(/\s+/)[0].slice(0, 6).toUpperCase()}</text>
</svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
};

export const DEMO_ACCOUNTS = [
  { login: 'gerant@blackyard.cm', password: '123456', name: 'Le Boss', role: 'gerant' as const },
  { login: 'aicha', password: '1234', name: 'Aïcha', role: 'serveur' as const },
  { login: 'junior', password: '1234', name: 'Junior', role: 'serveur' as const }
];

export async function seedDemo() {
  if (await getMeta('demoSeeded', false)) return;
  const t = nowIso();
  const bossId = 'demo';
  const staff: Staff[] = [];
  for (const a of DEMO_ACCOUNTS.filter((x) => x.role === 'serveur')) {
    const salt = newSalt();
    staff.push({ id: uuid(), name: a.name, login: a.login, role: 'serveur', pass_salt: salt, pass_hash: await hashPassword(a.password, salt), active: true, created_at: t, updated_at: t });
  }
  const bossSalt = newSalt();
  const cred = { id: bossId, name: 'Le Boss', login: DEMO_ACCOUNTS[0].login, salt: bossSalt, hash: await hashPassword(DEMO_ACCOUNTS[0].password, bossSalt) };
  const products: Product[] = DRINKS.map(([name, category, price, , color]) => ({
    id: uuid(), name, category, image: bottleSvg(name, color), sale_price: price,
    threshold: category === 'Bières' ? 12 : 6, active: true, updated_at: t
  }));
  await db.transaction('rw', [db.staff, db.products, db.product_costs, db.stock_movements, db.meta], async () => {
    await db.staff.bulkPut(staff);
    await db.products.bulkPut(products);
    await db.product_costs.bulkPut(products.map((p, i) => ({ product_id: p.id, purchase_price: DRINKS[i][3], updated_at: t })));
    await db.stock_movements.bulkPut(products.map((p) => ({
      id: uuid(), product_id: p.id, qty: p.category === 'Bières' ? 48 : 24, kind: 'entree' as const,
      order_id: null, user_id: bossId, created_at: t
    })));
    await db.meta.put({ key: 'managerCred', value: cred });
  });
  await setMeta('demoSeeded', true);
}
