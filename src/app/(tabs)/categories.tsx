import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { theme } from '../../constants/theme';

const categories = [
  {
    name: 'Furniture',
    description: 'Sofas, beds, tables and chairs',
    count: 'Furniture',
    icon: 'bed-outline' as const,
    tint: '#FFF1E6',
    image: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=400&q=80',
  },
  {
    name: 'Electronics',
    description: 'Phones, computers and gadgets',
    count: 'Electronics',
    icon: 'phone-portrait-outline' as const,
    tint: '#E8F1FF',
    image: 'https://images.unsplash.com/photo-1498049794561-7780e7231661?w=400&q=80',
  },
  {
    name: 'Home Appliances',
    description: 'Kitchen and home appliances',
    count: 'Appliances',
    icon: 'tv-outline' as const,
    tint: '#E9F6FB',
    image: 'https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?w=400&q=80',
  },
  {
    name: 'Fashion & Clothing',
    description: 'Clothing, shoes and accessories',
    count: 'Fashion',
    icon: 'shirt-outline' as const,
    tint: '#FDECF3',
    image: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=400&q=80',
  },
  {
    name: 'Phones & Tablets',
    description: 'Smartphones and tablets',
    count: 'Electronics',
    icon: 'phone-portrait-outline' as const,
    tint: '#E8F1FF',
    image: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=400&q=80',
  },
  {
    name: 'Vehicles',
    description: 'Cars, motorcycles and parts',
    count: 'Vehicles',
    icon: 'car-sport-outline' as const,
    tint: '#EEF0FF',
    image: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=400&q=80',
  },
  {
    name: 'Sports & Fitness',
    description: 'Sports gear and equipment',
    count: 'Sports',
    icon: 'bicycle-outline' as const,
    tint: '#EAF7EF',
    image: 'https://images.unsplash.com/photo-1517649763962-0c623066013b?w=400&q=80',
  },
  {
    name: 'Home & Living',
    description: 'Household items and decor',
    count: 'Home',
    icon: 'home-outline' as const,
    tint: '#EAF7EF',
    image: 'https://images.unsplash.com/photo-1567016432779-094069958ea5?w=400&q=80',
  },
];

export default function CategoriesScreen() {
  const { width } = useWindowDimensions();
  const [activeChip, setActiveChip] = useState('All');

  const horizontalPadding = 18;
  const gap = 12;
  const contentWidth = Math.min(width, 960);
  const tileWidth = (contentWidth - horizontalPadding * 2 - gap) / 2;

  const chips = ['All', ...categories.map((c) => c.name)];

  const visible = useMemo(() => {
    if (activeChip === 'All') return categories;
    return categories.filter((c) => c.name === activeChip);
  }, [activeChip]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Top bar */}
      <View style={styles.topBar}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)' as Href);
          }}
          style={styles.backButton}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
          <Text style={styles.backText}>Categories</Text>
        </Pressable>
      </View>

      {/* Chip strip — on its own white surface bar */}
      <View style={styles.chipBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipStrip}
        >
          {chips.map((chip) => {
            const active = activeChip === chip;
            return (
              <Pressable
                key={chip}
                onPress={() => setActiveChip(chip)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                  numberOfLines={1}
                >
                  {chip}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* 2-column grid */}
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingHorizontal: horizontalPadding },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.grid, { gap }]}>
          {visible.map((item) => (
            <Pressable
              key={item.name}
              onPress={() =>
                router.push({
                  pathname: '/',
                  params: { category: item.count },
                } as Href)
              }
              style={[styles.tile, { width: tileWidth }]}
            >
              <View style={styles.photoWrap}>
                <Image
                  source={{ uri: item.image }}
                  style={styles.photo}
                  resizeMode="cover"
                />
              </View>
              <Text style={styles.label} numberOfLines={2}>
                {item.name}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={{ height: 90 }} />
      </ScrollView>

      {/* Floating Sell FAB */}
      <Pressable
        style={styles.fab}
        onPress={() => router.push('/(tabs)/sell' as Href)}
        accessibilityLabel="Sell an item"
      >
        <Ionicons name="add" size={26} color="#FFFFFF" />
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },

  /* Top bar */
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: theme.colors.surface,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 8,
    paddingRight: 10,
  },
  backText: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
  },

  /* Chip bar — white surface strip that anchors the chip row */
  chipBar: {
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  chipStrip: {
    gap: 8,
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 12,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.elevatedHigh,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  chipActive: {
    backgroundColor: theme.colors.orange,
    borderColor: theme.colors.orange,
  },
  chipText: {
    color: theme.colors.secondary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },

  /* Grid */
  container: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    paddingTop: 16,
    paddingBottom: 40,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },

  /* Tile — photo + label below, no card chrome */
  tile: {
    marginBottom: 4,
  },
  photoWrap: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: theme.colors.imageBg,
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  label: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 4,
  },

  /* FAB */
  fab: {
    position: 'absolute',
    right: 18,
    bottom: 22,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadow.sticky,
  },
});