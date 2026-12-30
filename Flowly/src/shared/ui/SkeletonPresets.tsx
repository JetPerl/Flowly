import React from 'react';
import {
  StyleSheet,
  useWindowDimensions,
  View,
  type DimensionValue,
} from 'react-native';
import { SurfaceCard } from '@/components/SurfaceCard';
import {
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  usePagePalette,
  useThemeColors,
} from '@/shared/theme';
import { Skeleton, SkeletonGroup } from './Skeleton';

const PICKER_TITLE_WIDTHS: DimensionValue[] = [
  '54%',
  '44%',
  '62%',
  '48%',
  '58%',
  '42%',
  '52%',
];

const OPERATION_TITLE_WIDTHS: DimensionValue[] = ['52%', '42%', '58%', '46%'];
const OPERATION_META_WIDTHS: DimensionValue[] = ['68%', '56%', '72%', '60%'];

export interface OperationRowSkeletonProps {
  showDivider?: boolean;
  dividerColor?: string;
  horizontalPadding?: number;
  variantIndex?: number;
}

export function OperationRowSkeleton({
  showDivider = false,
  dividerColor,
  horizontalPadding = 16,
  variantIndex = 0,
}: OperationRowSkeletonProps) {
  const colors = useThemeColors();
  const titleWidth =
    OPERATION_TITLE_WIDTHS[variantIndex % OPERATION_TITLE_WIDTHS.length];
  const metaWidth =
    OPERATION_META_WIDTHS[variantIndex % OPERATION_META_WIDTHS.length];

  return (
    <View>
      <View
        style={[
          styles.opRow,
          { paddingHorizontal: horizontalPadding },
        ]}
      >
        <Skeleton height={44} circle />
        <View style={styles.opMiddle}>
          <Skeleton width={titleWidth} height={16} borderRadius={6} />
          <Skeleton width={metaWidth} height={13} borderRadius={5} />
        </View>
        <Skeleton width={68} height={16} borderRadius={6} />
      </View>
      {showDivider ? (
        <View
          style={[
            styles.opDivider,
            { backgroundColor: dividerColor ?? colors.divider },
          ]}
        />
      ) : null}
    </View>
  );
}

export function MainScreenHeroSkeleton() {
  const { height: windowHeight } = useWindowDimensions();
  const heroHeight = Math.round(
    Math.min(340, Math.max(250, windowHeight * 0.36)),
  );

  return (
    <SkeletonGroup tone="hero" style={[styles.heroWrap, { height: heroHeight }]}>
      <Skeleton width={116} height={18} borderRadius={9} />
      <Skeleton
        width={196}
        height={44}
        borderRadius={12}
        style={styles.heroBalanceGap}
      />
      <View style={styles.heroStatsRow}>
        <View style={styles.heroStatItem}>
          <Skeleton height={24} circle />
          <Skeleton width={56} height={14} borderRadius={7} />
        </View>
        <Skeleton width={4} height={4} circle />
        <View style={styles.heroStatItem}>
          <Skeleton height={24} circle />
          <Skeleton width={56} height={14} borderRadius={7} />
        </View>
      </View>
      <View style={styles.heroPillWrap}>
        <Skeleton width={84} height={36} borderRadius={18} />
      </View>
    </SkeletonGroup>
  );
}

export interface MainScreenOperationsSkeletonProps {
  count?: number;
}

export function MainScreenOperationsSkeleton({
  count = 4,
}: MainScreenOperationsSkeletonProps) {
  const colors = useThemeColors();
  return (
    <SkeletonGroup tone="surface">
      {Array.from({ length: count }).map((_, idx) => (
        <OperationRowSkeleton
          key={idx}
          variantIndex={idx}
          showDivider={idx < count - 1}
          dividerColor={colors.divider}
        />
      ))}
    </SkeletonGroup>
  );
}

export function MainScreenChartSkeleton() {
  return (
    <SurfaceCard style={styles.cardSpacing} contentStyle={styles.chartCard}>
      <SkeletonGroup tone="surface">
        <View style={styles.chartHeaderRow}>
          <View>
            <Skeleton width={116} height={14} borderRadius={6} />
            <Skeleton
              width={132}
              height={22}
              borderRadius={7}
              style={styles.chartSubGap}
            />
          </View>
          <View style={styles.chartHeaderRight}>
            <Skeleton width={40} height={14} borderRadius={6} />
            <Skeleton
              width={92}
              height={24}
              borderRadius={7}
              style={styles.chartSubGap}
            />
          </View>
        </View>
        <Skeleton
          width="100%"
          height={192}
          borderRadius={14}
        />
        <View style={styles.chartAxisRow}>
          {Array.from({ length: 7 }).map((_, idx) => (
            <Skeleton key={idx} width={18} height={10} borderRadius={4} />
          ))}
        </View>
      </SkeletonGroup>
    </SurfaceCard>
  );
}

export function MainScreenAccountGroupsSkeleton() {
  const colors = useThemeColors();
  const dividerColor = colors.isDark
    ? 'rgba(255, 255, 255, 0.08)'
    : colors.divider;

  return (
    <SurfaceCard contentStyle={styles.groupsCard}>
      <SkeletonGroup tone="surface">
        <Skeleton width={118} height={14} borderRadius={6} />
        <Skeleton
          width={164}
          height={30}
          borderRadius={8}
          style={styles.groupsTotalGap}
        />
        <View
          style={[styles.groupsList, { borderTopColor: dividerColor }]}
        >
          {[0, 1].map(idx => (
            <View key={idx} style={styles.groupRow}>
              <Skeleton height={40} circle />
              <View style={styles.groupMeta}>
                <Skeleton
                  width={idx === 0 ? 110 : 94}
                  height={15}
                  borderRadius={6}
                />
                <Skeleton
                  width={idx === 0 ? 82 : 68}
                  height={12}
                  borderRadius={5}
                />
              </View>
              <Skeleton width={76} height={16} borderRadius={6} />
            </View>
          ))}
        </View>
      </SkeletonGroup>
    </SurfaceCard>
  );
}

export interface OperationsListSkeletonProps {
  groups?: number;
  rowsPerGroup?: number;
}

export function OperationsListSkeleton({
  groups = 2,
  rowsPerGroup = 4,
}: OperationsListSkeletonProps) {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();

  return (
    <SkeletonGroup tone="surface" style={styles.opsListWrap}>
      {Array.from({ length: groups }).map((_, groupIdx) => (
        <View
          key={groupIdx}
          style={groupIdx > 0 ? styles.opsGroupSpacing : undefined}
        >
          <View style={styles.opsSectionHeader}>
            <Skeleton
              width={groupIdx === 0 ? 132 : 112}
              height={14}
              borderRadius={6}
            />
            <Skeleton width={68} height={14} borderRadius={6} />
          </View>
          <View
            style={[
              styles.blockCard,
              {
                backgroundColor: pagePalette.block,
                borderColor: pagePalette.blockBorder,
              },
            ]}
          >
            {Array.from({ length: rowsPerGroup }).map((__, rowIdx) => (
              <OperationRowSkeleton
                key={rowIdx}
                variantIndex={groupIdx * rowsPerGroup + rowIdx}
                showDivider={rowIdx < rowsPerGroup - 1}
                dividerColor={colors.divider}
              />
            ))}
          </View>
        </View>
      ))}
    </SkeletonGroup>
  );
}

export function OperationsListFooterSkeleton() {
  const pagePalette = usePagePalette();
  return (
    <SkeletonGroup tone="surface" style={styles.opsFooterWrap}>
      <View
        style={[
          styles.blockCard,
          {
            backgroundColor: pagePalette.block,
            borderColor: pagePalette.blockBorder,
          },
        ]}
      >
        <OperationRowSkeleton variantIndex={1} />
      </View>
    </SkeletonGroup>
  );
}

export interface PickerListSkeletonProps {
  rows?: number;
  showSubtitle?: boolean;
  showTrailing?: boolean;
  showSegment?: boolean;
}

export function PickerListSkeleton({
  rows = 6,
  showSubtitle = true,
  showTrailing = false,
  showSegment = false,
}: PickerListSkeletonProps) {
  const colors = useThemeColors();
  const modalPalette = useModalPalette();

  return (
    <SkeletonGroup tone="modal">
      {showSegment ? (
        <Skeleton
          width="100%"
          height={34}
          borderRadius={10}
          style={styles.segmentGap}
        />
      ) : null}
      <View
        style={[
          styles.blockCard,
          {
            backgroundColor: modalPalette.block,
            borderColor: modalPalette.blockBorder,
          },
        ]}
      >
        {Array.from({ length: rows }).map((_, idx) => (
          <View key={idx}>
            <View style={styles.pickerRow}>
              <Skeleton height={36} circle />
              <View style={styles.pickerMiddle}>
                <Skeleton
                  width={PICKER_TITLE_WIDTHS[idx % PICKER_TITLE_WIDTHS.length]}
                  height={15}
                  borderRadius={6}
                />
                {showSubtitle ? (
                  <Skeleton width="35%" height={12} borderRadius={5} />
                ) : null}
              </View>
              {showTrailing ? (
                <Skeleton width={64} height={15} borderRadius={6} />
              ) : null}
            </View>
            {idx < rows - 1 ? (
              <View
                style={[
                  styles.pickerDivider,
                  { backgroundColor: colors.divider },
                ]}
              />
            ) : null}
          </View>
        ))}
      </View>
    </SkeletonGroup>
  );
}

export interface CrudFormSkeletonProps {
  variant: 'account' | 'category' | 'tag';
  topPadding?: number;
}

export function CrudFormSkeleton({
  variant,
  topPadding = 0,
}: CrudFormSkeletonProps) {
  const colors = useThemeColors();
  const modalPalette = useModalPalette();

  if (variant === 'account') {
    return (
      <View>
        <SkeletonGroup
          tone="hero"
          style={[
            styles.accountHeroSkeleton,
            { paddingTop: topPadding + 16 },
          ]}
        >
          <Skeleton width={160} height={26} borderRadius={9} />
          <View style={styles.accountHeroActions}>
            <Skeleton height={44} circle />
            <Skeleton height={44} circle />
          </View>
        </SkeletonGroup>

        <SkeletonGroup tone="modal" style={styles.accountFormBody}>
          <View
            style={[
              styles.blockCard,
              {
                backgroundColor: modalPalette.block,
                borderColor: modalPalette.blockBorder,
              },
            ]}
          >
            {[0, 1].map(idx => (
              <View key={idx}>
                <View style={styles.formFieldRow}>
                  <Skeleton
                    width={idx === 0 ? '48%' : '36%'}
                    height={15}
                    borderRadius={6}
                  />
                </View>
                {idx === 0 ? (
                  <View
                    style={[
                      styles.formDivider,
                      { backgroundColor: colors.divider },
                    ]}
                  />
                ) : null}
              </View>
            ))}
          </View>

          <View
            style={[
              styles.blockCard,
              styles.formCardGap,
              {
                backgroundColor: modalPalette.block,
                borderColor: modalPalette.blockBorder,
              },
            ]}
          >
            {[0, 1, 2].map(idx => (
              <View key={idx}>
                <View style={styles.formFieldRow}>
                  <Skeleton
                    width={idx === 0 ? '42%' : idx === 1 ? '54%' : '38%'}
                    height={15}
                    borderRadius={6}
                  />
                  <Skeleton width={56} height={14} borderRadius={6} />
                </View>
                {idx < 2 ? (
                  <View
                    style={[
                      styles.formDivider,
                      { backgroundColor: colors.divider },
                    ]}
                  />
                ) : null}
              </View>
            ))}
          </View>
        </SkeletonGroup>
      </View>
    );
  }

  return (
    <SkeletonGroup tone="modal">
      {variant === 'category' ? (
        <Skeleton
          width="100%"
          height={34}
          borderRadius={10}
          style={styles.segmentGap}
        />
      ) : null}

      <Skeleton
        width={84}
        height={12}
        borderRadius={5}
        style={styles.captionGap}
      />
      <View
        style={[
          styles.blockCard,
          styles.formFieldSingle,
          {
            backgroundColor: modalPalette.block,
            borderColor: modalPalette.blockBorder,
          },
        ]}
      >
        <Skeleton width="52%" height={16} borderRadius={6} />
      </View>

      <Skeleton
        width={96}
        height={12}
        borderRadius={5}
        style={[styles.captionGap, styles.sectionGap]}
      />
      <View
        style={[
          styles.blockCard,
          styles.appearanceCard,
          {
            backgroundColor: modalPalette.block,
            borderColor: modalPalette.blockBorder,
          },
        ]}
      >
        <Skeleton height={44} circle />
        <View style={styles.pickerMiddle}>
          <Skeleton width="46%" height={15} borderRadius={6} />
          <Skeleton width="34%" height={12} borderRadius={5} />
        </View>
      </View>

      {variant === 'category' ? (
        <View
          style={[
            styles.blockCard,
            styles.formFieldSingle,
            styles.sectionGap,
            {
              backgroundColor: modalPalette.block,
              borderColor: modalPalette.blockBorder,
            },
          ]}
        >
          <Skeleton width="44%" height={15} borderRadius={6} />
          <Skeleton width={20} height={15} borderRadius={5} />
        </View>
      ) : null}
    </SkeletonGroup>
  );
}

export interface ConverterRowsSkeletonProps {
  count?: number;
}

export function ConverterRowsSkeleton({
  count = 4,
}: ConverterRowsSkeletonProps) {
  return (
    <SkeletonGroup tone="surface">
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.converterRow}>
          <Skeleton height={40} circle />
          <View style={styles.converterMeta}>
            <Skeleton
              width={idx % 2 === 0 ? 118 : 102}
              height={15}
              borderRadius={6}
            />
            <Skeleton width={38} height={12} borderRadius={5} />
          </View>
          <Skeleton width={68} height={20} borderRadius={6} />
        </View>
      ))}
    </SkeletonGroup>
  );
}

export function StatementImportInitSkeleton() {
  const pagePalette = usePagePalette();

  return (
    <SkeletonGroup tone="surface">
      <Skeleton
        width={124}
        height={13}
        borderRadius={6}
        style={styles.captionGap}
      />
      <View
        style={[
          styles.blockCard,
          styles.statementAccountCard,
          {
            backgroundColor: pagePalette.block,
            borderColor: pagePalette.blockBorder,
          },
        ]}
      >
        <Skeleton height={40} circle />
        <View style={styles.pickerMiddle}>
          <Skeleton width="48%" height={15} borderRadius={6} />
          <Skeleton width="62%" height={12} borderRadius={5} />
        </View>
      </View>
      <Skeleton
        width={210}
        height={11}
        borderRadius={5}
        style={styles.statementHelperGap}
      />

      <Skeleton
        width={78}
        height={13}
        borderRadius={6}
        style={[styles.captionGap, styles.sectionGap]}
      />
      <View
        style={[
          styles.blockCard,
          styles.statementDropzone,
          {
            backgroundColor: pagePalette.block,
            borderColor: pagePalette.blockBorder,
          },
        ]}
      >
        <Skeleton height={44} circle />
        <Skeleton width={164} height={15} borderRadius={6} />
        <Skeleton width={212} height={12} borderRadius={5} />
        <View style={styles.statementChipsRow}>
          {[0, 1, 2, 3].map(idx => (
            <Skeleton key={idx} width={44} height={22} borderRadius={8} />
          ))}
        </View>
      </View>

      <Skeleton
        width="100%"
        height={52}
        borderRadius={18}
        style={styles.statementButtonGap}
      />
    </SkeletonGroup>
  );
}

export function StatementParsingSkeleton() {
  const colors = useThemeColors();
  const pagePalette = usePagePalette();

  return (
    <SkeletonGroup tone="surface">
      <View
        style={[
          styles.blockCard,
          styles.parsingCard,
          {
            backgroundColor: pagePalette.block,
            borderColor: pagePalette.blockBorder,
          },
        ]}
      >
        <View style={styles.parsingHeader}>
          <Skeleton width={140} height={13} borderRadius={6} />
        </View>
        {[0, 1, 2].map(idx => (
          <OperationRowSkeleton
            key={idx}
            variantIndex={idx}
            showDivider={idx < 2}
            dividerColor={colors.divider}
          />
        ))}
      </View>
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  heroWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingBottom: 48,
    position: 'relative',
  },
  heroBalanceGap: {
    marginTop: 5,
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
    height: 24,
  },
  heroStatItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroPillWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
  },
  cardSpacing: {
    marginBottom: 14,
  },
  opRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
  },
  opMiddle: {
    flex: 1,
    gap: 6,
  },
  opDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 74,
    marginRight: 16,
  },
  chartCard: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 20,
  },
  chartHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
  },
  chartHeaderRight: {
    alignItems: 'flex-end',
  },
  chartSubGap: {
    marginTop: 6,
  },
  chartAxisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  groupsCard: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  groupsTotalGap: {
    marginTop: 6,
  },
  groupsList: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 2,
  },
  groupMeta: {
    flex: 1,
    gap: 6,
  },
  opsListWrap: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingTop: 4,
  },
  opsGroupSpacing: {
    marginTop: 18,
  },
  opsSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    marginBottom: 8,
  },
  opsFooterWrap: {
    marginHorizontal: SCREEN_HORIZONTAL_PADDING,
    marginVertical: 8,
  },
  blockCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  segmentGap: {
    marginBottom: 14,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  pickerMiddle: {
    flex: 1,
    gap: 7,
  },
  pickerDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 64,
    marginRight: 16,
  },
  accountHeroSkeleton: {
    alignItems: 'center',
    paddingBottom: 24,
    gap: 16,
  },
  accountHeroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  accountFormBody: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
  },
  formCardGap: {
    marginTop: 14,
  },
  formFieldRow: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  formDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  captionGap: {
    marginLeft: 12,
    marginBottom: 8,
  },
  sectionGap: {
    marginTop: 18,
  },
  formFieldSingle: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  appearanceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  converterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  converterMeta: {
    flex: 1,
    gap: 6,
  },
  statementAccountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  statementHelperGap: {
    marginLeft: 12,
    marginTop: 8,
  },
  statementDropzone: {
    height: 168,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  statementChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  statementButtonGap: {
    marginTop: 18,
  },
  parsingCard: {
    marginTop: 14,
    paddingBottom: 4,
  },
  parsingHeader: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
});

