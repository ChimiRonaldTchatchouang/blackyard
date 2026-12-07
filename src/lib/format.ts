export const fcfa = (n: number) =>
  `${Math.round(n || 0).toLocaleString('fr-FR').replace(/ | /g, ' ')} FCFA`;

export const num = (n: number) => Math.round(n || 0).toLocaleString('fr-FR').replace(/ | /g, ' ');

/** Recherche sans majuscules ni accents (S4) */
export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export const uuid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

export const nowIso = () => new Date().toISOString();

/** Numéro camerounais → format international pour wa.me */
export const waPhone = (raw: string) => {
  const d = raw.replace(/\D/g, '');
  if (d.startsWith('237')) return d;
  if (d.startsWith('00237')) return d.slice(2);
  if (d.length === 9) return '237' + d;
  return d;
};
