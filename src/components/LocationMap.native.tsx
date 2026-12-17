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
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background: #F2F2F5; }
    .hint {
      position: absolute;
      top: 12px;
      left: 12px;
      right: 12px;
      z-index: 2;
      background: #FFFFFF;
      color: #141416;
      padding: 11px 14px;
      border-radius: 12px;
      font-size: 13px;
      font-weight: 600;
      box-shadow: 0 4px 14px rgba(0,0,0,0.12);
      border: 1px solid #E8E8EE;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .hint-dot {
      width: 8px;
      height: 8px;
      border-radius: 4px;
      background: #FF7A1A;
      flex-shrink: 0;
    }
    .maplibregl-ctrl-attrib {
      font-size: 10px;
      background: rgba(255,255,255,0.85) !important;
    }
  </style>
</head>
<body>
  <div class="hint"><span class="hint-dot"></span>Tap the map to choose the approximate public location.</div>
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

    let marker = new maplibregl.Marker({ color: '#FF7A1A' })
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
    borderRadius: 20,
    backgroundColor: '#F2F2F5',
    borderWidth: 1,
    borderColor: '#E8E8EE',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  map: {
    flex: 1,
    backgroundColor: '#F2F2F5',
  },
});