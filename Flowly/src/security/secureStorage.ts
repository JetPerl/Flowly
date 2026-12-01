import * as SecureStore from 'expo-secure-store';

const CHUNK_SIZE = 1800;

export async function setSecureItem(key: string, value: string): Promise<void> {
  await removeSecureItem(key);
  if (value.length <= CHUNK_SIZE) {
    await SecureStore.setItemAsync(key, value);
    return;
  }

  const totalChunks = Math.ceil(value.length / CHUNK_SIZE);
  for (let i = 0; i < totalChunks; i += 1) {
    const part = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
    await SecureStore.setItemAsync(`${key}__part_${i}`, part);
  }
  await SecureStore.setItemAsync(`${key}__chunks`, String(totalChunks));
}

export async function getSecureItem(key: string): Promise<string | null> {
  const chunksRaw = await SecureStore.getItemAsync(`${key}__chunks`);
  if (!chunksRaw) {
    return SecureStore.getItemAsync(key);
  }

  const totalChunks = Number(chunksRaw);
  if (!Number.isInteger(totalChunks) || totalChunks <= 0) {
    return null;
  }

  const parts: string[] = [];
  for (let i = 0; i < totalChunks; i += 1) {
    const part = await SecureStore.getItemAsync(`${key}__part_${i}`);
    if (part === null) {
      return null;
    }
    parts.push(part);
  }
  return parts.join('');
}

export async function removeSecureItem(key: string): Promise<void> {
  const chunksRaw = await SecureStore.getItemAsync(`${key}__chunks`);
  if (chunksRaw) {
    const totalChunks = Number(chunksRaw);
    if (Number.isInteger(totalChunks) && totalChunks > 0) {
      for (let i = 0; i < totalChunks; i += 1) {
        await SecureStore.deleteItemAsync(`${key}__part_${i}`).catch(() => undefined);
      }
    }
    await SecureStore.deleteItemAsync(`${key}__chunks`).catch(() => undefined);
  }
  await SecureStore.deleteItemAsync(key).catch(() => undefined);
}
