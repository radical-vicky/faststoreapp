import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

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
      <Text style={styles.title}>Choose your location on OpenStreetMap</Text>
      <Text style={styles.description}>
        Open the map, find the approximate area of your listing, and enter
        its latitude and longitude below.
      </Text>
      <Pressable
        style={styles.button}
        onPress={() => Linking.openURL(mapUrl)}
      >
        <Text style={styles.buttonText}>Open OpenStreetMap</Text>
      </Pressable>
      <Text style={styles.credit}>
        Map data © OpenStreetMap contributors
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: 190,
    backgroundColor: '#F3F0EA',
    borderRadius: 12,
    padding: 18,
    justifyContent: 'center',
  },
  title: {
    color: '#24211E',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  description: {
    color: '#77716B',
    fontSize: 13,
    lineHeight: 20,
  },
  button: {
    backgroundColor: '#FF861F',
    padding: 13,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 16,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  credit: {
    color: '#77716B',
    fontSize: 11,
    marginTop: 12,
  },
});
