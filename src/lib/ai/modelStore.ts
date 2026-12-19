import { del, get, set } from 'idb-keyval';

const MODEL_BYTES_KEY = 'dhunddrive:yolo-model-bytes';
const MODEL_META_KEY = 'dhunddrive:yolo-model-meta';

export interface StoredModelMeta {
  name: string;
  sizeBytes: number;
  savedAt: string;
  source: 'upload' | 'bundled' | 'download';
  url?: string;
}

export interface CatalogModel {
  id: string;
  name: string;
  filename: string;
  precision: string;
  sizeLabel: string;
  inputSize: 640;
  url: string;
  bundled?: boolean;
}

export const MODEL_CATALOG: CatalogModel[] = [
  {
    id: 'yolo26n-bundled',
    name: 'YOLO26n (Built-in FP32)',
    filename: 'yolo26n.onnx',
    precision: 'FP32',
    sizeLabel: '9.4 MB',
    inputSize: 640,
    url: '/model.onnx',
    bundled: true,
  },
  {
    id: 'yolo26n-fp16',
    name: 'YOLO26n Compact (FP16)',
    filename: 'yolo26n-fp16.onnx',
    precision: 'FP16',
    sizeLabel: '4.8 MB',
    inputSize: 640,
    url: 'https://huggingface.co/onnx-community/yolo26n-ONNX/resolve/main/onnx/model_fp16.onnx',
  },
  {
    id: 'yolo26n-int8',
    name: 'YOLO26n Lite (INT8)',
    filename: 'yolo26n-int8.onnx',
    precision: 'INT8',
    sizeLabel: '2.7 MB',
    inputSize: 640,
    url: 'https://huggingface.co/onnx-community/yolo26n-ONNX/resolve/main/onnx/model_int8.onnx',
  },
];

export interface DownloadProgress {
  loadedBytes: number;
  totalBytes: number;
  percent: number | null;
}

export async function downloadModelFromUrl(
  url: string,
  onProgress?: (p: DownloadProgress) => void,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const trimmed = url.trim();
  if (!trimmed) throw new Error('Model URL is empty.');

  const res = await fetch(trimmed, { signal });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while downloading model.`);
  }

  const contentLength = parseInt(res.headers.get('content-length') || '0', 10);
  const totalBytes = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : 0;

  if (!res.body) {
    const buf = await res.arrayBuffer();
    onProgress?.({ loadedBytes: buf.byteLength, totalBytes: buf.byteLength, percent: 100 });
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loadedBytes += value.byteLength;
      onProgress?.({
        loadedBytes,
        totalBytes,
        percent: totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : null,
      });
    }
  }

  const merged = new Uint8Array(loadedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  if (merged.byteLength < 1024) {
    throw new Error('Downloaded file is too small to be a valid ONNX model.');
  }

  onProgress?.({ loadedBytes, totalBytes: loadedBytes, percent: 100 });
  return merged.buffer;
}

export function triggerBrowserFileDownload(bytes: ArrayBuffer, filename: string): void {
  const blob = new Blob([bytes], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.onnx') ? filename : `${filename}.onnx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function saveModelToIDB(
  bytes: ArrayBuffer,
  name: string,
  source: 'upload' | 'bundled' | 'download',
  url?: string,
): Promise<StoredModelMeta> {
  const meta: StoredModelMeta = {
    name,
    sizeBytes: bytes.byteLength,
    savedAt: new Date().toISOString(),
    source,
    url,
  };
  await set(MODEL_BYTES_KEY, bytes);
  await set(MODEL_META_KEY, meta);
  return meta;
}

export async function loadModelMetaFromIDB(): Promise<StoredModelMeta | null> {
  try {
    const meta = await get<StoredModelMeta>(MODEL_META_KEY);
    return meta ?? null;
  } catch {
    return null;
  }
}

export async function loadModelBytesFromIDB(): Promise<ArrayBuffer | null> {
  try {
    const bytes = await get<ArrayBuffer>(MODEL_BYTES_KEY);
    return bytes ?? null;
  } catch {
    return null;
  }
}

export async function clearModelFromIDB(): Promise<void> {
  try {
    await del(MODEL_BYTES_KEY);
    await del(MODEL_META_KEY);
  } catch {
    // ignore
  }
}

export function formatBytesMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
