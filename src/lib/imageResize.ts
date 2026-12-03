/**
 * Reduz a foto no navegador antes do envio (padrão: até 1600 px, JPEG 85%).
 * Fotos de celular costumam ter 3–8 MB; assim o cardápio carrega rápido e
 * cabe no limite de 5 MB do Storage.
 */
export async function resizeImage(file: File, maxSide = 1600, quality = 0.85): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('NOT_IMAGE');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= 1_000_000 && (file.type === 'image/jpeg' || file.type === 'image/webp')) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('RESIZE_FAILED'))), 'image/jpeg', quality),
  );
}
