import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '../constants/theme';

type Props = {
  latitude: number;
  longitude: number;
  onLocationChange: (latitude: number, longitude: number) => void;
};

export default function LocationMap({
  latitude,
  longitude,
}: Props) {
  const mapUrl =
    `https://www.openstreetmap.org/#map=15/${latitude}/${longitude}`;

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.iconChip}>
          <Ionicons name="map-outline" size={18} color={theme.colors.orangeDark} />
        </View>
        <Text style={styles.title}>Choose your location on OpenStreetMap</Text>
      </View>

      <Text style={styles.description}>
        Open the map, find the approximate area of your listing, and enter
        its latitude and longitude below.
      </Text>

      <View style={styles.coordsRow}>
        <View style={styles.coordPill}>
          <Ionicons name="navigate-outline" size={12} color={theme.colors.orangeDark} />
          <Text style={styles.coordText}>Lat {latitude.toFixed(5)}</Text>
        </View>
        <View style={styles.coordPill}>
          <Ionicons name="navigate-outline" size={12} color={theme.colors.orangeDark} />
          <Text style={styles.coordText}>Lng {longitude.toFixed(5)}</Text>
        </View>
      </View>

      <Pressable
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        onPress={() => Linking.openURL(mapUrl)}
      >
        <Text style={styles.buttonText}>Open OpenStreetMap</Text>
        <Ionicons name="open-outline" size={16} color="#FFFFFF" />
      </Pressable>

      <View style={styles.creditRow}>
        <Ionicons name="information-circle-outline" size={12} color={theme.colors.muted} />
        <Text style={styles.credit}>
          Map data © OpenStreetMap contributors
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.hairline,
    ...theme.shadow.card,
  },

  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  iconChip: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    color: theme.colors.text,
    fontSize: 14.5,
    fontWeight: '900',
    letterSpacing: -0.2,
    lineHeight: 20,
  },

  description: {
    color: theme.colors.secondary,
    fontSize: 12.5,
    lineHeight: 19,
    marginBottom: 12,
  },

  coordsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  coordPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.orangeSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  coordText: {
    color: theme.colors.orangeDark,
    fontSize: 11,
    fontWeight: '800',
  },

  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    backgroundColor: theme.colors.orange,
    paddingHorizontal: 16,
    borderRadius: theme.radius.pill,
    ...theme.shadow.card,
  },
  buttonPressed: { opacity: 0.85 },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '900',
  },

  creditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 12,
  },
  credit: {
    color: theme.colors.muted,
    fontSize: 10.5,
  },
});