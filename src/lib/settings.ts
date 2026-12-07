import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { BUSINESS } from './config';

/** Réglages modifiables par le gérant dans l'application (synchronisés vers tous les téléphones) */
export interface ReceiptSettings { name: string; tagline: string; phone: string; thanks: string; width: number }

export const DEFAULT_SETTINGS: ReceiptSettings = { ...BUSINESS, width: 32 };

export async function getSettings(): Promise<ReceiptSettings> {
  const rows = await db.settings.toArray();
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  rows.forEach((r) => (out[r.key] = r.value));
  return out as unknown as ReceiptSettings;
}

export const useSettings = () => useLiveQuery(getSettings, [], DEFAULT_SETTINGS);
