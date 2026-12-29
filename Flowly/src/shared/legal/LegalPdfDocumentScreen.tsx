import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Stack } from 'expo-router';
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  LEGAL_DOCUMENTS,
  splitDocumentIntoPages,
  SUPPORT_EMAIL,
  type LegalDocumentType,
  type LegalSection,
  type LegalSectionBlock,
  type LegalTableRow,
} from '@/shared/legal/legalDocuments';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';

const NAV_ROW_HEIGHT = 44;
const LIST_TOP_GAP = 6;
const LARGE_TITLE_FADE_START = 16;
const LARGE_TITLE_FADE_END = 48;
const UNIFIED_HEADER_START = 24;
const UNIFIED_HEADER_END = 56;

const LEGAL_PDF_ASSETS: Record<LegalDocumentType, number> = {
  privacy: require('../../../assets/legal/privacy-policy.pdf'),
  terms: require('../../../assets/legal/terms-of-service.pdf'),
};

function renderTextWithEmailLink(text: string, onPressEmail: () => void) {
  const parts = text.split(SUPPORT_EMAIL);
  if (parts.length === 1) {
    return text;
  }
  return parts.map((part, idx) => (
    <React.Fragment key={idx}>
      {part}
      {idx < parts.length - 1 ? (
        <Text style={styles.docLink} onPress={onPressEmail}>
          {SUPPORT_EMAIL}
        </Text>
      ) : null}
    </React.Fragment>
  ));
}

interface AndroidShareButtonProps {
  isDark: boolean;
  tintColor: string;
  onPress: () => void;
}

const AndroidShareButton = memo(function AndroidShareButtonInner({
  isDark,
  tintColor,
  onPress,
}: AndroidShareButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Поделиться документом"
      style={({ pressed }) => [
        styles.androidShareBtn,
        {
          backgroundColor: isDark
            ? 'rgba(255, 255, 255, 0.14)'
            : 'rgba(15, 23, 42, 0.08)',
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      <Ionicons name="share-outline" size={20} color={tintColor} />
    </Pressable>
  );
});

interface DocumentTableProps {
  headers: [string, string];
  rows: LegalTableRow[];
  onPressEmail: () => void;
}

const DocumentTable = memo(function DocumentTableInner({
  headers,
  rows,
  onPressEmail,
}: DocumentTableProps) {
  return (
    <View style={styles.docTable}>
      <View style={styles.tableHeaderRow}>
        <View style={[styles.tableCellLeft, styles.tableCellHeader]}>
          <Text style={styles.tableHeaderText}>{headers[0]}</Text>
        </View>
        <View style={[styles.tableCellRight, styles.tableCellHeader]}>
          <Text style={styles.tableHeaderText}>{headers[1]}</Text>
        </View>
      </View>

      {rows.map((row, rowIdx) => (
        <View
          key={rowIdx}
          style={[
            styles.tableBodyRow,
            rowIdx < rows.length - 1 && styles.tableBodyRowBorder,
          ]}
        >
          <View style={styles.tableCellLeft}>
            {row.leftTitle ? (
              <Text style={styles.tableCellTitle}>{row.leftTitle}</Text>
            ) : null}
            {row.leftParagraphs?.map((paragraph, pIdx) => (
              <Text key={pIdx} style={styles.tableBodyText}>
                {renderTextWithEmailLink(paragraph, onPressEmail)}
              </Text>
            ))}
            {row.leftBullets?.map((bullet, bIdx) => (
              <View key={bIdx} style={styles.tableBulletRow}>
                <Text style={styles.tableBulletDot}>•</Text>
                <Text style={styles.tableBodyText}>
                  {renderTextWithEmailLink(bullet, onPressEmail)}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.tableCellRight}>
            {row.rightParagraphs?.map((paragraph, pIdx) => (
              <Text key={pIdx} style={styles.tableBodyText}>
                {renderTextWithEmailLink(paragraph, onPressEmail)}
              </Text>
            ))}
            {row.rightChecks?.map((item, cIdx) => (
              <View key={cIdx} style={styles.tableBulletRow}>
                <Text style={styles.tableCheckMark}>✓</Text>
                <Text style={styles.tableBodyText}>
                  {renderTextWithEmailLink(item, onPressEmail)}
                </Text>
              </View>
            ))}
            {row.rightBullets?.map((bullet, bIdx) => (
              <View key={bIdx} style={styles.tableBulletRow}>
                <Text style={styles.tableBulletDot}>•</Text>
                <Text style={styles.tableBodyText}>
                  {renderTextWithEmailLink(bullet, onPressEmail)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
});

interface DocumentBlockRendererProps {
  block: LegalSectionBlock;
  onPressEmail: () => void;
}

const DocumentBlockRenderer = memo(function DocumentBlockRendererInner({
  block,
  onPressEmail,
}: DocumentBlockRendererProps) {
  if (block.type === 'paragraph') {
    return (
      <Text style={styles.docBodyText}>
        {renderTextWithEmailLink(block.text, onPressEmail)}
      </Text>
    );
  }
  if (block.type === 'subheading') {
    return <Text style={styles.docSubheading}>{block.text}</Text>;
  }
  if (block.type === 'bullets') {
    return (
      <View style={styles.docBulletListCompact}>
        {block.items.map((item, idx) => (
          <View key={idx} style={styles.docBulletRow}>
            <Text style={styles.docBulletDot}>•</Text>
            <Text style={styles.docBodyText}>
              {item.label ? (
                <Text style={styles.docBoldLabel}>{`${item.label} `}</Text>
              ) : null}
              {renderTextWithEmailLink(item.text, onPressEmail)}
            </Text>
          </View>
        ))}
      </View>
    );
  }
  return (
    <DocumentTable
      headers={block.headers}
      rows={block.rows}
      onPressEmail={onPressEmail}
    />
  );
});

interface DocumentSectionBlockProps {
  section: LegalSection;
  onPressEmail: () => void;
}

const DocumentSectionBlock = memo(function DocumentSectionBlockInner({
  section,
  onPressEmail,
}: DocumentSectionBlockProps) {
  return (
    <View style={styles.docSection}>
      <Text style={styles.docSectionHeading}>{section.heading}</Text>
      {section.blocks.map((block, idx) => (
        <DocumentBlockRenderer
          key={idx}
          block={block}
          onPressEmail={onPressEmail}
        />
      ))}
    </View>
  );
});

export interface LegalPdfDocumentScreenProps {
  type: LegalDocumentType;
}

export function LegalPdfDocumentScreen({ type }: LegalPdfDocumentScreenProps) {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const insets = useSafeAreaInsets();
  const document = LEGAL_DOCUMENTS[type];
  const pages = useMemo(() => splitDocumentIntoPages(document), [document]);

  const [localPdfUri, setLocalPdfUri] = useState<string | null>(null);

  const scrollY = useSharedValue(0);
  const unifiedRevealProgress = useSharedValue(0);

  const headerHeight = insets.top + NAV_ROW_HEIGHT;
  const listTopPadding = headerHeight + LIST_TOP_GAP;
  const headerFeatherHeight = headerHeight + 40;

  const blurTint = colors.isDark
    ? 'systemChromeMaterialDark'
    : 'systemChromeMaterialLight';

  useEffect(() => {
    let cancelled = false;

    const copyAssetToCache = async (sourceUri: string, targetName: string) => {
      const targetFile = new File(Paths.cache, targetName);
      if (sourceUri.startsWith('file://')) {
        const srcFile = new File(sourceUri);
        if (targetFile.exists) {
          targetFile.delete();
        }
        srcFile.copy(targetFile);
        return targetFile.uri;
      }
      if (
        sourceUri.startsWith('http://') ||
        sourceUri.startsWith('https://')
      ) {
        const downloaded = await File.downloadFileAsync(sourceUri, targetFile, {
          idempotent: true,
        });
        return downloaded.uri;
      }
      return sourceUri;
    };

    const loadPdfAsset = async () => {
      try {
        const asset = Asset.fromModule(LEGAL_PDF_ASSETS[type]);
        await asset.downloadAsync();
        const sourceUri = asset.localUri || asset.uri;
        if (!sourceUri) {
          return;
        }

        let resolvedUri = sourceUri;
        try {
          resolvedUri = await copyAssetToCache(sourceUri, document.fileName);
        } catch {
          try {
            resolvedUri = await copyAssetToCache(
              sourceUri,
              document.fallbackFileName,
            );
          } catch {
            resolvedUri = sourceUri;
          }
        }

        if (!cancelled) {
          setLocalPdfUri(resolvedUri);
        }
      } catch (err) {
        console.warn('Failed to prepare legal PDF asset', err);
      }
    };

    loadPdfAsset().catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [document.fallbackFileName, document.fileName, type]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: event => {
      const y = event.contentOffset.y;
      scrollY.value = y;
      unifiedRevealProgress.value = interpolate(
        y,
        [UNIFIED_HEADER_START, UNIFIED_HEADER_END],
        [0, 1],
        Extrapolation.CLAMP,
      );
    },
  });

  const largeTitleAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
      [1, 0],
      Extrapolation.CLAMP,
    ),
    transform: [
      {
        scale: interpolate(
          scrollY.value,
          [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
          [1, 0.94],
          Extrapolation.CLAMP,
        ),
      },
      {
        translateY: interpolate(
          scrollY.value,
          [LARGE_TITLE_FADE_START, LARGE_TITLE_FADE_END],
          [0, -6],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  const unifiedHeaderAnimatedStyle = useAnimatedStyle(() => ({
    opacity: unifiedRevealProgress.value,
    transform: [
      {
        translateY: interpolate(unifiedRevealProgress.value, [0, 1], [-10, 0]),
      },
    ],
  }));

  const progressiveBlurBands = useMemo(
    () => [
      { key: 'b1', height: Math.max(0, headerHeight - 44), intensity: 16 },
      { key: 'b2', height: Math.max(0, headerHeight - 32), intensity: 14 },
      { key: 'b3', height: Math.max(0, headerHeight - 20), intensity: 11 },
      { key: 'b4', height: Math.max(0, headerHeight - 10), intensity: 8 },
      { key: 'b5', height: Math.max(0, headerHeight - 2), intensity: 6 },
      { key: 'b6', height: headerHeight + 5, intensity: 4 },
      { key: 'b7', height: headerHeight + 11, intensity: 3 },
      { key: 'b8', height: headerHeight + 17, intensity: 2 },
      { key: 'b9', height: headerHeight + 22, intensity: 1 },
    ],
    [headerHeight],
  );

  const headerVeilColors = useMemo<
    [string, string, string, string, string, string, string, string]
  >(
    () =>
      colors.isDark
        ? [
            'rgba(0, 0, 0, 0.88)',
            'rgba(0, 0, 0, 0.72)',
            'rgba(0, 0, 0, 0.48)',
            'rgba(0, 0, 0, 0.28)',
            'rgba(0, 0, 0, 0.14)',
            'rgba(0, 0, 0, 0.06)',
            'rgba(0, 0, 0, 0.02)',
            'rgba(0, 0, 0, 0)',
          ]
        : [
            'rgba(245, 246, 250, 0.88)',
            'rgba(245, 246, 250, 0.72)',
            'rgba(245, 246, 250, 0.48)',
            'rgba(245, 246, 250, 0.28)',
            'rgba(245, 246, 250, 0.14)',
            'rgba(245, 246, 250, 0.06)',
            'rgba(245, 246, 250, 0.02)',
            'rgba(245, 246, 250, 0)',
          ],
    [colors.isDark],
  );

  const androidVeilColors = useMemo<
    [string, string, string, string, string, string]
  >(
    () =>
      colors.isDark
        ? [
            'rgba(0, 0, 0, 0.98)',
            'rgba(0, 0, 0, 0.94)',
            'rgba(0, 0, 0, 0.72)',
            'rgba(0, 0, 0, 0.34)',
            'rgba(0, 0, 0, 0.08)',
            'rgba(0, 0, 0, 0)',
          ]
        : [
            'rgba(245, 246, 250, 0.98)',
            'rgba(245, 246, 250, 0.94)',
            'rgba(245, 246, 250, 0.72)',
            'rgba(245, 246, 250, 0.34)',
            'rgba(245, 246, 250, 0.08)',
            'rgba(245, 246, 250, 0)',
          ],
    [colors.isDark],
  );

  const handleOpenSupport = useCallback(() => {
    const url = `mailto:${SUPPORT_EMAIL}?subject=Flowly%20Support`;
    Linking.openURL(url).catch(() => {
      Alert.alert('Поддержка', `Напишите нам на ${SUPPORT_EMAIL}`, undefined, {
        userInterfaceStyle: colors.isDark ? 'dark' : 'light',
      });
    });
  }, [colors.isDark]);

  const handleShare = useCallback(() => {
    const runShare = async () => {
      try {
        if (Platform.OS === 'ios' && localPdfUri) {
          await Share.share({
            url: localPdfUri,
            title: document.title,
          });
          return;
        }
        const summary = [
          document.title,
          `Дата вступления в силу: ${document.effectiveDate}`,
          '',
          document.summaryHeading,
          ...document.summaryBullets.map(b => `• ${b.label} ${b.text}`),
          '',
          `Контакты: ${SUPPORT_EMAIL}`,
        ].join('\n');
        await Share.share({
          title: document.title,
          message: summary,
        });
      } catch {
        // User dismissed share sheet or platform unavailable
      }
    };
    runShare().catch(() => {});
  }, [document, localPdfUri]);

  const renderAndroidHeaderRight = useCallback(
    () => (
      <AndroidShareButton
        isDark={colors.isDark}
        tintColor={pagePalette.textPrimary}
        onPress={handleShare}
      />
    ),
    [colors.isDark, handleShare, pagePalette.textPrimary],
  );

  const headerRightOptions = useMemo(() => {
    if (Platform.OS === 'ios') {
      return {
        unstable_headerRightItems: () => [
          {
            type: 'button' as const,
            label: 'Поделиться',
            icon: {
              type: 'sfSymbol' as const,
              name: 'square.and.arrow.up' as const,
            },
            onPress: handleShare,
          },
        ],
      };
    }

    return {
      headerRight: renderAndroidHeaderRight,
    };
  }, [handleShare, renderAndroidHeaderRight]);

  const sheetBorderStyle = colors.isDark
    ? styles.pdfSheetDark
    : styles.pdfSheetLight;

  return (
    <View style={[styles.container, { backgroundColor: pagePalette.background }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          headerShown: true,
          headerTransparent: true,
          headerShadowVisible: false,
          headerStyle: { backgroundColor: 'transparent' },
          headerTintColor: pagePalette.textPrimary,
          headerTitle: '',
          headerBackButtonDisplayMode: 'minimal',
          ...headerRightOptions,
        }}
      />

      <Animated.ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: listTopPadding,
            paddingBottom: Math.max(insets.bottom, 24) + 16,
          },
        ]}
        scrollIndicatorInsets={{ top: headerHeight, bottom: insets.bottom }}
        indicatorStyle={colors.isDark ? 'white' : 'black'}
        scrollEventThrottle={16}
        onScroll={scrollHandler}
      >
        <Animated.View style={[styles.largeTitleWrap, largeTitleAnimatedStyle]}>
          <Text
            style={[styles.largeTitle, { color: pagePalette.textPrimary }]}
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.84}
          >
            {document.title}
          </Text>
        </Animated.View>

        <View style={styles.sheetsContainer}>
          {pages.map(page => (
            <View key={page.index} style={[styles.pdfSheet, sheetBorderStyle]}>
              {page.includeHeader ? (
                <>
                  <Text style={styles.docEffectiveDate}>
                    {`Дата вступления в силу: ${document.effectiveDate}`}
                  </Text>

                  <Text style={styles.docSummaryHeading}>
                    {document.summaryHeading}
                  </Text>

                  <View style={styles.docBulletList}>
                    {document.summaryBullets.map(item => (
                      <View key={item.label} style={styles.docBulletRow}>
                        <Text style={styles.docBulletDot}>•</Text>
                        <Text style={styles.docBodyText}>
                          <Text style={styles.docBoldLabel}>
                            {`${item.label} `}
                          </Text>
                          {renderTextWithEmailLink(item.text, handleOpenSupport)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </>
              ) : null}

              {page.sections.map(section => (
                <DocumentSectionBlock
                  key={section.heading}
                  section={section}
                  onPressEmail={handleOpenSupport}
                />
              ))}
            </View>
          ))}
        </View>
      </Animated.ScrollView>

      {/* Collapsible progressive blur header + compact centered title */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.unifiedHeaderOverlay,
          { height: headerFeatherHeight },
          unifiedHeaderAnimatedStyle,
        ]}
      >
        {Platform.OS === 'ios' ? (
          <>
            {progressiveBlurBands.map(band => (
              <BlurView
                key={band.key}
                intensity={band.intensity}
                tint={blurTint}
                pointerEvents="none"
                style={[styles.blurFill, { height: band.height }]}
              />
            ))}
            <LinearGradient
              pointerEvents="none"
              colors={headerVeilColors}
              locations={[0, 0.34, 0.52, 0.66, 0.77, 0.86, 0.93, 1]}
              style={[styles.blurFill, { height: headerFeatherHeight }]}
            />
          </>
        ) : (
          <LinearGradient
            pointerEvents="none"
            colors={androidVeilColors}
            locations={[0, 0.45, 0.66, 0.8, 0.91, 1]}
            style={[styles.blurFill, { height: headerFeatherHeight }]}
          />
        )}

        <View
          style={[
            styles.compactNavRow,
            { marginTop: insets.top, height: NAV_ROW_HEIGHT },
          ]}
        >
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[styles.compactTitle, { color: pagePalette.textPrimary }]}
          >
            {document.title}
          </Text>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  largeTitleWrap: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingBottom: 12,
  },
  largeTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 30,
    lineHeight: 35,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  sheetsContainer: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    gap: 12,
  },
  pdfSheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  pdfSheetLight: {
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  pdfSheetDark: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  docEffectiveDate: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    color: '#374151',
    marginBottom: 16,
  },
  docSummaryHeading: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 10,
  },
  docBulletList: {
    gap: 10,
    marginBottom: 6,
  },
  docBulletListCompact: {
    gap: 6,
    marginVertical: 2,
  },
  docBulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    paddingLeft: 3,
  },
  docBulletDot: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13.5,
    lineHeight: 19,
    color: '#111827',
  },
  docBoldLabel: {
    fontWeight: '700',
    color: '#111827',
  },
  docSection: {
    marginTop: 15,
    gap: 7,
  },
  docSectionHeading: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '700',
    color: '#111827',
  },
  docSubheading: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13.5,
    lineHeight: 19,
    fontStyle: 'italic',
    color: '#111827',
    marginTop: 6,
  },
  docBodyText: {
    flex: 1,
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13.5,
    lineHeight: 20,
    color: '#1F2937',
  },
  docLink: {
    color: '#2563EB',
  },
  docTable: {
    borderWidth: 1,
    borderColor: '#4B5563',
    marginTop: 4,
    marginBottom: 4,
    overflow: 'hidden',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    backgroundColor: '#D1D5DB',
    borderBottomWidth: 1,
    borderBottomColor: '#4B5563',
  },
  tableBodyRow: {
    flexDirection: 'row',
  },
  tableBodyRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: '#4B5563',
  },
  tableCellHeader: {
    paddingVertical: 7,
  },
  tableCellLeft: {
    width: '37%',
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRightWidth: 1,
    borderRightColor: '#4B5563',
    gap: 4,
  },
  tableCellRight: {
    width: '63%',
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 5,
  },
  tableHeaderText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '700',
    color: '#111827',
  },
  tableCellTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '700',
    color: '#111827',
  },
  tableBodyText: {
    flex: 1,
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12.5,
    lineHeight: 17,
    color: '#1F2937',
  },
  tableBulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
  },
  tableBulletDot: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12.5,
    lineHeight: 17,
    color: '#111827',
  },
  tableCheckMark: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
    color: '#111827',
  },
  unifiedHeaderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  blurFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  compactNavRow: {
    paddingHorizontal: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.41,
  },
  androidShareBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
