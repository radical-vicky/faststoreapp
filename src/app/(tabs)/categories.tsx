import { useMemo, useState } from 'react';
import {
  ScrollView,
  View,
  Text,
  Pressable,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../constants/theme';

const categories = [
  { name: 'Electronics', description: 'Phones, computers and gadgets', count: 'Electronics', icon: 'phone-portrait-outline' as const },
  { name: 'Furniture', description: 'Sofas, beds, tables and chairs', count: 'Furniture', icon: 'bed-outline' as const },
  { name: 'Home & Living', description: 'Household items and decor', count: 'Home', icon: 'home-outline' as const },
  { name: 'Fashion', description: 'Clothing, shoes and accessories', count: 'Fashion', icon: 'shirt-outline' as const },
  { name: 'Vehicles', description: 'Cars, motorcycles and parts', count: 'Vehicles', icon: 'car-sport-outline' as const },
  { name: 'Property', description: 'Houses, land and rentals', count: 'Property', icon: 'business-outline' as const },
  { name: 'Appliances', description: 'Kitchen and home appliances', count: 'Appliances', icon: 'tv-outline' as const },
];

export default function CategoriesScreen() {
  const { width } = useWindowDimensions();
  const [activeChip, setActiveChip] = useState('All');

  const horizontalPadding = 18;
  const contentWidth = Math.min(width, 960);
  const chips = ['All', ...categories.map((c) => c.name)];

  const visible = useMemo(() => {
    if (activeChip === 'All') return categories;
    return categories.filter((c) => c.name === activeChip);
  }, [activeChip]);

  const featured = activeChip === 'All' ? visible.slice(0, 3) : visible;
  const rest = activeChip === 'All' ? visible.slice(3) : [];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Dark SnapTube top strip */}
      <View style={styles.topStrip}>
        <View style={styles.topStripRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.topTitle}>Categories</Text>
            <Text style={styles.topSubtitle}>
              Discover what's trending near you
            </Text>
          </View>

          <Pressable
            style={styles.topIconBtn}
            onPress={() => router.push('/(tabs)' as Href)}
            accessibilityLabel="Search"
          >
            <Ionicons name="search" size={18} color={theme.colors.text} />
          </Pressable>

          <Pressable
            style={styles.topIconBtn}
            onPress={() => router.push('/account/notifications' as Href)}
            accessibilityLabel="Notifications"
          >
            <Ionicons name="notifications-outline" size={18} color={theme.colors.text} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingHorizontal: horizontalPadding },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Pill tab strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabStrip}
        >
          {chips.map((chip) => {
            const active = activeChip === chip;
            return (
              <Pressable
                key={chip}
                onPress={() => setActiveChip(chip)}
                style={[styles.tab, active && styles.tabActive]}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {chip}
                </Text>
                {active && <View style={styles.tabIndicator} />}
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Featured dark media cards */}
        {featured.length > 0 && (
          <>
            <View style={styles.sectionRow}>
              <Text style={styles.sectionTitle}>
                {activeChip === 'All' ? 'Featured' : activeChip}
              </Text>
              <Text style={styles.sectionHint}>
                {visible.length} categories
              </Text>
            </View>

            {featured.map((item) => (
              <Pressable
                key={item.name}
                style={styles.featureCard}
                onPress={() =>
                  router.push({
                    pathname: '/',
                    params: { category: item.count },
                  } as Href)
                }
              >
                <View style={styles.featureMedia}>
                  <View style={styles.featureBadge}>
                    <Ionicons
                      name={item.icon}
                      size={30}
                      color={theme.colors.orange}
                    />
                  </View>
                </View>

                <View style={styles.featureBody}>
                  <Text style={styles.featureName}>{item.name}</Text>
                  <Text style={styles.featureDesc} numberOfLines={2}>
                    {item.description}
                  </Text>

                  <View style={styles.featureCtaRow}>
                    <Text style={styles.featureCta}>Browse</Text>
                    <Ionicons
                      name="chevron-forward"
                      size={14}
                      color={theme.colors.orange}
                    />
                  </View>
                </View>
              </Pressable>
            ))}
          </>
        )}

        {/* Remaining dark list rows */}
        {rest.length > 0 && (
          <>
            <View style={styles.sectionRow}>
              <Text style={styles.sectionTitle}>All categories</Text>
            </View>

            {rest.map((item) => (
              <Pressable
                key={item.name}
                style={styles.row}
                onPress={() =>
                  router.push({
                    pathname: '/',
                    params: { category: item.count },
                  } as Href)
                }
              >
                <View style={styles.rowThumb}>
                  <Ionicons
                    name={item.icon}
                    size={22}
                    color={theme.colors.orange}
                  />
                </View>

                <View style={styles.rowDetails}>
                  <Text style={styles.rowName}>{item.name}</Text>
                  <Text style={styles.rowDesc} numberOfLines={1}>
                    {item.description}
                  </Text>
                </View>

                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={theme.colors.muted}
                />
              </Pressable>
            ))}
          </>
        )}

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
  topStrip: {
    backgroundColor: theme.colors.background,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  topStripRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  topTitle: {
    color: theme.colors.text,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  topSubtitle: {
    color: theme.colors.secondary,
    fontSize: 11,
    marginTop: 3,
  },
  topIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    paddingTop: 6,
    paddingBottom: 40,
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
  },
  tabStrip: { gap: 8, paddingVertical: 14 },
  tab: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 30,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    position: 'relative',
  },
  tabActive: {
    backgroundColor: theme.colors.orange,
    borderColor: theme.colors.orange,
  },
  tabText: { color: theme.colors.secondary, fontSize: 11, fontWeight: '800' },
  tabTextActive: { color: '#FFFFFF' },
  tabIndicator: {
    position: 'absolute',
    bottom: -6,
    left: 14,
    right: 14,
    height: 3,
    borderRadius: 2,
    backgroundColor: theme.colors.orangeDark,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 16, fontWeight: '900', color: theme.colors.text },
  sectionHint: { fontSize: 11, color: theme.colors.secondary },
  featureCard: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.hairline,
    overflow: 'hidden',
    marginBottom: 14,
    ...theme.shadow.card,
  },
  featureMedia: {
    height: 130,
    backgroundColor: theme.colors.imageBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureBadge: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: theme.colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureBody: { padding: 14 },
  featureName: { color: theme.colors.text, fontSize: 15, fontWeight: '900' },
  featureDesc: {
    color: theme.colors.secondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  featureCtaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 10,
  },
  featureCta: { color: theme.colors.orange, fontSize: 12, fontWeight: '900' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.hairline,
    padding: 12,
    marginBottom: 10,
    ...theme.shadow.card,
  },
  rowThumb: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: theme.colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowDetails: { flex: 1, marginLeft: 12 },
  rowName: { color: theme.colors.text, fontSize: 14, fontWeight: '800' },
  rowDesc: { color: theme.colors.secondary, fontSize: 11, marginTop: 3 },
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