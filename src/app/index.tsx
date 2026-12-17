import { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  ImageBackground,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { router, type Href } from 'expo-router';
import { useAuth } from '../lib/auth-context';

const SPLASH_DURATION_MS = 10 * 1000;

export default function WelcomeScreen() {
  const { session, isLoading } = useAuth();
  const navigatedRef = useRef(false);

  useEffect(() => {
    if (!isLoading && session && !navigatedRef.current) {
      navigatedRef.current = true;
      router.replace('/(tabs)' as Href);
    }
  }, [isLoading, session]);

  useEffect(() => {
    if (isLoading || session) return;

    const timer = setTimeout(() => {
      if (navigatedRef.current) return;

      navigatedRef.current = true;
      router.replace('/(auth)/onboarding' as Href);
    }, SPLASH_DURATION_MS);

    return () => clearTimeout(timer);
  }, [isLoading, session]);

  const goToOnboarding = () => {
    if (navigatedRef.current || isLoading || session) return;

    navigatedRef.current = true;
    router.replace('/(auth)/onboarding' as Href);
  };

  return (
    <View style={styles.root}>
      <ImageBackground
        source={require('../../assets/images/splash-screen.png')}
        style={styles.background}
        resizeMode="cover"
      >
        {!session && (
          <View
            pointerEvents="none"
            style={styles.loadingContainer}
          >
            <ActivityIndicator color="#FFFFFF" size="large" />
          </View>
        )}

        {!isLoading && !session && (
          <Pressable
            style={styles.skipArea}
            onPress={goToOnboarding}
            accessibilityRole="button"
            accessibilityLabel="Continue to onboarding"
          />
        )}
      </ImageBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FF7A1A',
  },
  background: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  loadingContainer: {
    position: 'absolute',
    bottom: 55,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipArea: {
    ...StyleSheet.absoluteFill,
  },
});
