import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
// @ts-ignore
import MapView, { Marker, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import Ionicons from '@expo/vector-icons/Ionicons';
import CrossIcon from '../../../../../assets/icons/menu/cross.svg';
import {
  formatAddressLabel,
  reverseGeocodeCoords,
  searchLocations,
  type LocationSearchResult,
} from '@/location/geocoding';
import {
  getCurrentLocation,
  requestLocationPermission,
  type ReverseGeocodeResult,
  type UserLocationEvent,
} from '@/location/locationService';
import { getIsOnline } from '@/core/offline';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
import {
  MODAL_TYPOGRAPHY,
  SCREEN_HORIZONTAL_PADDING,
  useModalPalette,
  useThemeColors,
} from '@/shared/theme';
import {
  SearchEmptyStateCard,
  createModalHeaderButtons,
  getModalSaveAccentColor,
} from '@/shared/ui';

const defaultRegion: Region = {
  latitude: 53.9023,
  longitude: 27.5619,
  latitudeDelta: 0.0922,
  longitudeDelta: 0.0421,
};

export default function TransactionLocationScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const modalPalette = useModalPalette();
  const accentColor = colors.income || '#2BAF8C';
  const { draft, setPlace } = useTransactionDraft();
  const [mapRegion, setMapRegion] = useState<Region>(defaultRegion);
  const [selectedLocation, setSelectedLocation] = useState<{ lat: number; lng: number } | null>(
    draft.placeLat && draft.placeLng
      ? { lat: draft.placeLat, lng: draft.placeLng }
      : null,
  );
  const [selectedAddress, setSelectedAddress] = useState<ReverseGeocodeResult | null>(null);
  const [locationSearch, setLocationSearch] = useState('');
  const [locationResults, setLocationResults] = useState<LocationSearchResult[]>([]);
  const [locationSearchLoading, setLocationSearchLoading] = useState(false);
  const [searchFeedback, setSearchFeedback] = useState<string | null>(null);
  const [locationPermissionGranted, setLocationPermissionGranted] = useState(false);
  const mapRef = useRef<MapView | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const reverseGeocodeReqIdRef = useRef(0);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      searchAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    requestLocationPermission()
      .then(granted => setLocationPermissionGranted(granted))
      .catch(err => console.warn('Location permission error', err));
  }, []);

  useEffect(() => {
    if (!locationPermissionGranted) return;
    getCurrentLocation()
      .then(coords => {
        if (!coords) return;
        setMapRegion({
          latitude: coords.lat,
          longitude: coords.lng,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05,
        });
        setSelectedLocation({ lat: coords.lat, lng: coords.lng });
        mapRef.current?.animateToRegion?.({
          latitude: coords.lat,
          longitude: coords.lng,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05,
        });
      })
      .catch(err => console.warn('Location error', err));
  }, [locationPermissionGranted]);

  const handleUserLocationChange = useCallback(
    (event: UserLocationEvent) => {
      const coord = event?.nativeEvent?.coordinate;
      if (!coord) return;

      setMapRegion(prev => ({
        latitude: coord.latitude,
        longitude: coord.longitude,
        latitudeDelta: prev.latitudeDelta,
        longitudeDelta: prev.longitudeDelta,
      }));
    },
    [],
  );

  const selectLocationResult = (item: LocationSearchResult) => {
    setSelectedLocation({ lat: item.lat, lng: item.lng });
    setSelectedAddress({
      title: item.title,
      subtitle: item.subtitle,
      fullLabel: formatAddressLabel(item.title, item.subtitle),
    });
    setLocationResults([]);
    setSearchFeedback(null);
    setLocationSearch(item.title);
    mapRef.current?.animateToRegion?.({
      latitude: item.lat,
      longitude: item.lng,
      latitudeDelta: 0.02,
      longitudeDelta: 0.02,
    });
  };

  const canSave = Boolean(selectedLocation || locationSearch.trim());

  const handleSave = useCallback(() => {
    const manualQuery = locationSearch.trim();
    if (selectedAddress && selectedLocation) {
      setPlace(
        formatAddressLabel(selectedAddress.title, selectedAddress.subtitle),
        selectedLocation.lat,
        selectedLocation.lng,
      );
    } else if (selectedLocation) {
      setPlace(manualQuery || 'Выбранная точка', selectedLocation.lat, selectedLocation.lng);
    } else if (manualQuery) {
      setPlace(manualQuery, null, null);
    }
    router.back();
  }, [locationSearch, router, selectedAddress, selectedLocation, setPlace]);

  const handleSearch = useCallback(
    async (query: string) => {
      const normalized = query.trim();
      searchAbortRef.current?.abort();
      searchAbortRef.current = null;

      if (!normalized) {
        setLocationResults([]);
        setSearchFeedback(null);
        setLocationSearchLoading(false);
        return;
      }
      if (!getIsOnline()) {
        setLocationResults([]);
        setSearchFeedback('Поиск недоступен без интернета');
        setLocationSearchLoading(false);
        return;
      }

      const controller = new AbortController();
      searchAbortRef.current = controller;
      setSearchFeedback(null);
      setLocationSearchLoading(true);
      try {
        const results = await searchLocations(normalized, mapRegion, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setLocationResults(results);
        setSearchFeedback(results.length === 0 ? 'Ничего не найдено' : null);
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setLocationResults([]);
        setSearchFeedback('Не удалось выполнить поиск');
      } finally {
        if (searchAbortRef.current === controller) {
          searchAbortRef.current = null;
          setLocationSearchLoading(false);
        }
      }
    },
    [mapRegion],
  );

  return (
    <View style={[styles.container, { backgroundColor: modalPalette.background }]}>
      <Stack.Screen
        options={{
          title: 'Место',
          headerTintColor: modalPalette.textPrimary,
          headerTitleStyle: {
            ...MODAL_TYPOGRAPHY.headerTitle,
            color: modalPalette.textPrimary,
          },
          ...createModalHeaderButtons({
            tintColor: modalPalette.textPrimary,
            onClose: () => router.back(),
            onSave: handleSave,
            saveDisabled: !canSave,
            saveAccentColor: getModalSaveAccentColor(colors.isDark),
          }),
        }}
      />

      <View
        style={[
          styles.searchWrapper,
          {
            borderColor: modalPalette.blockBorder,
            backgroundColor: modalPalette.block,
          },
        ]}
      >
        <Ionicons
          name="search"
          size={18}
          color={modalPalette.textSecondary}
          style={styles.searchIcon}
        />
        <TextInput
          style={[styles.searchInput, { color: modalPalette.textPrimary }]}
          placeholder="Выберите место или адрес"
          placeholderTextColor={modalPalette.textSecondary}
          value={locationSearch}
          onChangeText={text => {
            setLocationSearch(text);
            setLocationResults([]);
            setSearchFeedback(null);
          }}
          onSubmitEditing={e => handleSearch(e.nativeEvent.text)}
          returnKeyType="search"
        />
        {locationSearchLoading ? (
          <ActivityIndicator
            size="small"
            color={modalPalette.textSecondary}
            style={{ marginLeft: 6 }}
          />
        ) : null}
        {locationSearch.length > 0 ? (
          <TouchableOpacity
            onPress={() => {
              searchAbortRef.current?.abort();
              searchAbortRef.current = null;
              setLocationSearchLoading(false);
              setLocationSearch('');
              setLocationResults([]);
              setSearchFeedback(null);
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <CrossIcon width={16} height={16} stroke={modalPalette.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.mapWrapper}>
        <MapView
          ref={mapRef}
          style={styles.map}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
          userInterfaceStyle={modalPalette.isDark ? 'dark' : 'light'}
          initialRegion={mapRegion}
          onRegionChangeComplete={region => setMapRegion(region)}
          showsUserLocation
          followsUserLocation
          onUserLocationChange={handleUserLocationChange}
          onLongPress={e => {
            const { latitude, longitude } = e.nativeEvent.coordinate;
            setSelectedLocation({ lat: latitude, lng: longitude });
            setSelectedAddress(null);
            const reqId = ++reverseGeocodeReqIdRef.current;
            void reverseGeocodeCoords(latitude, longitude).then(resolved => {
              if (reverseGeocodeReqIdRef.current !== reqId || !resolved) return;
              setSelectedAddress(resolved);
            });
          }}
        >
          {selectedLocation ? (
            <Marker
              coordinate={{
                latitude: selectedLocation.lat,
                longitude: selectedLocation.lng,
              }}
            />
          ) : null}
        </MapView>
        <LinearGradient
          colors={
            modalPalette.isDark
              ? ['rgba(28,28,30,0.92)', 'rgba(28,28,30,0.55)', 'rgba(28,28,30,0.0)']
              : ['rgba(247,247,247,0.96)', 'rgba(247,247,247,0.88)', 'rgba(247,247,247,0.0)']
          }
          style={styles.mapGradient}
          pointerEvents="none"
        />
      </View>

      {locationResults.length > 0 ? (
        <View
          style={[
            styles.suggestions,
            {
              backgroundColor: modalPalette.block,
              borderColor: modalPalette.blockBorder,
              borderWidth: StyleSheet.hairlineWidth,
            },
          ]}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            indicatorStyle={colors.isDark ? 'white' : 'black'}
          >
            {locationResults.map((item, idx) => (
              <TouchableOpacity
                key={`${item.lat}-${item.lng}-${idx}`}
                style={styles.suggestionRow}
                activeOpacity={0.7}
                onPress={() => selectLocationResult(item)}
              >
                <Text style={[styles.suggestionTitle, { color: modalPalette.textPrimary }]}>{item.title}</Text>
                <Text style={[styles.suggestionSubtitle, { color: modalPalette.textSecondary }]}>
                  {item.subtitle}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {searchFeedback === 'Ничего не найдено' ? (
        <SearchEmptyStateCard
          query={locationSearch}
          variant="modal"
          framed
          style={styles.emptySearchCard}
        />
      ) : searchFeedback ? (
        <View
          style={[
            styles.feedbackBanner,
            {
              backgroundColor: modalPalette.block,
              borderColor: modalPalette.blockBorder,
            },
          ]}
        >
          <Text
            style={[
              styles.feedbackText,
              { color: modalPalette.textSecondary },
            ]}
          >
            {searchFeedback}
          </Text>
        </View>
      ) : null}

      <View style={[styles.infoCard, { backgroundColor: modalPalette.block, borderTopColor: modalPalette.blockBorder }]}>
        {selectedAddress ? (
          <View style={styles.infoRow}>
            <Ionicons
              name="location-outline"
              size={20}
              color={accentColor}
              style={styles.infoPin}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.infoTitle, { color: modalPalette.textPrimary }]}>{selectedAddress.title}</Text>
              {selectedAddress.subtitle ? (
                <Text style={[styles.infoSubtitle, { color: modalPalette.textSecondary }]}>
                  {selectedAddress.subtitle}
                </Text>
              ) : null}
            </View>
          </View>
        ) : selectedLocation ? (
          <Text style={[styles.infoPlaceholder, { color: modalPalette.textSecondary }]}>
            Выбрана точка на карте
          </Text>
        ) : (
          <Text style={[styles.infoPlaceholder, { color: modalPalette.textSecondary }]}>
            Долгий тап по карте или выберите подсказку
          </Text>
        )}

        <TouchableOpacity
          onPress={handleSave}
          disabled={!canSave}
          activeOpacity={0.8}
          style={[
            styles.saveButton,
            { backgroundColor: accentColor, opacity: canSave ? 1 : 0.45 },
          ]}
        >
          <Text style={styles.saveButtonText}>Подтвердить место</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerActionText: {
    ...MODAL_TYPOGRAPHY.rowTitleMedium,
  },
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  searchIcon: {
    marginRight: 8,
  },
  feedbackBanner: {
    position: 'absolute',
    top: 72,
    left: SCREEN_HORIZONTAL_PADDING,
    right: SCREEN_HORIZONTAL_PADDING,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  emptySearchCard: {
    position: 'absolute',
    top: 72,
    left: 16,
    right: 16,
  },
  feedbackText: {
    ...MODAL_TYPOGRAPHY.secondary,
  },
  searchInput: {
    flex: 1,
    ...MODAL_TYPOGRAPHY.rowTitle,
  },
  mapWrapper: {
    flex: 1,
    position: 'relative',
  },
  map: {
    flex: 1,
  },
  mapGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 90,
  },
  suggestions: {
    position: 'absolute',
    top: 150,
    left: 16,
    right: 16,
    maxHeight: 220,
    borderRadius: 14,
    paddingVertical: 6,
    paddingHorizontal: 8,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  suggestionRow: {
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  suggestionTitle: {
    ...MODAL_TYPOGRAPHY.rowTitleMedium,
  },
  suggestionSubtitle: {
    ...MODAL_TYPOGRAPHY.secondary,
    marginTop: 4,
  },
  infoCard: {
    paddingHorizontal: SCREEN_HORIZONTAL_PADDING,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoPin: {
    marginRight: 8,
  },
  infoTitle: {
    ...MODAL_TYPOGRAPHY.rowTitleMedium,
  },
  infoSubtitle: {
    ...MODAL_TYPOGRAPHY.secondary,
    marginTop: 2,
  },
  infoPlaceholder: {
    ...MODAL_TYPOGRAPHY.secondary,
  },
  saveButton: {
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  saveButtonText: {
    color: '#FFFFFF',
    ...MODAL_TYPOGRAPHY.rowTitleMedium,
  },
});
