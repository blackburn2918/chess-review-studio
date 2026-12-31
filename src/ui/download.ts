import { androidApp, type AndroidApp } from '@/state/device';

/** Bytes per part. Divisible by three, so that every part is whole letters of base64. */
const PART = 3 * 100_000;

function share(app: AndroidApp, name: string, data: string | Uint8Array, type: string): void {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  app.shareStart(name, type);
  for (let at = 0; at < bytes.length; at += PART) {
    let binary = '';
    // Not all at once: a call takes only so many arguments.
    for (let from = at; from < Math.min(at + PART, bytes.length); from += 10_000) binary += String.fromCharCode(...bytes.subarray(from, Math.min(from + 10_000, at + PART)));
    app.sharePart(btoa(binary));
  }
  app.shareEnd();
}

/** What taking a file out is called here. */
export const saveWord = (): 'Share' | 'Download' => (androidApp() ? 'Share' : 'Download');

/** Saves data as a file through the browser's own download. A page in the Android app has none, and shares the file instead. */
export function downloadFile(name: string, data: string | Uint8Array, type: string): void {
  const app = androidApp();
  if (app) {
    share(app, name, data, type);
    return;
  }
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Draws text with the browser's fonts, for names that the built-in PDF fonts cannot show. */
export async function rasterizeText(text: string, size: number, bold: boolean): Promise<{ png: Uint8Array; width: number; height: number } | null> {
  const scale = 4;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return null;
  const font = `${bold ? 700 : 400} ${size * scale}px "Source Serif 4 Variable", serif`;
  context.font = font;
  const width = Math.ceil(context.measureText(text).width);
  canvas.width = width + 2 * scale;
  canvas.height = Math.ceil(size * 1.4 * scale);
  context.font = font;
  context.fillStyle = '#231f1b';
  context.textBaseline = 'alphabetic';
  context.fillText(text, 0, size * 1.08 * scale);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  return blob ? { png: new Uint8Array(await blob.arrayBuffer()), width: canvas.width / scale, height: canvas.height / scale } : null;
}
