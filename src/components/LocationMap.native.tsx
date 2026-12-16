import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

type Props = {
  latitude: number;
  longitude: number;
  onLocationChange: (latitude: number, longitude: number) => void;
};

export default function LocationMap({
  latitude,
  longitude,
  onLocationChange,
}: Props) {
  const html = useMemo(() => `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
  <link rel="stylesheet" href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css">
  <style>
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
    }
    body { font-family: Arial, sans-serif; }
    .hint {
      position: absolute;
      top: 12px;
      left: 12px;
      right: 12px;
      z-index: 2;
      background: white;
      color: #24211e;
      padding: 11px 14px;
      border-radius: 8px;
      font-size: 13px;
      box-shadow: 0 2px 8px #0002;
    }
  </style>
</head>
<body>
  <div class="hint">Tap the map to choose the approximate public location.</div>
  <div id="map"></div>

  <script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
  <script>
    const initialLatitude = ${latitude};
    const initialLongitude = ${longitude};

    const map = new maplibregl.Map({
      container: 'map',
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [initialLongitude, initialLatitude],
      zoom: 13,
      attributionControl: true
    });

    map.addControl(new maplibregl.NavigationControl(), 'bottom-right');

    let marker = new maplibregl.Marker({ color: '#FF861F' })
      .setLngLat([initialLongitude, initialLatitude])
      .addTo(map);

    map.on('click', function(event) {
      const latitude = Number(event.lngLat.lat.toFixed(6));
      const longitude = Number(event.lngLat.lng.toFixed(6));

      marker.setLngLat([longitude, latitude]);

      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          latitude,
          longitude
        }));
      }
    });
  </script>
</body>
</html>
  `, [latitude, longitude]);

  return (
    <View style={styles.container}>
      <WebView
        source={{ html }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        onMessage={(event) => {
          try {
            const result = JSON.parse(event.nativeEvent.data);
            const lat = Number(result.latitude);
            const lng = Number(result.longitude);

            if (
              Number.isFinite(lat) &&
              Number.isFinite(lng) &&
              lat >= -90 && lat <= 90 &&
              lng >= -180 && lng <= 180
            ) {
              onLocationChange(lat, lng);
            }
          } catch {
            // Ignore invalid map messages.
          }
        }}
        style={styles.map}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 390,
    overflow: 'hidden',
    borderRadius: 12,
    backgroundColor: '#F1EEE8',
  },
  map: {
    flex: 1,
    backgroundColor: '#F1EEE8',
  },
});
