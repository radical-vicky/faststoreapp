import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import LocationMap from '../../components/LocationMap';
import { theme } from '../../constants/theme';
import { setPendingListingLocation } from '../../lib/listing-location-selection';

const DEFAULT_LATITUDE = -1.286389;
const DEFAULT_LONGITUDE = 36.817223;

export default function SellerLocationPickerScreen() {
  const params = useLocalSearchParams<{
    latitude?: string;
    longitude?: string;
  }>();

  const [latitude, setLatitude] = useState(params.latitude ?? '');
  const [longitude, setLongitude] = useState(params.longitude ?? '');
  const [locating, setLocating] = useState(false);
  const locatingRef = useRef(false);
  const [locationMessage, setLocationMessage] = useState(
    'Finding your current location...'
  );
  const [hasAttemptedLocation, setHasAttemptedLocation] = useState(false);

  const hasValidCoordinates =
    latitude.trim() !== '' &&
    longitude.trim() !== '' &&
    Number.isFinite(Number(latitude)) &&
    Number.isFinite(Number(longitude)) &&
    Number(latitude) >= -90 &&
    Number(latitude) <= 90 &&
    Number(longitude) >= -180 &&
    Number(longitude) <= 180;

  const mapLatitude = hasValidCoordinates
    ? Number(latitude)
    : DEFAULT_LATITUDE;

  const mapLongitude = hasValidCoordinates
    ? Number(longitude)
    : DEFAULT_LONGITUDE;

  const locateCurrentPosition = useCallback(async () => {
    if (locatingRef.current) return;

    locatingRef.current = true;
    setLocating(true);
    setLocationMessage('Finding your current GPS location...');

    try {
      let permission = await Location.getForegroundPermissionsAsync();

      if (!permission.granted) {
        permission = await Location.requestForegroundPermissionsAsync();
      }

      if (!permission.granted) {
        setLocationMessage(
          'Location permission was not granted. Allow location access in your device settings, or choose a location manually on the map.'
        );
        setHasAttemptedLocation(true);
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      const lat = Number(position.coords.latitude.toFixed(6));
      const lng = Number(position.coords.longitude.toFixed(6));

      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        throw new Error('Your device returned invalid location coordinates.');
      }

      setLatitude(String(lat));
      setLongitude(String(lng));
      setLocationMessage('Your current location has been detected.');
      setHasAttemptedLocation(true);
      Keyboard.dismiss();
    } catch (error: any) {
      console.error('Current location error:', error);

      setLocationMessage(
        error?.message ||
          'Could not detect your current location. Check that GPS is enabled and try again.'
      );
      setHasAttemptedLocation(true);
    } finally {
      locatingRef.current = false;
      setLocating(false);
    }
  }, []);

  useEffect(() => {
    const existingCoordinates =
      params.latitude !== undefined &&
      params.longitude !== undefined &&
      Number.isFinite(Number(params.latitude)) &&
      Number.isFinite(Number(params.longitude));

    if (!existingCoordinates) {
      locateCurrentPosition();
    } else {
      setLocationMessage('Your previously selected location is loaded.');
      setHasAttemptedLocation(true);
    }
  }, [params.latitude, params.longitude, locateCurrentPosition]);

  function selectLocation(lat: number, lng: number) {
    setLatitude(String(Number(lat.toFixed(6))));
    setLongitude(String(Number(lng.toFixed(6))));
    setLocationMessage('Map location selected.');
    setHasAttemptedLocation(true);
  }

  function confirmLocation() {
    Keyboard.dismiss();

    if (!hasValidCoordinates) {
      Alert.alert(
        'Location required',
        'Detect your current location, choose a map location, or enter valid coordinates.'
      );
      return;
    }

    setPendingListingLocation(Number(latitude), Number(longitude));

    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/sell' as any);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace('/(tabs)/sell' as any)
          }
          style={styles.backButton}
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Listing location</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Intro */}
        <Text style={styles.subtitle}>
          Detect your current position or move the map marker to the
          approximate public area where your item is located.
        </Text>

        {/* Locate button */}
        <Pressable
          onPress={locateCurrentPosition}
          disabled={locating}
          style={[styles.locationButton, locating && styles.disabledButton]}
        >
          {locating ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="navigate-outline" size={16} color="#FFFFFF" />
              <Text style={styles.locationButtonText}>
                Use my current location
              </Text>
            </>
          )}
        </Pressable>

        {/* Status message */}
        <View style={styles.messageRow}>
          <Ionicons
            name={hasAttemptedLocation ? 'information-circle-outline' : 'locate-outline'}
            size={13}
            color={theme.colors.secondary}
          />
          <Text style={styles.locationMessage}>{locationMessage}</Text>
        </View>

        {/* Map */}
        <View style={styles.mapWrap}>
          <LocationMap
            latitude={mapLatitude}
            longitude={mapLongitude}
            onLocationChange={selectLocation}
          />
        </View>

        {/* Coordinates card */}
        <View style={styles.coordinatesCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionIconChip}>
              <Ionicons name="pin-outline" size={15} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.sectionTitle}>Map coordinates</Text>
          </View>

          <View style={styles.coordinateRow}>
            <View style={styles.coordinateField}>
              <Text style={styles.label}>Latitude</Text>
              <TextInput
                value={latitude}
                onChangeText={setLatitude}
                keyboardType="decimal-pad"
                placeholder="-1.286389"
                placeholderTextColor={theme.colors.muted}
                style={styles.input}
              />
            </View>

            <View style={styles.coordinateField}>
              <Text style={styles.label}>Longitude</Text>
              <TextInput
                value={longitude}
                onChangeText={setLongitude}
                keyboardType="decimal-pad"
                placeholder="36.817223"
                placeholderTextColor={theme.colors.muted}
                style={styles.input}
              />
            </View>
          </View>
        </View>

        {/* Privacy note */}
        <View style={styles.notePanel}>
          <Ionicons name="shield-checkmark-outline" size={14} color={theme.colors.green} />
          <Text style={styles.note}>
            Your listing uses an approximate public map location. Avoid
            sharing your private home entrance or exact personal address.
          </Text>
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Sticky CTA */}
      <View style={styles.bottomBar}>
        <Pressable
          onPress={confirmLocation}
          style={[
            styles.confirmButton,
            !hasValidCoordinates && styles.disabledButton,
          ]}
        >
          <Ionicons name="checkmark-circle-outline" size={17} color="#FFFFFF" />
          <Text style={styles.confirmText}>Use this location</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  /* Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
  },

  /* Content */
  content: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 30,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  subtitle: {
    color: theme.colors.secondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 18,
  },

  /* Locate button */
  locationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 18,
    paddingVertical: 14,
    minHeight: 52,
    ...theme.shadow.card,
  },
  locationButtonText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 13.5,
  },
  disabledButton: {
    opacity: 0.5,
  },

  /* Status message row */
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 12,
    marginBottom: 14,
  },
  locationMessage: {
    flex: 1,
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 18,
  },

  /* Map */
  mapWrap: {
    marginBottom: 16,
    borderRadius: theme.radius.xl,
    overflow: 'hidden',
  },

  /* Coordinates card */
  coordinatesCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: 16,
    marginBottom: 14,
    ...theme.shadow.card,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sectionIconChip: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 15,
    letterSpacing: -0.2,
  },
  coordinateRow: {
    flexDirection: 'row',
    gap: 12,
  },
  coordinateField: {
    flex: 1,
  },
  label: {
    color: theme.colors.text,
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    minHeight: 52,
    backgroundColor: theme.colors.elevatedHigh,
    color: theme.colors.text,
    borderRadius: theme.radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 14,
    fontWeight: '600',
  },

  /* Privacy note */
  notePanel: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.greenLight,
  },
  note: {
    flex: 1,
    color: theme.colors.secondary,
    fontSize: 11.5,
    lineHeight: 17,
  },

  /* Sticky CTA */
  bottomBar: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 20,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.hairline,
    ...theme.shadow.sticky,
  },
  confirmButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 54,
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 16,
    ...theme.shadow.card,
  },
  confirmText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 14,
  },
});