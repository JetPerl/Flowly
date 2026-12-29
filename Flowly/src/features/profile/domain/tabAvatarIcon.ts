import type { ImageURISource } from 'react-native';
import type { SkImage } from '@shopify/react-native-skia';

export const TAB_AVATAR_POINT_SIZE = 26;
export const TAB_AVATAR_SCALE = 3;
export const TAB_AVATAR_CACHE_DIR_NAME = 'tab-avatars';

const TAB_AVATAR_PIXEL_SIZE = TAB_AVATAR_POINT_SIZE * TAB_AVATAR_SCALE;
const DARK_SYMBOLIC_GRADIENT = ['#525866', '#3A3F4B'] as const;
const LIGHT_SYMBOLIC_GRADIENT = ['#A3AAB8', '#868E9E'] as const;

export interface NativeTabAvatarIconSet {
  default: ImageURISource;
  selected: ImageURISource;
}

export interface TabAvatarCacheKeyParams {
  avatarUri: string | null;
  initials: string | null;
  isDark: boolean;
  selected: boolean;
}

export interface CoverCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const sessionIconCache = new Map<string, ImageURISource>();

function fnv1aHex(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    // eslint-disable-next-line no-bitwise
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // eslint-disable-next-line no-bitwise
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildTabAvatarCacheKey({
  avatarUri,
  initials,
  isDark,
  selected,
}: TabAvatarCacheKeyParams): string {
  const normalizedUri = avatarUri?.trim() ?? '';
  const normalizedInitials = initials?.trim().toUpperCase() ?? '';
  const raw = `${normalizedUri}|${normalizedInitials}|${isDark ? 'd' : 'l'}|${selected ? 's' : 'u'}`;
  return `tab_avatar_v4_${fnv1aHex(raw)}.png`;
}

export function computeCoverCropRect(width: number, height: number): CoverCropRect {
  const safeW = Number.isFinite(width) && width > 0 ? width : 0;
  const safeH = Number.isFinite(height) && height > 0 ? height : 0;
  const side = Math.min(safeW, safeH);
  return {
    x: (safeW - side) / 2,
    y: (safeH - side) / 2,
    width: side,
    height: side,
  };
}

function getSymbolicColors(isDark: boolean): readonly [string, string] {
  return isDark ? DARK_SYMBOLIC_GRADIENT : LIGHT_SYMBOLIC_GRADIENT;
}

async function renderVariantToFile({
  skiaImage,
  avatarUri,
  initials,
  isDark,
  selected,
}: {
  skiaImage: SkImage | null;
  avatarUri: string | null;
  initials: string | null;
  isDark: boolean;
  selected: boolean;
}): Promise<ImageURISource | null> {
  const filename = buildTabAvatarCacheKey({
    avatarUri: skiaImage ? avatarUri : null,
    initials,
    isDark,
    selected,
  });

  const cached = sessionIconCache.get(filename);
  if (cached) {
    return cached;
  }

  // Lazy-load native modules so pure unit tests run in Node without native mocks.
  const skiaModule = require('@shopify/react-native-skia') as typeof import('@shopify/react-native-skia');
  const fsModule = require('expo-file-system') as typeof import('expo-file-system');
  const {
    Skia,
    ClipOp,
    FilterMode,
    ImageFormat,
    MipmapMode,
    TileMode,
    matchFont,
  } = skiaModule;
  const { Directory, File, Paths } = fsModule;

  if (!Paths?.cache) {
    return null;
  }

  const surface = Skia.Surface.MakeOffscreen(
    TAB_AVATAR_PIXEL_SIZE,
    TAB_AVATAR_PIXEL_SIZE,
  );
  if (!surface) {
    return null;
  }

  let snapshot: SkImage | null = null;
  try {
    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color('transparent'));

    const scale = TAB_AVATAR_SCALE;
    const center = TAB_AVATAR_PIXEL_SIZE / 2;
    const innerRadius = center - 1 * scale;
    const destRect = Skia.XYWHRect(
      center - innerRadius,
      center - innerRadius,
      innerRadius * 2,
      innerRadius * 2,
    );
    const clipRRect = Skia.RRectXY(destRect, innerRadius, innerRadius);

    canvas.save();
    canvas.clipRRect(clipRRect, ClipOp.Intersect, true);

    if (skiaImage) {
      const crop = computeCoverCropRect(skiaImage.width(), skiaImage.height());
      const srcRect = Skia.XYWHRect(crop.x, crop.y, crop.width, crop.height);
      const imagePaint = Skia.Paint();
      imagePaint.setAntiAlias(true);
      canvas.drawImageRectOptions(
        skiaImage,
        srcRect,
        destRect,
        FilterMode.Linear,
        MipmapMode.Linear,
        imagePaint,
      );
      imagePaint.dispose();
    } else {
      const [topColor, bottomColor] = getSymbolicColors(isDark);
      const gradPaint = Skia.Paint();
      gradPaint.setAntiAlias(true);
      const shader = Skia.Shader.MakeLinearGradient(
        Skia.Point(center, center - innerRadius),
        Skia.Point(center, center + innerRadius),
        [Skia.Color(topColor), Skia.Color(bottomColor)],
        null,
        TileMode.Clamp,
      );
      gradPaint.setShader(shader);
      canvas.drawCircle(center, center, innerRadius, gradPaint);
      shader.dispose();
      gradPaint.dispose();

      const trimmedInitials = initials?.trim().toUpperCase() ?? '';
      let drewText = false;
      if (trimmedInitials.length > 0) {
        try {
          const font = matchFont({
            fontSize: Math.round(
              innerRadius * (trimmedInitials.length > 1 ? 0.78 : 0.96),
            ),
            fontWeight: '600',
          });
          const bounds = font.measureText(trimmedInitials);
          if (Number.isFinite(bounds.width) && bounds.width > 0) {
            const textPaint = Skia.Paint();
            textPaint.setAntiAlias(true);
            textPaint.setColor(Skia.Color('#FFFFFF'));
            const tx = center - (bounds.x + bounds.width / 2);
            const ty = center - (bounds.y + bounds.height / 2);
            canvas.drawText(trimmedInitials, tx, ty, textPaint, font);
            textPaint.dispose();
            drewText = true;
          }
          font.dispose();
        } catch {
          drewText = false;
        }
      }

      if (!drewText) {
        const glyphPaint = Skia.Paint();
        glyphPaint.setAntiAlias(true);
        glyphPaint.setColor(Skia.Color('#FFFFFF'));
        canvas.drawCircle(
          center,
          center - innerRadius * 0.22,
          innerRadius * 0.26,
          glyphPaint,
        );
        canvas.drawCircle(
          center,
          center + innerRadius * 0.7,
          innerRadius * 0.52,
          glyphPaint,
        );
        glyphPaint.dispose();
      }
    }

    canvas.restore();

    snapshot = surface.makeImageSnapshot();
    const bytes = snapshot.encodeToBytes(ImageFormat.PNG);
    if (!bytes || bytes.length === 0) {
      return null;
    }

    const dir = new Directory(Paths.cache, TAB_AVATAR_CACHE_DIR_NAME);
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    const file = new File(dir, filename);
    await file.write(bytes);

    const source: ImageURISource = {
      uri: file.uri,
      width: TAB_AVATAR_POINT_SIZE,
      height: TAB_AVATAR_POINT_SIZE,
      scale: TAB_AVATAR_SCALE,
    };
    sessionIconCache.set(filename, source);
    return source;
  } catch {
    return null;
  } finally {
    snapshot?.dispose();
    surface.dispose();
  }
}

export async function generateSymbolicTabAvatarIcons({
  initials,
  isDark,
}: {
  initials: string | null;
  isDark: boolean;
}): Promise<NativeTabAvatarIconSet | null> {
  try {
    const [defaultSource, selectedSource] = await Promise.all([
      renderVariantToFile({
        skiaImage: null,
        avatarUri: null,
        initials,
        isDark,
        selected: false,
      }),
      renderVariantToFile({
        skiaImage: null,
        avatarUri: null,
        initials,
        isDark,
        selected: true,
      }),
    ]);

    if (!defaultSource || !selectedSource) {
      return null;
    }
    return { default: defaultSource, selected: selectedSource };
  } catch {
    return null;
  }
}

export async function generateTabAvatarIcons({
  avatarUri,
  initials,
  isDark,
}: {
  avatarUri: string | null;
  initials: string | null;
  isDark: boolean;
}): Promise<NativeTabAvatarIconSet | null> {
  const normalizedUri =
    typeof avatarUri === 'string' && avatarUri.trim().length > 0
      ? avatarUri.trim()
      : null;

  if (!normalizedUri) {
    return generateSymbolicTabAvatarIcons({ initials, isDark });
  }

  let decodedImage: SkImage | null = null;
  try {
    const { Skia } = require('@shopify/react-native-skia') as typeof import('@shopify/react-native-skia');
    const data = await Skia.Data.fromURI(normalizedUri);
    decodedImage = Skia.Image.MakeImageFromEncoded(data);
    data.dispose();
  } catch {
    decodedImage = null;
  }

  if (!decodedImage) {
    return generateSymbolicTabAvatarIcons({ initials, isDark });
  }

  try {
    const [defaultSource, selectedSource] = await Promise.all([
      renderVariantToFile({
        skiaImage: decodedImage,
        avatarUri: normalizedUri,
        initials,
        isDark,
        selected: false,
      }),
      renderVariantToFile({
        skiaImage: decodedImage,
        avatarUri: normalizedUri,
        initials,
        isDark,
        selected: true,
      }),
    ]);

    if (!defaultSource || !selectedSource) {
      return generateSymbolicTabAvatarIcons({ initials, isDark });
    }
    return { default: defaultSource, selected: selectedSource };
  } catch {
    return generateSymbolicTabAvatarIcons({ initials, isDark });
  } finally {
    decodedImage.dispose();
  }
}

