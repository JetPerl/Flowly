import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import CategoryIcon from '@/components/CategoryIcon';
import {
  findCategoryInTree,
  flattenCategoryTree,
  getCategorySubtreeHeight,
  MAX_CATEGORY_DEPTH,
  type FlattenedCategoryNode,
} from '@/components/crud/entityConstants';
import { useCategoriesListQuery } from '@/entities/category/queries';
import { usePickerSessionStore } from '@/features/pickers';
import { MODAL_TYPOGRAPHY, useModalPalette, useThemeColors } from '@/shared/theme';
import { createModalHeaderButtons } from '@/shared/ui';
import type { EditableCategoryType } from '@/types/category';

type ParentOptionRow =
  | { kind: 'none' }
  | { kind: 'category'; node: FlattenedCategoryNode };

export default function ParentCategoryPickerModal() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();

  const sessionId =
    typeof params.sessionId === 'string' ? params.sessionId : undefined;
  const categoryType: EditableCategoryType =
    params.type === 'INCOME' ? 'INCOME' : 'EXPENSE';
  const selectedParentId =
    typeof params.selectedParentId === 'string' && params.selectedParentId.trim()
      ? Number(params.selectedParentId)
      : null;
  const excludeCategoryId =
    typeof params.excludeCategoryId === 'string' && params.excludeCategoryId.trim()
      ? Number(params.excludeCategoryId)
      : null;
  const allowNone = params.allowNone !== '0';

  const resolveParentCategoryPicker = usePickerSessionStore(
    s => s.resolveParentCategoryPicker,
  );
  const cancelParentCategoryPicker = usePickerSessionStore(
    s => s.cancelParentCategoryPicker,
  );

  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!sessionId) return;
    return () => {
      cancelParentCategoryPicker(sessionId);
    };
  }, [cancelParentCategoryPicker, sessionId]);

  const categoriesQuery = useCategoriesListQuery({
    type: categoryType,
    asTree: true,
    includeHidden: false,
  });

  useEffect(() => {
    navigation.setOptions({
      headerSearchBarOptions: {
        placeholder: 'Поиск',
        placement: 'stacked',
        hideWhenScrolling: false,
        textColor: colors.textMain,
        headerIconColor: colors.textSecondary,
        hintTextColor: colors.textSecondary,
        onChangeText: ({ nativeEvent }: { nativeEvent: { text: string } }) =>
          setSearch((nativeEvent.text ?? '').toString()),
        onCancelButtonPress: () => setSearch(''),
      },
    });
  }, [colors.textMain, colors.textSecondary, navigation]);

  const rows = useMemo<ParentOptionRow[]>(() => {
    const tree = Array.isArray(categoriesQuery.data) ? categoriesQuery.data : [];
    const currentNode =
      excludeCategoryId !== null && Number.isFinite(excludeCategoryId)
        ? findCategoryInTree(tree, excludeCategoryId)
        : null;
    const subtreeHeight = currentNode ? getCategorySubtreeHeight(currentNode) : 1;
    // Parent at depth `d` has root-depth `d + 1`; require `d + 1 + subtreeHeight <= MAX_CATEGORY_DEPTH`
    const maxParentDepthExclusive = Math.max(0, MAX_CATEGORY_DEPTH - subtreeHeight);

    const flat = flattenCategoryTree(tree, {
      searchQuery: search,
      excludeSubtreeId:
        excludeCategoryId !== null && Number.isFinite(excludeCategoryId)
          ? excludeCategoryId
          : null,
      maxAllowedDepth: maxParentDepthExclusive,
    });

    const list: ParentOptionRow[] = [];
    if (allowNone && !search.trim()) {
      list.push({ kind: 'none' });
    }
    flat.forEach(node => list.push({ kind: 'category', node }));
    return list;
  }, [allowNone, categoriesQuery.data, excludeCategoryId, search]);

  const handleSelectNone = useCallback(() => {
    if (sessionId) {
      resolveParentCategoryPicker(sessionId, null);
    }
    router.back();
  }, [resolveParentCategoryPicker, router, sessionId]);

  const handleSelectParent = useCallback(
    (node: FlattenedCategoryNode) => {
      if (sessionId) {
        resolveParentCategoryPicker(sessionId, {
          id: node.category.id,
          name: node.category.name,
          icon: node.category.icon,
          color: node.category.color,
        });
      }
      router.back();
    },
    [resolveParentCategoryPicker, router, sessionId],
  );

  const headerButtons = useMemo(
    () =>
      createModalHeaderButtons({
        tintColor: colors.textMain,
        onClose: () => router.back(),
      }),
    [colors.textMain, router],
  );

  const modalBg = modalPalette.background;
  const selectedRowBg = modalPalette.selectedRow;

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<ParentOptionRow>) => {
      if (item.kind === 'none') {
        const selected = selectedParentId === null;
        return (
          <View
            style={
              selected
                ? [styles.selectedRowWrap, styles.selectedNoneRowWrap, { backgroundColor: selectedRowBg }]
                : styles.noneRowWrap
            }
          >
            <TouchableOpacity
              style={[
                styles.row,
                selected
                  ? styles.selectedRow
                  : { borderBottomColor: colors.divider },
              ]}
              activeOpacity={0.7}
              onPress={handleSelectNone}
            >
              <View style={styles.rowLeft}>
                <View style={styles.iconBadgeHost}>
                  <View
                    style={[
                      styles.dashedCircle,
                      { borderColor: modalPalette.textSecondary },
                    ]}
                  />
                  {selected ? (
                    <View style={[styles.selectedBadgeRing, { backgroundColor: modalBg }]}>
                      <View style={[styles.selectedBadgeInner, { backgroundColor: modalPalette.textPrimary }]}>
                        <FontAwesome6 name="check" size={8.5} color={modalBg} />
                      </View>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.rowTitle, { color: modalPalette.textPrimary }]}>
                  Нет
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        );
      }

      const { category, depth } = item.node;
      const selected = selectedParentId === category.id;
      const indentLeft = depth === 0 ? 18 : 60 + (depth - 1) * 26;
      return (
        <View
          style={
            selected
              ? [
                  styles.selectedRowWrap,
                  {
                    marginLeft: Math.max(8, indentLeft - 10),
                    backgroundColor: selectedRowBg,
                  },
                ]
              : [styles.rowWrap, { paddingLeft: indentLeft }]
          }
        >
          <TouchableOpacity
            style={[
              styles.row,
              selected
                ? styles.selectedRow
                : { borderBottomColor: colors.divider },
            ]}
            activeOpacity={0.7}
            onPress={() => handleSelectParent(item.node)}
          >
            <View style={styles.rowLeft}>
              <View style={styles.iconBadgeHost}>
                <CategoryIcon
                  name={category.icon || 'other-1'}
                  color={category.color || colors.iconPrimary}
                  backgroundColor="transparent"
                  size={30}
                />
                {selected ? (
                  <View style={[styles.selectedBadgeRing, { backgroundColor: modalBg }]}>
                    <View style={[styles.selectedBadgeInner, { backgroundColor: modalPalette.textPrimary }]}>
                      <FontAwesome6 name="check" size={8.5} color={modalBg} />
                    </View>
                  </View>
                ) : null}
              </View>
              <Text
                style={[styles.rowTitle, { color: modalPalette.textPrimary }]}
                numberOfLines={1}
              >
                {category.name}
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      );
    },
    [
      colors.divider,
      colors.iconPrimary,
      handleSelectNone,
      handleSelectParent,
      modalBg,
      modalPalette.textPrimary,
      modalPalette.textSecondary,
      selectedParentId,
      selectedRowBg,
    ],
  );

  return (
    <View style={[styles.container, { backgroundColor: modalBg }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Родительская категория',
          headerShown: true,
          headerTransparent: true,
          headerShadowVisible: false,
          headerTintColor: modalPalette.textPrimary,
          headerTitleStyle: {
            ...MODAL_TYPOGRAPHY.headerTitle,
            color: modalPalette.textPrimary,
          },
          ...headerButtons,
        }}
      />

      {categoriesQuery.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={modalPalette.textSecondary} />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={item =>
            item.kind === 'none' ? 'none' : `parent-${item.node.category.id}`
          }
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Text style={[styles.emptyText, { color: modalPalette.textSecondary }]}>
                Подходящие категории не найдены
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingTop: 8,
    paddingBottom: 28,
  },
  noneRowWrap: {
    paddingLeft: 18,
    paddingRight: 18,
  },
  rowWrap: {
    paddingRight: 18,
  },
  selectedNoneRowWrap: {
    marginLeft: 8,
  },
  selectedRowWrap: {
    marginRight: 8,
    paddingLeft: 10,
    paddingRight: 10,
    borderRadius: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  selectedRow: {
    borderBottomWidth: 0,
  },
  rowLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginRight: 10,
  },
  iconBadgeHost: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedBadgeRing: {
    position: 'absolute',
    right: -3,
    bottom: -2,
    width: 17,
    height: 17,
    borderRadius: 8.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedBadgeInner: {
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    flex: 1,
    ...MODAL_TYPOGRAPHY.rowTitle,
  },
  dashedCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    marginHorizontal: 2,
  },
  emptyWrap: {
    paddingHorizontal: 20,
    paddingVertical: 24,
    alignItems: 'center',
  },
  emptyText: {
    ...MODAL_TYPOGRAPHY.secondary,
  },
});

