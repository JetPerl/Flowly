export function resolveAvatarUrl(
  avatarUrl: string | null | undefined,
  apiBaseUrl: string,
): string | null {
  if (!avatarUrl || typeof avatarUrl !== 'string') return null;
  const trimmed = avatarUrl.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || /^file:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const normalizedBase = apiBaseUrl.replace(/\/+$/, '');
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${normalizedBase}${normalizedPath}`;
}

export interface PickImmediateAvatarUriParams {
  serverAvatarUrl: string | null;
  cachedLocalUri: string | null;
  storedUri: string | null;
  isLocalUri: (uri: string) => boolean;
  fileExists: (uri: string) => boolean;
}

export interface PickImmediateAvatarUriResult {
  immediateUri: string | null;
  shouldPruneStored: boolean;
  needsRemoteDownload: boolean;
}

export function pickImmediateAvatarUri(
  params: PickImmediateAvatarUriParams,
): PickImmediateAvatarUriResult {
  const { serverAvatarUrl, cachedLocalUri, storedUri, isLocalUri, fileExists } = params;

  const isUsableLocal = (uri: string | null | undefined): uri is string => {
    if (!uri) return false;
    if (uri.startsWith('file://')) return fileExists(uri);
    return isLocalUri(uri);
  };

  const shouldPruneStored = Boolean(
    storedUri && storedUri.startsWith('file://') && !fileExists(storedUri),
  );
  const validStoredUri = shouldPruneStored ? null : storedUri;

  if (serverAvatarUrl) {
    if (isLocalUri(serverAvatarUrl)) {
      return {
        immediateUri: isUsableLocal(serverAvatarUrl) ? serverAvatarUrl : null,
        shouldPruneStored,
        needsRemoteDownload: false,
      };
    }

    if (cachedLocalUri && isUsableLocal(cachedLocalUri)) {
      return {
        immediateUri: cachedLocalUri,
        shouldPruneStored,
        needsRemoteDownload: false,
      };
    }

    if (validStoredUri && isLocalUri(validStoredUri) && isUsableLocal(validStoredUri)) {
      return {
        immediateUri: validStoredUri,
        shouldPruneStored,
        needsRemoteDownload: true,
      };
    }

    return {
      immediateUri: serverAvatarUrl,
      shouldPruneStored,
      needsRemoteDownload: true,
    };
  }

  return {
    immediateUri: validStoredUri,
    shouldPruneStored,
    needsRemoteDownload: false,
  };
}

