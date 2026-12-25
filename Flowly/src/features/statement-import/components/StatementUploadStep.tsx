import React from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import CategoryIcon from '@/components/CategoryIcon';
import { APP_FONT_FAMILY, usePagePalette, useThemeColors } from '@/shared/theme';
import { StatementParsingSkeleton } from '@/shared/ui';
import type { AccountResponse } from '@/types';
import type { StatementUploadFile } from '@/types/statement';
import {
  formatFileSize,
  formatMoney,
  getFileFormatLabel,
} from '../domain/statementImportHelpers';
import { SUPPORTED_FORMAT_LABELS } from '../types';

export interface StatementUploadStepProps {
  selectedAccount: AccountResponse | null;
  selectedFile: StatementUploadFile | null;
  isParsing: boolean;
  canParse: boolean;
  bottomInset: number;
  onOpenAccountPicker: () => void;
  onPickDocument: () => void;
  onParseStatement: () => void;
}

export function StatementUploadStep({
  selectedAccount,
  selectedFile,
  isParsing,
  canParse,
  bottomInset,
  onOpenAccountPicker,
  onPickDocument,
  onParseStatement,
}: StatementUploadStepProps) {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();
  const primaryColor = colors.primary;
  const successBg = colors.successSoft;
  const neutralPillBg = colors.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)';
  const activePillBg = colors.isDark ? '#FFFFFF' : pagePalette.textPrimary;
  const activePillText = colors.isDark ? '#121417' : '#FFFFFF';
  const blockThemeStyle = {
    backgroundColor: pagePalette.block,
    borderColor: pagePalette.blockBorder,
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingBottom: Platform.OS === 'ios' ? 24 : bottomInset + 24 },
      ]}
      contentInsetAdjustmentBehavior="automatic"
      indicatorStyle={colors.isDark ? 'white' : 'black'}
      keyboardShouldPersistTaps="handled"
    >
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
          <CategoryIcon
            name={selectedAccount?.icon || 'wallet'}
            color={selectedAccount?.color || colors.iconPrimary}
            backgroundColor={colors.iconSurface}
            size={40}
          />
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
          <Ionicons name="chevron-forward" size={20} color={pagePalette.textSecondary} />
        </TouchableOpacity>
      </View>
      <Text style={[styles.sectionHelperText, { color: pagePalette.textSecondary }]}>
        Дубликаты и переводы между счетами проверятся автоматически
      </Text>

      <Text style={[styles.sectionCaption, { color: pagePalette.textSecondary }]}>Выписка</Text>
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
              <Text style={[styles.replaceFilePillText, { color: pagePalette.textPrimary }]}>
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
              <Ionicons name="cloud-upload-outline" size={24} color={pagePalette.textPrimary} />
            </View>
            <Text style={[styles.uploadFileTitle, { color: pagePalette.textPrimary }]}>
              Выбрать файл выписки
            </Text>
            <Text style={[styles.uploadFileSubtitle, { color: pagePalette.textSecondary }]}>
              Документ из банка или скриншот операций
            </Text>
            <View style={styles.formatChipsRow}>
              {SUPPORTED_FORMAT_LABELS.map(fmt => (
                <View key={fmt} style={[styles.formatChip, { backgroundColor: neutralPillBg }]}>
                  <Text style={[styles.formatChipText, { color: pagePalette.textSecondary }]}>
                    {fmt}
                  </Text>
                </View>
              ))}
            </View>
          </TouchableOpacity>
        )}
      </View>

      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onParseStatement}
        disabled={!canParse}
        style={[
          styles.primaryButton,
          { backgroundColor: canParse ? activePillBg : neutralPillBg },
        ]}
      >
        {isParsing ? (
          <ActivityIndicator color={pagePalette.textSecondary} />
        ) : (
          <MaterialCommunityIcons
            name="auto-fix"
            size={19}
            color={canParse ? activePillText : pagePalette.textSecondary}
          />
        )}
        <Text
          style={[
            styles.primaryButtonText,
            { color: canParse ? activePillText : pagePalette.textSecondary },
          ]}
        >
          {isParsing ? 'Разбираем выписку...' : 'Распознать выписку'}
        </Text>
      </TouchableOpacity>

      {isParsing ? (
        <>
          <Text style={[styles.parsingHint, { color: pagePalette.textSecondary }]}>
            Извлекаем операции, подбираем категории и проверяем дубликаты. Это может занять до минуты.
          </Text>
          <StatementParsingSkeleton />
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  blockCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  sectionCaption: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 6,
    marginBottom: 8,
  },
  sectionHelperText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 12,
    lineHeight: 16,
    marginLeft: 6,
    marginRight: 6,
    marginTop: 7,
    marginBottom: 18,
  },
  uploadCardSpacing: {
    marginBottom: 0,
  },
  uploadAccountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  uploadAccountTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  uploadAccountName: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  uploadAccountMeta: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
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
    fontWeight: '600',
    letterSpacing: -0.31,
    textAlign: 'center',
  },
  uploadFileSubtitle: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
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
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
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
    fontSize: 15,
    fontWeight: '600',
  },
  selectedFileMeta: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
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
  primaryButton: {
    marginTop: 4,
    marginBottom: 12,
    height: 54,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonText: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.31,
  },
  parsingHint: {
    fontFamily: APP_FONT_FAMILY,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 12,
  },
});

