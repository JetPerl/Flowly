import * as FileSystem from 'expo-file-system';

const PENDING_RECEIPTS_SUBDIR = 'pending-receipts/';

function getPendingReceiptsDir(): string | null {
  const docDir = (FileSystem as { documentDirectory?: string | null }).documentDirectory;
  if (!docDir) return null;
  const normalized = docDir.endsWith('/') ? docDir : `${docDir}/`;
  return `${normalized}${PENDING_RECEIPTS_SUBDIR}`;
}

export function isLocalFileUri(uri: string | null | undefined): boolean {
  if (!uri || typeof uri !== 'string') return false;
  return (
    uri.startsWith('file://') ||
    uri.startsWith('content://') ||
    uri.startsWith('ph://')
  );
}

export function isPendingReceiptUri(uri: string | null | undefined): boolean {
  if (!uri) return false;
  const dir = getPendingReceiptsDir();
  return Boolean(dir && uri.startsWith(dir));
}

export async function savePendingReceiptPhoto(sourceUri: string): Promise<string> {
  const dir = getPendingReceiptsDir();
  if (!dir) {
    return sourceUri;
  }
  try {
    const dirInfo = await FileSystem.getInfoAsync(dir);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
    const extMatch = sourceUri.match(/\.([a-zA-Z0-9]+)(?:\?.*)?$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    const dest = `${dir}receipt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    await FileSystem.copyAsync({ from: sourceUri, to: dest });
    return dest;
  } catch {
    return sourceUri;
  }
}

export async function deletePendingReceiptPhoto(
  uri: string | null | undefined,
): Promise<void> {
  if (!isPendingReceiptUri(uri) || !uri) return;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists) {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    }
  } catch {
    // Non-fatal
  }
}

export async function clearAllPendingReceiptPhotos(): Promise<void> {
  const dir = getPendingReceiptsDir();
  if (!dir) return;
  try {
    const info = await FileSystem.getInfoAsync(dir);
    if (info.exists) {
      await FileSystem.deleteAsync(dir, { idempotent: true });
    }
  } catch {
    // Non-fatal
  }
}

