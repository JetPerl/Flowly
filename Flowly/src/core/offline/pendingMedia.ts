import { Directory, File, Paths } from 'expo-file-system';

const PENDING_RECEIPTS_SUBDIR = 'pending-receipts';

function getPendingReceiptsDirectory(): Directory | null {
  try {
    if (!Paths?.document) return null;
    return new Directory(Paths.document, PENDING_RECEIPTS_SUBDIR);
  } catch {
    return null;
  }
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
  const dir = getPendingReceiptsDirectory();
  if (!dir?.uri) return false;
  const normalizedDir = dir.uri.endsWith('/') ? dir.uri : `${dir.uri}/`;
  return uri.startsWith(normalizedDir);
}

export async function savePendingReceiptPhoto(sourceUri: string): Promise<string> {
  if (isPendingReceiptUri(sourceUri)) {
    return sourceUri;
  }
  const dir = getPendingReceiptsDirectory();
  if (!dir) {
    return sourceUri;
  }
  try {
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    const extMatch = sourceUri.match(/\.([a-zA-Z0-9]+)(?:\?.*)?$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    const filename = `receipt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const destFile = new File(dir, filename);
    const srcFile = new File(sourceUri);
    srcFile.copy(destFile);
    return destFile.uri;
  } catch {
    return sourceUri;
  }
}

export async function deletePendingReceiptPhoto(
  uri: string | null | undefined,
): Promise<void> {
  if (!isPendingReceiptUri(uri) || !uri) return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Non-fatal
  }
}

export async function clearAllPendingReceiptPhotos(): Promise<void> {
  const dir = getPendingReceiptsDirectory();
  if (!dir) return;
  try {
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Non-fatal
  }
}
