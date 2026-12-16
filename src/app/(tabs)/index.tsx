import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { theme } from '../../constants/theme';

type Category = { id: string; name: string; slug: string };
type Seller = { full_name: string | null; seller_verified: boolean };
type Media = {
  id: string;
  media_url: string;
  media_type: 'image' | 'video';
  sort_order: number;
};
type Listing = {
  id: string;
  title: string;
  description: string;
  price: number;
  currency: string;
  item_condition: string;
  county: string;
  town: string;
  specific_location: string | null;
  category_id: string;
  created_at: string;
  categories: { name: string } | null;
  profiles: Seller | Seller[] | null;
  listing_media: Media[] | null;
};

const formatPrice = (price: number) =>
  `KSh ${Number(price).toLocaleString('en-KE')}`;

const conditionLabel = (condition: string) => {
  const labels: Record<string, string> = {
    new: 'Brand new',
    like_new: 'Like new',
    used: 'Used',
    refurbished: 'Refurbished',
  };
  return labels[condition] || condition;
};

const getSeller = (seller: Listing['profiles']): Seller | null => {
  if (Array.isArray(seller)) return seller[0] || null;
  return seller;
};

const getInitials = (title: string) =>
  title
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();

const categoryIcon = (name: string): keyof typeof Ionicons.glyphMap => {
  const n = name.toLowerCase();
  if (n.includes('furniture')) return 'bed-outline';
  if (n.includes('electronic') || n.includes('phone') || n.includes('tablet'))
    return 'phone-portrait-outline';
  if (n.includes('appliance')) return 'tv-outline';
  if (n.includes('fashion') || n.includes('clothing')) return 'shirt-outline';
  if (n.includes('vehicle') || n.includes('car')) return 'car-sport-outline';
  if (n.includes('sport')) return 'bicycle-outline';
  if (n.includes('home')) return 'home-outline';
  return 'grid-outline';
};

export default function HomeScreen() {
  const { width } = useWindowDimensions();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const columns = width >= 1100 ? 4 : width >= 700 ? 3 : 2;
  const horizontalPadding = width >= 1100 ? 32 : 16;
  const gap = theme.layout.cardGap;

  const contentWidth = Math.min(width, 1264);
  const cardWidth =
    (contentWidth - horizontalPadding * 2 - gap * (columns - 1)) / columns;

  const loadMarketplace = useCallback(async () => {
    setError('');
    try {
      const [categoryResult, listingResult] = await Promise.all([
        supabase
          .from('categories')
          .select('id,name,slug')
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),

        supabase
          .from('listings')
          .select(`
            id,
            title,
            description,
            price,
            currency,
            item_condition,
            county,
            town,
            specific_location,
            category_id,
            created_at,
            categories(name),
            profiles(full_name,seller_verified),
            listing_media(
              id,
              media_url,
              media_type,
              sort_order
            )
          `)
          .eq('status', 'active')
          .order('created_at', { ascending: false })
          .limit(60),
      ]);

      if (categoryResult.error) throw categoryResult.error;
      if (listingResult.error) throw listingResult.error;

      setCategories(categoryResult.data || []);

      const orderedListings = ((listingResult.data || []) as unknown as Listing[])
        .map((listing) => ({
          ...listing,
          listing_media: [...(listing.listing_media || [])].sort(
            (a, b) => a.sort_order - b.sort_order,
          ),
        }));

      setProducts(orderedListings);
    } catch (err: any) {
      console.error('Fast Store marketplace error:', err);
      setError(err?.message || 'Unable to load products. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadMarketplace();
  }, [loadMarketplace]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadMarketplace();
  }, [loadMarketplace]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();

    return products.filter((product) => {
      const categoryName = product.categories?.name || '';
      const matchesCategory =
        selectedCategory === 'All' || categoryName === selectedCategory;

      const seller = getSeller(product.profiles);

      const location = [
        product.specific_location,
        product.town,
        product.county,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      const matchesSearch =
        !query ||
        product.title.toLowerCase().includes(query) ||
        product.description.toLowerCase().includes(query) ||
        categoryName.toLowerCase().includes(query) ||
        location.includes(query) ||
        (seller?.full_name || '').toLowerCase().includes(query);

      return matchesCategory && matchesSearch;
    });
  }, [products, search, selectedCategory]);

  const topDeals = useMemo(
    () => (search.trim() ? [] : products.slice(0, 6)),
    [products, search],
  );

  const openProduct = (id: string) => {
    router.push({ pathname: '/product/[id]', params: { id } } as Href);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Sticky dark SnapTube-style header */}
      <View style={styles.stickyHeader}>
        <View style={styles.headerRow}>
          <Text style={styles.brand}>
            Fast<Text style={styles.brandOrange}> Store</Text>
          </Text>

          <View style={styles.headerActions}>
            <Pressable
              style={styles.iconButton}
              onPress={() => router.push('/account/notifications' as Href)}
              accessibilityLabel="Notifications"
            >
              <Ionicons name="notifications-outline" size={19} color={theme.colors.text} />
            </Pressable>

            <Pressable
              style={styles.iconButton}
              onPress={() => router.push('/(tabs)/profile' as Href)}
              accessibilityLabel="Account"
            >
              <Ionicons name="person-outline" size={18} color={theme.colors.text} />
            </Pressable>
          </View>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={theme.colors.muted} style={styles.searchIcon} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search for items..."
            placeholderTextColor={theme.colors.muted}
            style={styles.searchInput}
            returnKeyType="search"
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')}>
              <Text style={styles.clearSearch}>Clear</Text>
            </Pressable>
          )}
        </View>

        {/* Pill tab strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabStrip}
        >
          {['All', ...categories.map((c) => c.name)].map((category) => {
            const active = selectedCategory === category;
            const icon =
              category === 'All' ? 'apps-outline' : categoryIcon(category);

            return (
              <Pressable
                key={category}
                onPress={() => setSelectedCategory(category)}
                style={[styles.tab, active && styles.tabActive]}
              >
                <Ionicons
                  name={icon}
                  size={14}
                  color={active ? '#FFFFFF' : theme.colors.secondary}
                />
                <Text style={[styles.tabText, active && styles.tabTextActive]} numberOfLines={1}>
                  {category}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: horizontalPadding },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.orange}
            colors={[theme.colors.orange]}
          />
        }
      >
        {/* Hero strip */}
        <View style={styles.hero}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>Sell Your Items{'\n'}Quickly & Easily</Text>
            <Pressable
              style={styles.heroButton}
              onPress={() => router.push('/(tabs)/sell' as Href)}
            >
              <Text style={styles.heroButtonText}>Start Selling</Text>
              <Ionicons name="arrow-forward" size={14} color={theme.colors.orangeDark} />
            </Pressable>
          </View>
          <View style={styles.heroDeco} />
        </View>

        {/* Top Deals carousel */}
        {!loading && !error && topDeals.length > 0 && (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Top Deals</Text>
              <Text style={styles.sectionHint}>Newest listings</Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.dealsList}
            >
              {topDeals.map((product) => {
                const firstImage = product.listing_media?.find(
                  (m) => m.media_type === 'image',
                );

                return (
                  <Pressable
                    key={`deal-${product.id}`}
                    onPress={() => openProduct(product.id)}
                    style={styles.dealCard}
                  >
                    <View style={styles.dealImage}>
                      {firstImage ? (
                        <Image
                          source={{ uri: firstImage.media_url }}
                          style={styles.productPhoto}
                          contentFit="cover"
                          transition={200}
                        />
                      ) : (
                        <View style={styles.imagePlaceholder}>
                          <Text style={styles.productInitials}>
                            {getInitials(product.title)}
                          </Text>
                        </View>
                      )}
                    </View>
                    <View style={styles.dealInfo}>
                      <Text style={styles.dealName} numberOfLines={1}>
                        {product.title}
                      </Text>
                      <Text style={styles.dealPrice}>
                        {formatPrice(Number(product.price))}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        )}

        {/* Product grid */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>
              {search ? 'Search results' : 'Recently listed'}
            </Text>
            <Text style={styles.sectionSubtitle}>
              {loading
                ? 'Loading marketplace...'
                : `${filteredProducts.length} products available`}
            </Text>
          </View>
        </View>

        {loading && !refreshing ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color={theme.colors.orange} />
            <Text style={styles.loadingText}>Loading available products...</Text>
          </View>
        ) : error ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>Unable to load products</Text>
            <Text style={styles.emptyDescription}>{error}</Text>
            <Pressable style={styles.retryButton} onPress={loadMarketplace}>
              <Text style={styles.retryButtonText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.productGrid}>
            {filteredProducts.map((product) => {
              const seller = getSeller(product.profiles);
              const firstImage = product.listing_media?.find(
                (m) => m.media_type === 'image',
              );

              return (
                <Pressable
                  key={product.id}
                  onPress={() => openProduct(product.id)}
                  style={[styles.productCard, { width: cardWidth }]}
                >
                  <View
                    style={[
                      styles.productImage,
                      { height: cardWidth * theme.layout.cardImageRatio },
                    ]}
                  >
                    {firstImage ? (
                      <Image
                        source={{ uri: firstImage.media_url }}
                        style={styles.productPhoto}
                        contentFit="cover"
                        transition={200}
                      />
                    ) : (
                      <View style={styles.imagePlaceholder}>
                        <Text style={styles.productInitials}>
                          {getInitials(product.title)}
                        </Text>
                      </View>
                    )}

                    <View style={styles.conditionBadge}>
                      <Text style={styles.conditionText}>
                        {conditionLabel(product.item_condition)}
                      </Text>
                    </View>

                    {product.listing_media?.some((m) => m.media_type === 'video') && (
                      <View style={styles.videoBadge}>
                        <Ionicons name="play" size={10} color="#FFFFFF" />
                        <Text style={styles.videoBadgeText}>Video</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.productInfo}>
                    <Text style={styles.productName} numberOfLines={2}>
                      {product.title}
                    </Text>
                    <Text style={styles.productPrice}>
                      {formatPrice(Number(product.price))}
                    </Text>
                    <Text style={styles.productLocation} numberOfLines={1}>
                      {[product.town, product.county].filter(Boolean).join(', ')}
                    </Text>
                    <View style={styles.sellerRow}>
                      <Text style={styles.sellerName} numberOfLines={1}>
                        {seller?.full_name || 'Fast Store seller'}
                      </Text>
                      {seller?.seller_verified && (
                        <Text style={styles.verifiedBadge}>Verified</Text>
                      )}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {!loading && !error && filteredProducts.length === 0 && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No products found</Text>
            <Text style={styles.emptyDescription}>
              There are no matching approved listings yet. Try another search or category.
            </Text>
            <Pressable
              onPress={() => {
                setSearch('');
                setSelectedCategory('All');
              }}
            >
              <Text style={styles.resetText}>Clear filters</Text>
            </Pressable>
          </View>
        )}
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
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  container: { flex: 1 },
  stickyHeader: {
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.layout.screenPadding,
    paddingTop: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
    ...theme.shadow.sticky,
    zIndex: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  brand: { fontSize: 22, fontWeight: '900', color: theme.colors.text, letterSpacing: -0.8 },
  brandOrange: { color: theme.colors.orange },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconButton: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: theme.colors.surface,
    borderWidth: 1, borderColor: theme.colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  searchBox: {
    height: theme.layout.searchBarHeight,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1, borderColor: theme.colors.border,
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 14,
  },
  searchIcon: { marginRight: 8 },
  searchInput: { flex: 1, color: theme.colors.text, fontSize: 13, outlineStyle: 'none' } as any,
  clearSearch: { color: theme.colors.orangeDark, fontWeight: '700', fontSize: 12 },
  tabStrip: { gap: 8, paddingTop: 10, paddingBottom: 4 },
  tab: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 30,
    backgroundColor: theme.colors.surface,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  tabActive: { backgroundColor: theme.colors.orange, borderColor: theme.colors.orange },
  tabText: { color: theme.colors.secondary, fontSize: 11, fontWeight: '800' },
  tabTextActive: { color: '#FFFFFF' },
  content: { width: '100%', maxWidth: 1264, alignSelf: 'center', paddingTop: 14, paddingBottom: 110 },
  hero: {
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.lg,
    padding: 18,
    minHeight: 130,
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 22,
  },
  heroTitle: { fontSize: 20, lineHeight: 26, fontWeight: '900', color: '#FFFFFF' },
  heroButton: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14, paddingVertical: 9,
    borderRadius: 8, alignSelf: 'flex-start', marginTop: 12,
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  heroButtonText: { color: theme.colors.orangeDark, fontWeight: '900', fontSize: 12 },
  heroDeco: {
    position: 'absolute', right: -40, top: -30,
    width: 160, height: 160, borderRadius: 80,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  sectionHeader: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', marginBottom: 12,
  },
  sectionTitle: { fontSize: 16, fontWeight: '900', color: theme.colors.text },
  sectionSubtitle: { fontSize: 11, color: theme.colors.secondary, marginTop: 3 },
  sectionHint: { fontSize: 11, color: theme.colors.secondary },
  dealsList: { gap: 12, paddingBottom: 22 },
  dealCard: {
    width: 150, backgroundColor: theme.colors.card,
    borderWidth: 1, borderColor: theme.colors.hairline,
    borderRadius: theme.radius.md, overflow: 'hidden',
    ...theme.shadow.card,
  },
  dealImage: { height: 110, backgroundColor: theme.colors.imageBg },
  dealInfo: { padding: 9 },
  dealName: { color: theme.colors.text, fontSize: 11, fontWeight: '700' },
  dealPrice: { color: theme.colors.price, fontSize: 13, fontWeight: '900', marginTop: 4 },
  productGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.layout.cardGap, marginBottom: 20 },
  productCard: {
    backgroundColor: theme.colors.card,
    borderWidth: 1, borderColor: theme.colors.hairline,
    borderRadius: theme.radius.md, overflow: 'hidden',
    ...theme.shadow.card,
  },
  productImage: { position: 'relative', backgroundColor: theme.colors.imageBg },
  productPhoto: { width: '100%', height: '100%' },
  imagePlaceholder: {
    flex: 1, justifyContent: 'center', alignItems: 'center',
    backgroundColor: theme.colors.imageBg,
  },
  productInitials: { fontSize: 32, fontWeight: '900', color: theme.colors.muted },
  conditionBadge: {
    position: 'absolute', bottom: 8, left: 8,
    backgroundColor: theme.colors.overlay,
    borderRadius: 5, paddingHorizontal: 7, paddingVertical: 4,
  },
  conditionText: { color: '#FFFFFF', fontSize: 8, fontWeight: '800' },
  videoBadge: {
    position: 'absolute', top: 8, right: 8,
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 4, paddingHorizontal: 6, paddingVertical: 4,
  },
  videoBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  productInfo: { padding: 11 },
  productName: {
    color: theme.colors.text, fontSize: 12, lineHeight: 17,
    fontWeight: '700', minHeight: 34,
  },
  productPrice: { fontSize: 15, fontWeight: '900', color: theme.colors.price, marginTop: 8 },
  productLocation: { fontSize: 10, color: theme.colors.secondary, marginTop: 6 },
  sellerRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 8, flexWrap: 'wrap' },
  sellerName: { color: theme.colors.secondary, fontSize: 9, fontWeight: '600', flexShrink: 1 },
  verifiedBadge: {
    backgroundColor: theme.colors.greenLight, color: theme.colors.green,
    overflow: 'hidden', paddingHorizontal: 5, paddingVertical: 3,
    borderRadius: 4, fontSize: 8, fontWeight: '800',
  },
  loadingState: { alignItems: 'center', paddingVertical: 55 },
  loadingText: { color: theme.colors.secondary, fontSize: 12, marginTop: 12 },
  emptyState: { alignItems: 'center', paddingVertical: 50, paddingHorizontal: 20 },
  emptyTitle: { color: theme.colors.text, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  emptyDescription: {
    color: theme.colors.secondary, fontSize: 12,
    marginTop: 8, textAlign: 'center', lineHeight: 19,
  },
  resetText: { color: theme.colors.orangeDark, fontWeight: '800', marginTop: 15 },
  retryButton: {
    backgroundColor: theme.colors.orange,
    paddingHorizontal: 20, paddingVertical: 11,
    borderRadius: 7, marginTop: 18,
  },
  retryButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  fab: {
    position: 'absolute', right: 18, bottom: 22,
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: theme.colors.orange,
    alignItems: 'center', justifyContent: 'center',
    ...theme.shadow.sticky,
  },
});