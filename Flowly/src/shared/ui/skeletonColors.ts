export type SkeletonTone = 'surface' | 'modal' | 'hero';

export interface SkeletonPalette {
  base: string;
  highlight: string;
  edge: string;
}

export function getSkeletonPalette(
  isDark: boolean,
  tone: SkeletonTone = 'surface',
): SkeletonPalette {
  if (tone === 'hero') {
    return {
      base: 'rgba(255, 255, 255, 0.16)',
      highlight: 'rgba(255, 255, 255, 0.34)',
      edge: 'rgba(255, 255, 255, 0)',
    };
  }

  if (tone === 'modal') {
    return isDark
      ? {
          base: 'rgba(255, 255, 255, 0.08)',
          highlight: 'rgba(255, 255, 255, 0.18)',
          edge: 'rgba(255, 255, 255, 0)',
        }
      : {
          base: 'rgba(15, 23, 42, 0.075)',
          highlight: 'rgba(255, 255, 255, 0.65)',
          edge: 'rgba(255, 255, 255, 0)',
        };
  }

  return isDark
    ? {
        base: 'rgba(255, 255, 255, 0.08)',
        highlight: 'rgba(255, 255, 255, 0.17)',
        edge: 'rgba(255, 255, 255, 0)',
      }
    : {
        base: 'rgba(15, 23, 42, 0.07)',
        highlight: 'rgba(255, 255, 255, 0.72)',
        edge: 'rgba(255, 255, 255, 0)',
      };
}

/**
 * Computes the horizontal translateX offset for a shimmer band so it sweeps
 * cleanly from completely off-left (-bandWidth) to off-right (width + bandWidth).
 */
export function computeShimmerOffset(
  progress: number,
  width: number,
  bandWidth: number,
): number {
  return -bandWidth + progress * (width + bandWidth * 2);
}

