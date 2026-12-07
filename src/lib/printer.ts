/**
 * Impression sur imprimante thermique Bluetooth (S10)
 * 1. Web Bluetooth (Chrome Android) pour les imprimantes BLE ;
 * 2. Sinon, appli gratuite « RawBT » qui accepte les commandes ESC/POS (imprimantes Bluetooth classiques) ;
 * 3. Sinon, impression système du téléphone.
 */
const SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb'
];

type BtChar = { properties: { write: boolean; writeWithoutResponse: boolean }; writeValueWithoutResponse(v: BufferSource): Promise<void>; writeValueWithResponse(v: BufferSource): Promise<void> };
let cached: BtChar | null = null;

export const bluetoothSupported = () => typeof navigator !== 'undefined' && 'bluetooth' in navigator;

async function connect(): Promise<BtChar> {
  if (cached) return cached;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bt = (navigator as any).bluetooth;
  const device = await bt.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
  const server = await device.gatt.connect();
  device.addEventListener('gattserverdisconnected', () => (cached = null));
  for (const uuid of SERVICES) {
    try {
      const service = await server.getPrimaryService(uuid);
      for (const c of await service.getCharacteristics()) {
        if (c.properties.write || c.properties.writeWithoutResponse) {
          cached = c as BtChar;
          return cached;
        }
      }
    } catch { /* service absent sur ce modèle */ }
  }
  throw new Error("Imprimante non reconnue en Bluetooth basse énergie. Utilisez l'option RawBT.");
}

export async function printBluetooth(bytes: Uint8Array) {
  const c = await connect();
  for (let i = 0; i < bytes.length; i += 100) {
    const chunk = bytes.slice(i, i + 100);
    if (c.properties.writeWithoutResponse) await c.writeValueWithoutResponse(chunk);
    else await c.writeValueWithResponse(chunk);
  }
}

export function printRawBT(bytes: Uint8Array) {
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  window.location.href = `intent:base64,${btoa(bin)}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
}
