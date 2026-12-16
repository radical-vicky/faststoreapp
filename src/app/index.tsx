import { useEffect } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../lib/auth-context';
import { theme } from '../constants/theme';

export default function WelcomeScreen() {
  const { session, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && session) {
      router.replace('/(tabs)');
    }
  }, [isLoading, session]);

  if (isLoading || session) {
    return (
      <View style={styles.loadingScreen}>
        <View style={styles.logoIcon}>
          <Ionicons
            name="bag-handle"
            size={38}
            color={theme.colors.orangeDark}
          />
        </View>
        <Text style={styles.brand}>
          Fast<Text style={styles.brandOrange}> Store</Text>
        </Text>
        <ActivityIndicator
          color={theme.colors.orange}
          size="small"
          style={styles.loader}
        />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.top}>
          <View style={styles.logoIcon}>
            <Ionicons
              name="bag-handle"
              size={38}
              color={theme.colors.orangeDark}
            />
          </View>

          <Text style={styles.brand}>
            Fast<Text style={styles.brandOrange}> Store</Text>
          </Text>

          <Text style={styles.tagline}>
            Find what you need. Sell what you don't.
          </Text>

          <Text style={styles.description}>
            A simpler way to buy and sell household items.
            Discover useful finds and connect with sellers across Kenya.
          </Text>
        </View>

        <View style={styles.features}>
          <View style={styles.feature}>
            <View style={styles.featureIcon}>
              <Ionicons
                name="search-outline"
                size={22}
                color={theme.colors.orangeDark}
              />
            </View>
            <View style={styles.featureText}>
              <Text style={styles.featureTitle}>Discover useful finds</Text>
              <Text style={styles.featureDescription}>
                Explore products from sellers across Kenya.
              </Text>
            </View>
          </View>

          <View style={styles.feature}>
            <View style={styles.featureIcon}>
              <Ionicons
                name="storefront-outline"
                size={22}
                color={theme.colors.orangeDark}
              />
            </View>
            <View style={styles.featureText}>
              <Text style={styles.featureTitle}>Sell with confidence</Text>
              <Text style={styles.featureDescription}>
                List your items in a marketplace built for you.
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(auth)/register')}
          >
            <Text style={styles.primaryButtonText}>
              Create an account
            </Text>
            <Ionicons
              name="arrow-forward"
              size={18}
              color="#FFFFFF"
            />
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.pressed,
            ]}
            onPress={() => router.push('/(auth)/login')}
          >
            <Text style={styles.secondaryButtonText}>Sign in</Text>
          </Pressable>

          <Pressable
            style={styles.guestButton}
            onPress={() => router.replace('/(tabs)')}
          >
            <Text style={styles.guestText}>
              Continue browsing as a guest
            </Text>
          </Pressable>
        </View>

        <Text style={styles.footer}>
          Buy and sell with confidence.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    paddingHorizontal: 26,
    paddingTop: 42,
    paddingBottom: 22,
    justifyContent: 'space-between',
  },
  top: {
    alignItems: 'center',
    paddingTop: 15,
  },
  logoIcon: {
    width: 76,
    height: 76,
    borderRadius: 23,
    backgroundColor: theme.colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    color: theme.colors.text,
    fontSize: 30,
    fontWeight: '900',
    marginTop: 15,
    letterSpacing: -0.8,
  },
  brandOrange: {
    color: theme.colors.orange,
  },
  tagline: {
    color: theme.colors.text,
    fontSize: 25,
    lineHeight: 33,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 38,
    letterSpacing: -0.6,
  },
  description: {
    color: theme.colors.secondary,
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 13,
    maxWidth: 350,
  },
  features: {
    marginTop: 38,
    gap: 20,
  },
  feature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
  },
  featureIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: theme.colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: {
    flex: 1,
    gap: 4,
  },
  featureTitle: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  featureDescription: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 18,
  },
  actions: {
    marginTop: 38,
    gap: 12,
  },
  primaryButton: {
    minHeight: 54,
    borderRadius: 12,
    backgroundColor: theme.colors.orange,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  secondaryButton: {
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  guestButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestText: {
    color: theme.colors.orangeDark,
    fontSize: 12,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.75,
  },
  footer: {
    color: theme.colors.muted,
    fontSize: 11,
    textAlign: 'center',
    marginTop: 25,
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loader: {
    marginTop: 25,
  },
});
