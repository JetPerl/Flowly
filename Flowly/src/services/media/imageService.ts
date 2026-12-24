import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { getIsOnline, isOfflineOrNetworkError, savePendingReceiptPhoto } from '@/core/offline';
import { uploadImageFile } from '@/services/http';

export type ImagePickSource = 'library' | 'camera';

export type PickAndUploadImageResult =
  | { status: 'denied' }
  | { status: 'canceled' }
  | { status: 'uploaded'; localUri: string; remoteUrl: string | null }
  | { status: 'local'; localUri: string };

async function pickAndCompressAsset(
  source: ImagePickSource = 'library',
): Promise<{ status: 'denied' } | { status: 'canceled' } | { status: 'ready'; uri: string }> {
  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!permission.granted) {
    return { status: 'denied' };
  }

  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.8,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: false,
          quality: 0.8,
        });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { status: 'canceled' };
  }

  const manipulated = await ImageManipulator.manipulateAsync(
    result.assets[0].uri,
    [{ resize: { width: 1200 } }],
    { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG },
  );
  return { status: 'ready', uri: manipulated.uri };
}

export async function pickAndCompressAvatar(
  source: ImagePickSource = 'library',
): Promise<{ status: 'denied' } | { status: 'canceled' } | { status: 'ready'; uri: string }> {
  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!permission.granted) {
    return { status: 'denied' };
  }

  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.85,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          allowsMultipleSelection: false,
          quality: 0.85,
        });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { status: 'canceled' };
  }

  const manipulated = await ImageManipulator.manipulateAsync(
    result.assets[0].uri,
    [{ resize: { width: 512 } }],
    { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG },
  );
  return { status: 'ready', uri: manipulated.uri };
}

export async function pickCompressAndUploadImage(
  onLocalPreview?: (localUri: string) => void,
  source: ImagePickSource = 'library',
): Promise<PickAndUploadImageResult> {
  const picked = await pickAndCompressAsset(source);
  if (picked.status !== 'ready') return picked;

  onLocalPreview?.(picked.uri);
  const uploadRes = await uploadImageFile(picked.uri);
  return {
    status: 'uploaded',
    localUri: picked.uri,
    remoteUrl: uploadRes?.url ?? null,
  };
}

/**
 * Picks and compresses a receipt photo. When offline (or if upload fails due to
 * a transient network/timeout error), persists the compressed file under
 * `documentDirectory/pending-receipts/` so the SyncEngine can upload it later.
 */
export async function pickAndPrepareReceiptPhoto(
  onLocalPreview?: (localUri: string) => void,
  source: ImagePickSource = 'library',
): Promise<PickAndUploadImageResult> {
  const picked = await pickAndCompressAsset(source);
  if (picked.status !== 'ready') return picked;

  onLocalPreview?.(picked.uri);

  if (!getIsOnline()) {
    const savedLocalUri = await savePendingReceiptPhoto(picked.uri);
    return { status: 'local', localUri: savedLocalUri };
  }

  try {
    const uploadRes = await uploadImageFile(picked.uri);
    return {
      status: 'uploaded',
      localUri: picked.uri,
      remoteUrl: uploadRes?.url ?? null,
    };
  } catch (err) {
    if (isOfflineOrNetworkError(err)) {
      const savedLocalUri = await savePendingReceiptPhoto(picked.uri);
      return { status: 'local', localUri: savedLocalUri };
    }
    throw err;
  }
}
