import { LinearGradient } from 'expo-linear-gradient';
import { router, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import {
  Dimensions,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '../../constants/theme';

const { width, height } = Dimensions.get('window');

type Slide = {
  image: any;
  title: string;
  body: string;
};

const slides: Slide[] = [
  {
    image: require('../../../assets/images/onboarding-1.jpeg'),
    title: 'Buy & Sell with Confidence',
    body: 'Connect with verified buyers and sellers across Kenya.',
  },
  {
    image: require('../../../assets/images/onboarding-2.jpeg'),
    title: 'List in Seconds',
    body: 'Snap a photo, set your price and reach buyers across Kenya.',
  },
  {
    image: require('../../../assets/images/onboarding-3.jpeg'),
    title: 'Safe & Simple Payments',
    body: 'Pay directly through M-Pesa and track every order with ease.',
  },
];

export default function OnboardingScreen() {
  const [currentPage, setCurrentPage] = useState(0);
  const scrollRef = useRef<ScrollView>(null);

  const slideWidth = width;

  const onScroll = (
    event: NativeSyntheticEvent<NativeScrollEvent>
  ) => {
    const page = Math.round(
      event.nativeEvent.contentOffset.x / slideWidth
    );

    if (page !== currentPage) {
      setCurrentPage(page);
    }
  };

  const goToLogin = () => {
    router.replace('/(auth)/login' as Href);
  };

  const skipToApp = () => {
    router.replace('/(tabs)' as Href);
  };

  const nextSlide = () => {
    if (currentPage < slides.length - 1) {
      const next = currentPage + 1;

      scrollRef.current?.scrollTo({
        x: next * slideWidth,
        animated: true,
      });

      setCurrentPage(next);
    } else {
      goToLogin();
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.container}>
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
          bounces={false}
          decelerationRate="fast"
        >
          {slides.map((slide, index) => (
            <View
              key={index}
              style={[styles.slide, { width: slideWidth }]}
            >
              <View style={styles.photoWrap}>
                <Image
                  source={slide.image}
                  style={styles.photo}
                  resizeMode="cover"
                />

                <LinearGradient
                  colors={[
                    'transparent',
                    'rgba(255,255,255,0.08)',
                    'rgba(255,253,248,0.75)',
                  ]}
                  locations={[0, 0.72, 1]}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />
              </View>

              <View style={styles.textBlock}>
                <Text style={styles.title}>{slide.title}</Text>
                <Text style={styles.body}>{slide.body}</Text>
              </View>
            </View>
          ))}
        </ScrollView>

        <View style={styles.footer}>
          <View style={styles.dotsRow}>
            {slides.map((_, index) => (
              <View
                key={index}
                style={[
                  styles.dot,
                  index === currentPage
                    ? styles.dotActive
                    : styles.dotInactive,
                ]}
              />
            ))}
          </View>

          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.buttonPressed,
            ]}
            onPress={nextSlide}
            accessibilityRole="button"
          >
            <Text style={styles.primaryButtonText}>
              {currentPage === slides.length - 1
                ? 'Login'
                : 'Get Started'}
            </Text>
          </Pressable>

          <Pressable
            onPress={skipToApp}
            style={styles.skipButton}
            accessibilityRole="button"
          >
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  slide: {
    flex: 1,
  },

  photoWrap: {
    height: Math.min(height * 0.53, 440),
    width: '100%',
    overflow: 'hidden',
    backgroundColor: '#F3E9DE',
  },

  photo: {
    width: '100%',
    height: '100%',
  },

  textBlock: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 20,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },

  title: {
    color: theme.colors.text,
    fontSize: 25,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 31,
    letterSpacing: -0.7,
  },

  body: {
    color: theme.colors.secondary,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 9,
    maxWidth: 310,
  },

  footer: {
    paddingHorizontal: 22,
    paddingTop: 8,
    paddingBottom: 12,
    alignItems: 'center',
    gap: 12,
  },

  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },

  dot: {
    height: 6,
    borderRadius: 3,
  },

  dotActive: {
    width: 22,
    backgroundColor: theme.colors.orange,
  },

  dotInactive: {
    width: 6,
    backgroundColor: '#D9D1C8',
  },

  primaryButton: {
    width: '100%',
    minHeight: 52,
    backgroundColor: theme.colors.orange,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadow.card,
  },

  buttonPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },

  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },

  skipButton: {
    paddingVertical: 3,
    paddingHorizontal: 20,
  },

  skipText: {
    color: theme.colors.orangeDark,
    fontSize: 13,
    fontWeight: '800',
  },
});
