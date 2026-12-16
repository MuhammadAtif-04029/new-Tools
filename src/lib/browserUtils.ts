import { ApiHtmlFallbackError, safeFetchJson } from './safeFetch';

export type SampleKind = 'pdf' | 'pdf-b' | 'image' | 'jpg' | 'svg' | 'csv' | 'txt';

export interface SamplePayload {
  filename?: string;
  mimeType?: string;
  base64?: string;
  text?: string;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  const chunks: string[] = [];
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(''));
}

export function base64ToUint8(base64: string): Uint8Array {
  const clean = base64.replace(/^data:[^;]+;base64,/, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const bytes = base64ToUint8(base64);
  return new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
}

export function base64ToFile(base64: string, filename: string, mimeType: string): File {
  const blob = base64ToBlob(base64, mimeType);
  return new File([blob], filename, { type: mimeType });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function detectClientImageFormat(file: File): Promise<string> {
  try {
    const buf = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    if (buf.length >= 4) {
      if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'PNG';
      if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'JPEG';
      if (buf.length >= 6 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'GIF';
      if (buf[0] === 0x42 && buf[1] === 0x4d) return 'BMP';
      if (
        (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
        (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
      ) {
        return 'TIFF';
      }
      if (buf.length >= 12) {
        const tag4 = String.fromCharCode(buf[0], buf[1], buf[2], buf[3]);
        const webp4 = String.fromCharCode(buf[8], buf[9], buf[10], buf[11]);
        if (tag4 === 'RIFF' && webp4 === 'WEBP') return 'WEBP';
      }
    }
    if (/\.svg$/i.test(file.name) || file.type === 'image/svg+xml') return 'SVG';
    if (/\.avif$/i.test(file.name) || file.type === 'image/avif') return 'AVIF';
  } catch {
    // ignore slice errors
  }
  return 'RASTER';
}

const clientSampleCache = new Map<SampleKind, Promise<SamplePayload>>();

export function fetchSampleCached(
  kind: SampleKind,
  fallbackGen: (k: SampleKind) => Promise<SamplePayload>
): Promise<SamplePayload> {
  const existing = clientSampleCache.get(kind);
  if (existing) return existing;

  const pending = (async () => {
    try {
      return await fallbackGen(kind);
    } catch {
      try {
        return await safeFetchJson<SamplePayload>(`/api/samples/${kind}`);
      } catch (err) {
        if (err instanceof ApiHtmlFallbackError) {
          throw new Error('Could not generate sample payload.');
        }
        clientSampleCache.delete(kind);
        throw err;
      }
    }
  })();

  clientSampleCache.set(kind, pending);
  return pending;
}
