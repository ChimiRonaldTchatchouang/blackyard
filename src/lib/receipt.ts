import type { ReceiptSettings } from './settings';
import { dateTime, num } from './format';
import { PAYMENTS } from './types';
import type { Order, OrderItem } from './types';

const WIDTH = 32; // caractères par ligne sur imprimante 58 mm (48 pour une 80 mm)

const pad = (l: string, r: string, w = WIDTH) => {
  const space = Math.max(1, w - l.length - r.length);
  return l + ' '.repeat(space) + r;
};
const center = (s: string, w = WIDTH) => ' '.repeat(Math.max(0, Math.floor((w - s.length) / 2))) + s;
/** Coupe un texte en lignes de w caractères sans couper les mots, puis centre chaque ligne */
const wrapCenter = (s: string, w = WIDTH) => {
  const out: string[] = [];
  let line = '';
  for (const word of s.split(/\s+/)) {
    if ((line + ' ' + word).trim().length > w) { out.push(line.trim()); line = word; } else line += ' ' + word;
  }
  if (line.trim()) out.push(line.trim());
  return out.map((l) => center(l, w));
};

export function receiptLines(order: Order, items: OrderItem[], b: ReceiptSettings): string[] {
  const w = b.width || WIDTH;
  const pay = PAYMENTS.find((p) => p.id === order.payment)?.label ?? '-';
  const lines = [
    ...wrapCenter(b.name, w), ...wrapCenter(b.tagline, w), ...wrapCenter(b.phone, w), '-'.repeat(w),
    `Reçu n° ${order.number}`, dateTime(order.paid_at ?? order.created_at), `Client : ${order.customer_name}`, '-'.repeat(w)
  ];
  for (const i of items) {
    lines.push(i.product_name.slice(0, w));
    lines.push(pad(`  ${i.qty} x ${num(i.unit_price)}`, num(i.qty * i.unit_price), w));
  }
  lines.push('-'.repeat(w), pad('TOTAL', `${num(order.total)} FCFA`, w), pad('Paiement', pay, w), pad('Serveur', order.user_name, w), '', ...wrapCenter(b.thanks, w));
  return lines;
}

/** Texte pour WhatsApp (S10) — lien wa.me, sans pièce jointe */
export function receiptWhatsApp(order: Order, items: OrderItem[], b: ReceiptSettings): string {
  const pay = PAYMENTS.find((p) => p.id === order.payment)?.label ?? '-';
  return [
    `*${b.name}*`, b.tagline, b.phone, '',
    `Reçu n° ${order.number}`, dateTime(order.paid_at ?? order.created_at), `Client : ${order.customer_name}`, '',
    ...items.map((i) => `${i.qty} × ${i.product_name} (${num(i.unit_price)}) = ${num(i.qty * i.unit_price)} FCFA`), '',
    `*TOTAL : ${num(order.total)} FCFA*`, `Paiement : ${pay}`, `Serveur : ${order.user_name}`, '', b.thanks
  ].join('\n');
}

/** Commandes ESC/POS ; les accents sont retirés car beaucoup d'imprimantes bon marché ne les gèrent pas */
export function escposBytes(lines: string[]): Uint8Array {
  const ascii = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '');
  const out: number[] = [0x1b, 0x40]; // initialiser
  lines.forEach((l, idx) => {
    if (idx === 0) out.push(0x1b, 0x45, 0x01, 0x1d, 0x21, 0x01); // gras + double hauteur pour le nom
    for (const ch of ascii(idx === 0 ? l.trim() : l)) out.push(ch.charCodeAt(0));
    out.push(0x0a);
    if (idx === 0) out.push(0x1b, 0x45, 0x00, 0x1d, 0x21, 0x00);
  });
  out.push(0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x00); // avance + coupe
  return new Uint8Array(out);
}
