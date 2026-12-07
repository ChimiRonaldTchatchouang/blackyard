/** Miniature compressée (~50 Ko max) pour que la grille reste rapide et hors ligne */
export async function compressImage(file: File, maxSide = 320, maxBytes = 50_000): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    let side = maxSide;
    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = Math.min(1, side / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.8, 0.65, 0.5]) {
        let data = c.toDataURL('image/webp', q);
        if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', q);
        if (data.length * 0.75 <= maxBytes) return data;
      }
      side = Math.round(side * 0.75);
    }
    throw new Error('Image trop lourde');
  } finally {
    URL.revokeObjectURL(url);
  }
}
