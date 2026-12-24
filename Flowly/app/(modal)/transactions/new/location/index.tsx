import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import {
  ActivityIndicator,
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
import CrossIcon from '../../../../../assets/icons/menu/cross.svg';
import {
  getCurrentLocation,
  requestLocationPermission,
  type ReverseGeocodeResult,
  type UserLocationEvent,
} from '@/location/locationService';
import { getIsOnline } from '@/core/offline';
import { useTransactionDraft } from '@/context/_TransactionDraftContext';
import { MODAL_TYPOGRAPHY, useModalPalette, useThemeColors } from '@/shared/theme';
import { createModalHeaderButtons, getModalSaveAccentColor } from '@/shared/ui';

type LocationSearchResult = {
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
};

const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org';
const NOMINATIM_USER_AGENT = 'FlowlyApp/1.0';

const defaultRegion: Region = {
  latitude: 53.9023,
  longitude: 27.5619,
  latitudeDelta: 0.0922,
  longitudeDelta: 0.0421,
};

const runNominatimSearch = async (
  query: string,
  region?: Region,
  limit = 12,
): Promise<LocationSearchResult[]> => {
  const params = [
    'format=jsonv2',
    'addressdetails=0',
    `limit=${limit}`,
    'accept-language=ru',
    `q=${encodeURIComponent(query)}`,
  ];

  if (region) {
    const latHalf = region.latitudeDelta / 2;
    const lngHalf = region.longitudeDelta / 2;
    const north = region.latitude + latHalf;
    const south = region.latitude - latHalf;
    const east = region.longitude + lngHalf;
    const west = region.longitude - lngHalf;
    params.push('bounded=1', `viewbox=${west},${north},${east},${south}`);
  }

  const url = `${NOMINATIM_ENDPOINT}/search?${params.join('&')}`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': NOMINATIM_USER_AGENT } });
    if (!res.ok) {
      console.warn('Nominatim search status', res.status);
      return [];
    }
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data
      .map((item: any) => {
        const latNum = Number(item?.lat);
        const lngNum = Number(item?.lon);
        if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return null;
        const display = typeof item?.display_name === 'string' ? item.display_name : '';
        const [firstLine, ...rest] = display
          .split(',')
          .map((s: string) => s.trim())
          .filter(Boolean);
        const title = item?.name || firstLine || query;
        const subtitle = rest.join(', ');
        return {
          title,
          subtitle,
          lat: latNum,
          lng: lngNum,
        };
      })
      .filter(Boolean) as LocationSearchResult[];
  } catch (err) {
    console.warn('Nominatim search error', err);
    return [];
  }
};

const formatAddressLabel = (title: string, subtitle?: string) =>
  subtitle ? `${title}, ${subtitle}` : title;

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
  const [locationPermissionGranted, setLocationPermissionGranted] = useState(false);
  const mapRef = useRef<MapView | null>(null);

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
      if (!normalized || !getIsOnline()) {
        setLocationResults([]);
        return;
      }
      setLocationSearchLoading(true);
      const results = await runNominatimSearch(normalized, mapRegion);
      setLocationResults(results);
      setLocationSearchLoading(false);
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
        <Text style={[styles.searchIcon, { color: modalPalette.textSecondary }]}>🔍</Text>
        <TextInput
          style={[styles.searchInput, { color: modalPalette.textPrimary }]}
          placeholder="Выберите место или адрес"
          placeholderTextColor={modalPalette.textSecondary}
          value={locationSearch}
          onChangeText={text => {
            setLocationSearch(text);
            setLocationResults([]);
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
              setLocationSearch('');
              setLocationResults([]);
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
          provider={PROVIDER_GOOGLE}
          initialRegion={mapRegion}
          onRegionChangeComplete={region => setMapRegion(region)}
          showsUserLocation
          followsUserLocation
          onUserLocationChange={handleUserLocationChange}
          onLongPress={e => {
            const { latitude, longitude } = e.nativeEvent.coordinate;
            setSelectedLocation({ lat: latitude, lng: longitude });
            setSelectedAddress(null);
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

      <View style={[styles.infoCard, { backgroundColor: modalPalette.block, borderTopColor: modalPalette.blockBorder }]}>
        {selectedAddress ? (
          <View style={styles.infoRow}>
            <Text style={styles.infoPin}>📍</Text>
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
    marginHorizontal: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  searchIcon: {
    fontSize: 16,
    marginRight: 8,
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoPin: {
    fontSize: 18,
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
