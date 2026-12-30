import React, { type ComponentProps } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '@/components/CategoryIcon';
import {
  APP_FONT_FAMILY,
  SCREEN_HORIZONTAL_PADDING,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import { ModalPrimaryButton, StatementParsingSkeleton } from '@/shared/ui';
import type { AccountResponse } from '@/types';
import type { StatementUploadFile } from '@/types/statement';
import {
  formatFileSize,
  formatMoney,
  getAccountIconCircleBg,
  getFileFormatLabel,
} from '../domain/statementImportHelpers';
import { SUPPORTED_FORMAT_LABELS } from '../types';

export interface StatementUploadStepProps {
  selectedAccount: AccountResponse | null;
  selectedFile: StatementUploadFile | null;
  isParsing: boolean;
  canParse: boolean;
  headerHeight: number;
  listTopPadding: number;
  bottomInset: number;
  onScroll: ComponentProps<typeof Animated.ScrollView>['onScroll'];
  largeTitleNode: React.ReactNode;
  onOpenAccountPicker: () => void;
  onPickDocument: () => void;
  onParseStatement: () => void;
}

export function StatementUploadStep({
  selectedAccount,
  selectedFile,
  isParsing,
  canParse,
  headerHeight,
  listTopPadding,
  bottomInset,
  onScroll,
  largeTitleNode,
  onOpenAccountPicker,
  onPickDocument,
  onParseStatement,
}: StatementUploadStepProps) {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const primaryColor = colors.primary;
  const successBg = colors.successSoft;
  const neutralPillBg = colors.isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : 'rgba(15, 23, 42, 0.06)';
  const blockThemeStyle = {
    backgroundColor: pagePalette.block,
    borderColor: pagePalette.blockBorder,
  };

  return (
    <Animated.ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.scrollContent,
        {
          paddingTop: listTopPadding,
          paddingBottom: Math.max(bottomInset, 24) + 24,
        },
      ]}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false}
      scrollIndicatorInsets={{ top: headerHeight, bottom: bottomInset }}
      scrollEventThrottle={16}
      onScroll={onScroll}
      indicatorStyle={colors.isDark ? 'white' : 'black'}
      keyboardShouldPersistTaps="handled"
    >
      {largeTitleNode}

      <Text style={[styles.sectionCaption, { color: pagePalette.textSecondary }]}>
        Счёт для импорта
      </Text>
      <View style={[styles.blockCard, styles.uploadCardSpacing, blockThemeStyle]}>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={onOpenAccountPicker}
          disabled={isParsing}
          style={styles.uploadAccountRow}
        >
          <View
            style={[
              styles.accountIconCircle,
              {
                backgroundColor: getAccountIconCircleBg(
                  selectedAccount?.color,
                  colors.isDark,
                  colors.iconSurface,
                ),
              },
            ]}
          >
            <CategoryIcon
              name={selectedAccount?.icon || 'wallet'}
              color={selectedAccount?.color || colors.iconPrimary}
              backgroundColor="transparent"
              size={32}
            />
          </View>
          <View style={styles.uploadAccountTextWrap}>
            <Text
              style={[styles.uploadAccountName, { color: pagePalette.textPrimary }]}
              numberOfLines={1}
            >
              {selectedAccount ? selectedAccount.name : 'Выберите счёт'}
            </Text>
            <Text
              style={[styles.uploadAccountMeta, { color: pagePalette.textSecondary }]}
              numberOfLines={1}
            >
              {selectedAccount
                ? `${formatMoney(selectedAccount.balance, selectedAccount.currency)} · ${selectedAccount.currency}`
                : 'Нажмите, чтобы выбрать или создать'}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={pagePalette.textSecondary}
          />
        </TouchableOpacity>
      </View>
      <Text style={[styles.sectionHelperText, { color: pagePalette.textSecondary }]}>
        Дубликаты и переводы между счетами проверятся автоматически
      </Text>

      <Text style={[styles.sectionCaption, { color: pagePalette.textSecondary }]}>
        Выписка
      </Text>
      <View style={[styles.blockCard, styles.uploadFileCardSpacing, blockThemeStyle]}>
        {selectedFile ? (
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={onPickDocument}
            disabled={isParsing}
            style={styles.selectedFileRow}
          >
            <View style={[styles.fileStatusBadge, { backgroundColor: successBg }]}>
              <Ionicons name="document-text" size={20} color={primaryColor} />
            </View>
            <View style={styles.uploadAccountTextWrap}>
              <Text
                style={[styles.selectedFileName, { color: pagePalette.textPrimary }]}
                numberOfLines={1}
              >
                {selectedFile.name}
              </Text>
              <Text
                style={[styles.selectedFileMeta, { color: pagePalette.textSecondary }]}
                numberOfLines={1}
              >
                {[getFileFormatLabel(selectedFile), formatFileSize(selectedFile.size)]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <View style={[styles.replaceFilePill, { backgroundColor: neutralPillBg }]}>
              <Text
                style={[
                  styles.replaceFilePillText,
                  { color: pagePalette.textPrimary },
                ]}
              >
                Заменить
              </Text>
            </View>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={onPickDocument}
            disabled={isParsing}
            style={styles.emptyFileTrigger}
          >
            <View style={[styles.uploadIconCircle, { backgroundColor: neutralPillBg }]}>
              <Ionicons
                name="cloud-upload-outline"
                size={24}
                color={pagePalette.textPrimary}
              />
            </View>
            <Text style={[styles.uploadFileTitle, { color: pagePalette.textPrimary }]}>
              Выбрать файл выписки
            </Text>
            <Text
              style={[
                styles.uploadFileSubtitle,
                { color: pagePalette.textSecondary },
              ]}
            >
              Документ из банка или скриншот операций
            </Text>
            <View style={styles.formatChipsRow}>
              {SUPPORTED_FORMAT_LABELS.map(fmt => (
                <View
                  key={fmt}
                  style={[styles.formatChip, { backgroundColor: neutralPillBg }]}
                >
                  <Text
                    style={[
                      styles.formatChipText,
                      { color: pagePalette.textSecondary },
                    ]}
                  >
                    {fmt}
                  </Text>
                </View>
              ))}
            </View>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.primaryButtonWrap}>
        <ModalPrimaryButton
          label={isParsing ? 'Разбираем выписку...' : 'Распознать выписку'}
          loading={isParsing}
          disabled={!canParse}
          onPress={onParseStatement}
          accessibilityLabel="Распознать выписку"
        />
      </View>

      {isParsing ? (
        <>
          <Text style={[styles.parsingHint, { color: pagePalette.textSecondary }]}>
            Извлекаем операции, подбираем категории и проверяем дубликаты. Это может занять до минуты.
          </Text>
          <StatementParsingSkeleton />
        </>
      ) : null}
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  blockCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  sectionCaption: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.08,
    marginLeft: 12,
    marginBottom: 8,
  },
  sectionHelperText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.08,
    marginLeft: 12,
    marginRight: 12,
    marginTop: 7,
    marginBottom: 18,
  },
  uploadCardSpacing: {
    marginBottom: 0,
  },
  uploadAccountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  accountIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  uploadAccountTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  uploadAccountName: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  uploadAccountMeta: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.15,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  uploadFileCardSpacing: {
    marginBottom: 18,
  },
  emptyFileTrigger: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 26,
    paddingHorizontal: 16,
  },
  uploadIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  uploadFileTitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.31,
    textAlign: 'center',
  },
  uploadFileSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.15,
    marginTop: 4,
    textAlign: 'center',
  },
  formatChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
  },
  formatChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  formatChipText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  selectedFileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  fileStatusBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedFileName: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
    letterSpacing: -0.31,
  },
  selectedFileMeta: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: -0.15,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  replaceFilePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  replaceFilePillText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '600',
  },
  primaryButtonWrap: {
    marginTop: 4,
    marginBottom: 12,
  },
  parsingHint: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 12,
  },
});
