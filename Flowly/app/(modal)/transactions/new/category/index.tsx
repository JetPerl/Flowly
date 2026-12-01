import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Stack, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  DeviceEventEmitter,
  FlatList,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import CategoryIcon from '../../../../../src/components/CategoryIcon';
import { useTransactionDraft } from '../../../../../src/context/_TransactionDraftContext';
import { apiRequest } from '../../../../../src/api/client';
import { useThemeColors } from '../../../../../src/theme/useThemeColors';

type CategoryItem = {
  id: number;
  name: string;
  color?: string | null;
  icon?: string | null;
  parentName?: string | null;
  isChild?: boolean;
};

type CategoryDto = {
  id: number;
  name: string;
  type?: 'INCOME' | 'EXPENSE';
  icon?: string | null;
  color?: string | null;
};

const DEFAULT_ACCENT = '#2BAF8C';

let cachedIncomeCategories: CategoryItem[] | null = null;
let cachedExpenseCategories: CategoryItem[] | null = null;

export default function TransactionCategoryScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams();
  const colors = useThemeColors();
  const { draft, setCategory } = useTransactionDraft();

  const pickEvent = typeof params.pickEvent === 'string' ? params.pickEvent : undefined;
  const paramType =
    params.type === 'income' || params.type === 'expense' ? params.type : undefined;
  const paramSelectedId =
    typeof params.selectedId === 'string' && params.selectedId
      ? Number(params.selectedId)
      : null;

  const categoryType: 'income' | 'expense' =
    paramType ?? (draft.type === 'income' ? 'income' : 'expense');
  const isIncome = categoryType === 'income';

  const initialCached = isIncome ? cachedIncomeCategories : cachedExpenseCategories;
  const [incomeCategories, setIncomeCategories] = useState<CategoryItem[]>(
    () => cachedIncomeCategories ?? [],
  );
  const [expenseCategories, setExpenseCategories] = useState<CategoryItem[]>(
    () => cachedExpenseCategories ?? [],
  );
  const [loading, setLoading] = useState(!initialCached);
  const [search, setSearch] = useState('');

  const accentColor = colors.income || DEFAULT_ACCENT;
  const activeSelectedId = pickEvent ? paramSelectedId : draft.category?.id ?? null;

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        if (paramType === 'income') {
          const incomeData = await apiRequest<CategoryDto[]>('/categories?type=INCOME').catch(
            () => [],
          );
          if (active && Array.isArray(incomeData)) {
            const mapped = incomeData.map(c => ({
              id: c.id,
              name: c.name,
              color: c.color,
              icon: c.icon,
            }));
            cachedIncomeCategories = mapped;
            setIncomeCategories(mapped);
          }
          return;
        }

        if (paramType === 'expense') {
          const expenseData = await apiRequest<CategoryDto[]>('/categories?type=EXPENSE').catch(
            () => [],
          );
          if (active && Array.isArray(expenseData)) {
            const mapped = expenseData.map(c => ({
              id: c.id,
              name: c.name,
              color: c.color,
              icon: c.icon,
            }));
            cachedExpenseCategories = mapped;
            setExpenseCategories(mapped);
          }
          return;
        }

        const [incomeData, expenseData] = await Promise.all([
          apiRequest<CategoryDto[]>('/categories?type=INCOME').catch(() => []),
          apiRequest<CategoryDto[]>('/categories?type=EXPENSE').catch(() => []),
        ]);

        if (active && Array.isArray(incomeData)) {
          const mapped = incomeData.map(c => ({
            id: c.id,
            name: c.name,
            color: c.color,
            icon: c.icon,
          }));
          cachedIncomeCategories = mapped;
          setIncomeCategories(mapped);
        }

        if (active && Array.isArray(expenseData)) {
          const mapped = expenseData.map(c => ({
            id: c.id,
            name: c.name,
            color: c.color,
            icon: c.icon,
          }));
          cachedExpenseCategories = mapped;
          setExpenseCategories(mapped);
        }
      } catch (e) {
        console.warn('Load categories error', e);
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [paramType]);

  const normalizedSearch = search.trim().toLowerCase();

  const visibleCategories = useMemo(() => {
    const source = isIncome ? incomeCategories : expenseCategories;
    if (!normalizedSearch) return source;
    return source.filter(cat => cat.name.toLowerCase().includes(normalizedSearch));
  }, [expenseCategories, incomeCategories, isIncome, normalizedSearch]);

  useEffect(() => {
    navigation.setOptions({
      headerTintColor: colors.textMain,
      headerTitleStyle: { color: colors.textMain },
      headerSearchBarOptions: {
        placeholder: 'Поиск',
        placement: 'stacked',
        hideWhenScrolling: false,
        textColor: colors.textMain,
        headerIconColor: colors.textSecondary,
        hintTextColor: colors.textSecondary,
        onChangeText: ({ nativeEvent }: any) => setSearch(nativeEvent.text),
        onCancelButtonPress: () => setSearch(''),
      },
    });
  }, [navigation, colors.textMain, colors.textSecondary]);

  const handleSelect = useCallback(
    (cat: CategoryItem) => {
      if (pickEvent) {
        router.back();
        requestAnimationFrame(() => {
          DeviceEventEmitter.emit(pickEvent, {
            id: cat.id,
            name: cat.name,
            icon: cat.icon,
            color: cat.color,
            parentName: cat.parentName,
          });
        });
        return;
      }
      setCategory({
        id: cat.id,
        name: cat.name,
        icon: cat.icon,
        color: cat.color,
        parentName: cat.parentName,
      });
      router.back();
    },
    [pickEvent, router, setCategory],
  );

  const keyExtractor = useCallback((item: CategoryItem) => String(item.id), []);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<CategoryItem>) => {
      const selected = activeSelectedId === item.id;
      return (
        <TouchableOpacity
          style={[
            styles.sheetItem,
            item.isChild && styles.childItem,
            { borderBottomColor: colors.divider },
          ]}
          activeOpacity={0.7}
          onPress={() => handleSelect(item)}
        >
          <View style={styles.sheetItemLeft}>
            <CategoryIcon
              name={item.icon || 'wallet'}
              color={item.color || colors.iconPrimary}
              backgroundColor="transparent"
              size={item.isChild ? 28 : 30}
            />
            <Text style={[styles.sheetItemText, { color: colors.textMain }]}>
              {item.name}
            </Text>
          </View>
          {selected ? (
            <Ionicons name="checkmark-circle" size={24} color={accentColor} />
          ) : null}
        </TouchableOpacity>
      );
    },
    [accentColor, activeSelectedId, colors.divider, colors.iconPrimary, colors.textMain, handleSelect],
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.baseSurface }]}>
      <StatusBar barStyle={colors.isDark ? 'light-content' : 'dark-content'} />
      <Stack.Screen
        options={{
          title: 'Категория',
          presentation: 'modal',
        }}
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={accentColor} />
        </View>
      ) : (
        <FlatList
          data={visibleCategories}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.listContent}
          initialNumToRender={16}
          maxToRenderPerBatch={14}
          windowSize={7}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  listContent: {
    paddingTop: 10,
    paddingBottom: 20,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sheetItemText: {
    fontSize: 17,
  },
  childItem: {
    paddingLeft: 54,
  },
});