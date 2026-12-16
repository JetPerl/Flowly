import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { uploadImageFile } from '@/services/http';

export type ImagePickSource = 'library' | 'camera';

export type PickAndUploadImageResult =
  | { status: 'denied' }
  | { status: 'canceled' }
  | { status: 'uploaded'; localUri: string; remoteUrl: string | null };

async function compressAndUploadAsset(
  uri: string,
  onLocalPreview?: (localUri: string) => void,
): Promise<PickAndUploadImageResult> {
  const manipulated = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: 1200 } }],
    { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG },
  );

  onLocalPreview?.(manipulated.uri);

  const uploadRes = await uploadImageFile(manipulated.uri);
  return {
    status: 'uploaded',
    localUri: manipulated.uri,
    remoteUrl: uploadRes?.url ?? null,
  };
}

export async function pickCompressAndUploadImage(
  onLocalPreview?: (localUri: string) => void,
  source: ImagePickSource = 'library',
): Promise<PickAndUploadImageResult> {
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

  return compressAndUploadAsset(result.assets[0].uri, onLocalPreview);
}
