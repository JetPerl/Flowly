jest.mock('expo-router', () => ({
  useNavigation: jest.fn(),
}));

import { scrollNodeToTop } from '../src/shared/hooks/useTabScrollToTop';

describe('scrollNodeToTop', () => {
  it('calls scrollTo on ScrollView-like targets', () => {
    const scrollTo = jest.fn();
    expect(scrollNodeToTop({ scrollTo })).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
  });

  it('calls scrollToOffset on FlatList-like targets', () => {
    const scrollToOffset = jest.fn();
    expect(scrollNodeToTop({ scrollToOffset })).toBe(true);
    expect(scrollToOffset).toHaveBeenCalledWith({ offset: 0, animated: true });
  });

  it('unwraps getNode() on animated wrappers', () => {
    const scrollTo = jest.fn();
    expect(scrollNodeToTop({ getNode: () => ({ scrollTo }) })).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
  });

  it('returns false safely for nullish or empty targets', () => {
    expect(scrollNodeToTop(null)).toBe(false);
    expect(scrollNodeToTop(undefined)).toBe(false);
    expect(scrollNodeToTop({})).toBe(false);
    expect(scrollNodeToTop({ getNode: () => null })).toBe(false);
  });
});
