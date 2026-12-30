import { useEffect, useRef, type RefObject } from 'react';
import { useNavigation } from 'expo-router';

export interface ScrollableTarget {
  scrollTo?: (options: { x?: number; y?: number; animated?: boolean }) => void;
  scrollToOffset?: (options: { offset: number; animated?: boolean }) => void;
  getNode?: () => ScrollableTarget | null;
}

type TabPressEvent = {
  defaultPrevented?: boolean;
  data?: {
    isPrevented?: boolean;
  };
};

type TabAwareNavigator = {
  addListener?: (
    eventName: string,
    listener: (event: TabPressEvent) => void,
  ) => () => void;
  getParent?: () => TabAwareNavigator | undefined;
  isFocused?: () => boolean;
};

/**
 * Scrolls a ScrollView, FlatList, or Animated wrapper back to the top.
 * Returns `true` if a scroll method was invoked.
 */
export function scrollNodeToTop(
  node: ScrollableTarget | null | undefined,
  topOffset = 0,
): boolean {
  if (!node) return false;
  const target = typeof node.getNode === 'function' ? node.getNode() : node;
  if (!target) return false;

  if (typeof target.scrollToOffset === 'function') {
    target.scrollToOffset({ offset: topOffset, animated: true });
    return true;
  }

  if (typeof target.scrollTo === 'function') {
    target.scrollTo({ y: topOffset, animated: true });
    return true;
  }

  return false;
}

/**
 * Handles repeated taps on the active `NativeTabs` tab by scrolling the
 * root screen's scroll view/list back to the top on both iOS and Android.
 */
export function useTabScrollToTop<T extends ScrollableTarget>(
  scrollRef: RefObject<T | null>,
  onBeforeScrollToTop?: () => void,
  topOffset: number | (() => number) = 0,
): void {
  const navigation = useNavigation();
  const onBeforeRef = useRef(onBeforeScrollToTop);
  onBeforeRef.current = onBeforeScrollToTop;
  const topOffsetRef = useRef(topOffset);
  topOffsetRef.current = topOffset;

  useEffect(() => {
    const current = navigation as unknown as TabAwareNavigator | undefined;
    if (!current) return;

    const unsubscribers: Array<() => void> = [];
    let cursor: TabAwareNavigator | undefined = current;

    while (cursor) {
      if (typeof cursor.addListener === 'function') {
        const unsubscribe = cursor.addListener('tabPress', event => {
          if (event?.defaultPrevented || event?.data?.isPrevented) return;
          if (typeof current.isFocused === 'function' && !current.isFocused()) {
            return;
          }
          onBeforeRef.current?.();
          const resolvedTopOffset =
            typeof topOffsetRef.current === 'function'
              ? topOffsetRef.current()
              : topOffsetRef.current;
          scrollNodeToTop(scrollRef.current, resolvedTopOffset);
        });
        unsubscribers.push(unsubscribe);
      }
      cursor = cursor.getParent?.();
    }

    return () => {
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }
    };
  }, [navigation, scrollRef]);
}

