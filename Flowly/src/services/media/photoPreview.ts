import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import {
  isIosQuickLookAvailable,
  previewImageInIosQuickLook,
} from '../../../modules/ios-quick-look';

const SUPPORTED_IMAGE_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'heic',
  'heif',
  'webp',
  'gif',
]);

function hashUri(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 33 + input.charCodeAt(i)) % 2147483647;
  }
  return hash.toString(36);
}

function resolveExtensionFromUrl(uri: string): string {
  const clean = uri.split(/[?#]/)[0] ?? '';
  const match = clean.match(/\.([a-zA-Z0-9]+)$/);
  const ext = match?.[1]?.toLowerCase();
  if (ext && SUPPORTED_IMAGE_EXTENSIONS.has(ext)) {
    return ext === 'jpeg' ? 'jpg' : ext;
  }
  return 'jpg';
}

function resolveExtensionFromMime(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'image/png':
      return 'png';
    case 'image/heic':
      return 'heic';
    case 'image/heif':
      return 'heif';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    default:
      return 'jpg';
  }
}

async function resolveLocalPreviewFile(uri: string): Promise<File | null> {
  if (uri.startsWith('/')) {
    const file = new File(`file://${uri}`);
    return file.exists ? file : null;
  }

  if (uri.startsWith('file://')) {
    const file = new File(uri);
    return file.exists ? file : null;
  }

  if (uri.startsWith('data:')) {
    const match = uri.match(/^data:([^;]+);base64,(.+)$/s);
    if (!match) return null;
    const ext = resolveExtensionFromMime(match[1]);
    const file = new File(Paths.cache, `flowly-preview-${hashUri(uri)}.${ext}`);
    file.write(match[2], { encoding: 'base64' });
    return file.exists ? file : null;
  }

  if (uri.startsWith('http://') || uri.startsWith('https://')) {
    const ext = resolveExtensionFromUrl(uri);
    const dest = new File(Paths.cache, `flowly-preview-${hashUri(uri)}.${ext}`);
    const downloaded = await File.downloadFileAsync(uri, dest, {
      idempotent: true,
    });
    return downloaded.exists ? downloaded : null;
  }

  return null;
}

async function previewViaExpoFileSystem(uri: string): Promise<boolean> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    return false;
  }

  try {
    const localFile = await resolveLocalPreviewFile(uri);
    if (!localFile || typeof localFile.preview !== 'function') {
      return false;
    }

    await localFile.preview({ title: '' });
    return true;
  } catch (err) {
    if (__DEV__) {
      console.warn('[PhotoPreview] expo-file-system preview failed:', err);
    }
    return false;
  }
}

/**
 * Opens an image in the system native viewer:
 * - iOS (including Expo Go & dev builds): Quick Look (`QLPreviewController`)
 * - Android: system preview intent
 *
 * Uses `expo-file-system` built-in `File.preview()` first so it works out of the box
 * inside Expo Go without requiring custom native binaries, and falls back to the
 * local `IosQuickLook` module if needed.
 */
export async function previewPhotoNatively(uri: string): Promise<boolean> {
  if (await previewViaExpoFileSystem(uri)) {
    return true;
  }

  if (Platform.OS === 'ios' && isIosQuickLookAvailable()) {
    return previewImageInIosQuickLook(uri, '');
  }

  return false;
}
