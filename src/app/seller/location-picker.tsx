import { setPendingListingLocation } from '../../lib/listing-location-selection';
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
import { router, useLocalSearchParams } from 'expo-router';
import LocationMap from '../../components/LocationMap';
import { theme } from '../../constants/theme';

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
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/sell" as any)}>
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>

        <Text style={styles.heading}>Listing location</Text>

        <Text style={styles.subtitle}>
          Detect your current position or move the map marker to the
          approximate public area where your item is located.
        </Text>

        <Pressable
          onPress={locateCurrentPosition}
          disabled={locating}
          style={[
            styles.locationButton,
            locating && styles.disabledButton,
          ]}
        >
          {locating ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.locationButtonText}>
              Use my current location
            </Text>
          )}
        </Pressable>

        <Text style={styles.locationMessage}>
          {locationMessage}
        </Text>

        <LocationMap
          latitude={mapLatitude}
          longitude={mapLongitude}
          onLocationChange={selectLocation}
        />

        <Text style={styles.sectionTitle}>Map coordinates</Text>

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

        <Text style={styles.note}>
          Your listing uses an approximate public map location. Avoid
          sharing your private home entrance or exact personal address.
        </Text>

        <Pressable
          onPress={confirmLocation}
          style={[
            styles.confirmButton,
            !hasValidCoordinates && styles.disabledButton,
          ]}
        >
          <Text style={styles.confirmText}>Use this location</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    padding: 18,
    paddingBottom: 36,
  },
  back: {
    color: theme.colors.orangeDark,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 20,
  },
  heading: {
    color: theme.colors.text,
    fontSize: 25,
    fontWeight: '800',
  },
  subtitle: {
    color: theme.colors.secondary,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 18,
  },
  locationButton: {
    backgroundColor: theme.colors.orange,
    borderRadius: 9,
    padding: 15,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
  },
  locationButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
  locationMessage: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 9,
    marginBottom: 14,
  },
  disabledButton: {
    opacity: 0.5,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontWeight: '700',
    fontSize: 15,
    marginTop: 20,
    marginBottom: 12,
  },
  coordinateRow: {
    flexDirection: 'row',
    gap: 12,
  },
  coordinateField: {
    flex: 1,
  },
  label: {
    color: theme.colors.secondary,
    fontSize: 12,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    color: theme.colors.text,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 13,
    fontSize: 14,
  },
  note: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 14,
  },
  confirmButton: {
    backgroundColor: theme.colors.orange,
    borderRadius: 9,
    padding: 16,
    alignItems: 'center',
    marginTop: 22,
  },
  confirmText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
});