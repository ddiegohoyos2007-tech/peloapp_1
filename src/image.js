// Carga una foto de la galería, corrige su orientación (EXIF) y la reduce.
// Todo ocurre en memoria: la foto nunca se sube ni se guarda.

const MAX_SIDE = 1280;

export class ImageReadError extends Error {}

// Lee la orientación EXIF (1-8) de un JPEG. Devuelve 1 si no hay o no es JPEG.
export function readExifOrientation(buffer) {
  const view = new DataView(buffer);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return 1;
  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset);
    if ((marker & 0xff00) !== 0xff00) return 1;
    const size = view.getUint16(offset + 2);
    if (marker === 0xffe1 && offset + 10 <= view.byteLength &&
        view.getUint32(offset + 4) === 0x45786966) { // "Exif"
      const tiff = offset + 10;
      if (tiff + 8 > view.byteLength) return 1;
      const little = view.getUint16(tiff) === 0x4949;
      const ifd = tiff + view.getUint32(tiff + 4, little);
      if (ifd + 2 > view.byteLength) return 1;
      const entries = view.getUint16(ifd, little);
      for (let i = 0; i < entries; i++) {
        const entry = ifd + 2 + i * 12;
        if (entry + 12 > view.byteLength) return 1;
        if (view.getUint16(entry, little) === 0x0112) {
          const value = view.getUint16(entry + 8, little);
          return value >= 1 && value <= 8 ? value : 1;
        }
      }
      return 1;
    }
    if (marker === 0xffda) return 1; // empieza la imagen, ya no hay EXIF
    offset += 2 + size;
  }
  return 1;
}

// Los navegadores modernos ya giran la foto solos al dibujarla.
// Lo comprobamos una vez con un JPEG diminuto de 2x1 marcado como "girado 90°".
let autoRotatePromise = null;
function browserAutoRotates() {
  if (!autoRotatePromise) {
    autoRotatePromise = (async () => {
      try {
        const c = document.createElement('canvas');
        c.width = 2; c.height = 1;
        c.getContext('2d').fillRect(0, 0, 2, 1);
        const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg'));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        // Segmento APP1 Exif mínimo con Orientation = 6
        const exif = new Uint8Array([
          0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
          0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
          0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01,
          0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        ]);
        const out = new Uint8Array(bytes.length + exif.length);
        out.set(bytes.subarray(0, 2), 0);
        out.set(exif, 2);
        out.set(bytes.subarray(2), 2 + exif.length);
        const img = await decode(new Blob([out], { type: 'image/jpeg' }));
        return img.naturalWidth === 1 && img.naturalHeight === 2;
      } catch {
        return true;
      }
    })();
  }
  return autoRotatePromise;
}

function decode(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new ImageReadError('decode')); };
    img.src = url;
  });
}

/**
 * Devuelve un <canvas> con la foto derecha y como máximo MAX_SIDE px de lado.
 * Lanza ImageReadError si el archivo no se puede leer como imagen.
 */
export async function loadPhoto(file, maxSide = MAX_SIDE) {
  if (!file) throw new ImageReadError('empty');
  let buffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new ImageReadError('read');
  }
  const img = await decode(new Blob([buffer], { type: file.type || 'image/jpeg' }));
  if (!img.naturalWidth || !img.naturalHeight) throw new ImageReadError('size');
  const orientation = (await browserAutoRotates()) ? 1 : readExifOrientation(buffer);
  return drawOriented(img, img.naturalWidth, img.naturalHeight, orientation, maxSide);
}

/** Dibuja la imagen aplicando la orientación EXIF (1-8) y reduciéndola. */
export function drawOriented(img, srcW, srcH, orientation = 1, maxSide = MAX_SIDE) {
  const swap = orientation >= 5;
  const outW0 = swap ? srcH : srcW;
  const outH0 = swap ? srcW : srcH;
  const scale = Math.min(1, maxSide / Math.max(outW0, outH0));
  const outW = Math.max(1, Math.round(outW0 * scale));
  const outH = Math.max(1, Math.round(outH0 * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageReadError('canvas');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Tamaño de la imagen dibujada antes de girar
  const w = swap ? outH : outW;
  const h = swap ? outW : outH;
  switch (orientation) {
    case 2: ctx.transform(-1, 0, 0, 1, w, 0); break;
    case 3: ctx.transform(-1, 0, 0, -1, w, h); break;
    case 4: ctx.transform(1, 0, 0, -1, 0, h); break;
    case 5: ctx.transform(0, 1, 1, 0, 0, 0); break;
    case 6: ctx.transform(0, 1, -1, 0, h, 0); break;
    case 7: ctx.transform(0, -1, -1, 0, h, w); break;
    case 8: ctx.transform(0, -1, 1, 0, 0, w); break;
    default: break;
  }
  ctx.drawImage(img, 0, 0, w, h);
  return canvas;
}

export function canvasToUrl(canvas) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/jpeg', 0.85)),
      'image/jpeg', 0.85);
  });
}
