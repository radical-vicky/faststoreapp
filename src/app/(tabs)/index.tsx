import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { theme } from '../../constants/theme';

type Category = { id: string; name: string; slug: string };
type Seller = { full_name: string | null; seller_verified: boolean };
type Media = { id: string; media_url: string; media_type: 'image' | 'video'; sort_order: number };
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

const BRAND_ICON = require('../../../assets/images/splash-icon.png');
const SELL_BANNER = require('../../../assets/images/sell-banner.png');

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
  if (n.includes('property') || n.includes('land')) return 'business-outline';
  return 'grid-outline';
};

const categoryTint = (name: string): { bg: string; fg: string } => {
  const n = name.toLowerCase();
  if (n.includes('furniture')) return { bg: '#FFF1E6', fg: '#D95E00' };
  if (n.includes('electronic') || n.includes('phone') || n.includes('tablet'))
    return { bg: '#E8F1FF', fg: '#2F6FED' };
  if (n.includes('appliance')) return { bg: '#E9F6FB', fg: '#0E7C99' };
  if (n.includes('fashion') || n.includes('clothing'))
    return { bg: '#FDECF3', fg: '#C2255C' };
  if (n.includes('vehicle') || n.includes('car'))
    return { bg: '#EEF0FF', fg: '#4B4FD6' };
  if (n.includes('home')) return { bg: '#EAF7EF', fg: '#12A150' };
  if (n.includes('property') || n.includes('land'))
    return { bg: '#FFF6E0', fg: '#B7791F' };
  return { bg: '#F2F2F5', fg: '#5C5C66' };
};

/** Hard-coded category photos for the rail. */
const CATEGORY_IMAGE: Record<string, string> = {
  furniture: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=400&q=80',
  electronics: 'https://images.unsplash.com/photo-1498049794561-7780e7231661?w=400&q=80',
  phones: 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=400&q=80',
  appliance: 'https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?w=400&q=80',
  appliances: 'https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?w=400&q=80',
  fashion: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=400&q=80',
  clothing: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=400&q=80',
  vehicle: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=400&q=80',
  vehicles: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=400&q=80',
  car: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=400&q=80',
  sport: 'https://images.unsplash.com/photo-1517649763962-0c623066013b?w=400&q=80',
  sports: 'https://images.unsplash.com/photo-1517649763962-0c623066013b?w=400&q=80',
  home: 'https://images.unsplash.com/photo-1567016432779-094069958ea5?w=400&q=80',
  property: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=400&q=80',
  land: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=400&q=80',
};

const categoryPhotoFor = (name: string): string | null => {
  const n = name.toLowerCase();
  for (const key of Object.keys(CATEGORY_IMAGE)) {
    if (n.includes(key)) return CATEGORY_IMAGE[key];
  }
  return null;
};

export default function HomeScreen() {
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ category?: string }>();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const horizontalPadding = 18;
  const gap = 12;
  const columns = width >= 1100 ? 4 : width >= 700 ? 3 : 2;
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
            listing_media(id,media_url,media_type,sort_order)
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

  // Apply incoming `category` param from Categories screen
  useEffect(() => {
    const requested = Array.isArray(params.category)
      ? params.category[0]
      : params.category;
    if (!requested) return;
    if (requested !== selectedCategory) {
      setSelectedCategory(requested);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.category]);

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
    () =>
      search.trim() || selectedCategory !== 'All' ? [] : products.slice(0, 6),
    [products, search, selectedCategory],
  );

  // Fallback: first image per category from listings
  const categoryImages = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of products) {
      const name = p.categories?.name || '';
      if (!name || map[name]) continue;
      const img = p.listing_media?.find((m) => m.media_type === 'image');
      if (img?.media_url) map[name] = img.media_url;
    }
    return map;
  }, [products]);

  const openProduct = (id: string) => {
    router.push({ pathname: '/product/[id]', params: { id } } as Href);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Sticky header */}
      <View style={styles.stickyHeader}>
        <View style={styles.headerRow}>
          <View style={styles.brandRow}>
            <View style={styles.brandIconWrap}>
              <Image source={BRAND_ICON} style={styles.brandIcon} resizeMode="cover" />
            </View>
            <Text style={styles.brand}>
              Fast<Text style={styles.brandOrange}> Store</Text>
            </Text>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              style={styles.iconButton}
              onPress={() => router.push('/account/notifications' as Href)}
              accessibilityLabel="Notifications"
            >
              <Ionicons name="notifications-outline" size={20} color={theme.colors.text} />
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
            <Pressable onPress={() => setSearch('')} hitSlop={10}>
              <Ionicons name="close-circle" size={18} color={theme.colors.muted} />
            </Pressable>
          )}
        </View>

        {/* Category rail — hard-coded photos first, dynamic fallback second */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catRail}
        >
          {['All', ...categories.map((c) => c.name)].map((category) => {
            const active = selectedCategory === category;
            const tint = category === 'All' ? null : categoryTint(category);
            const photo =
              category === 'All'
                ? null
                : categoryPhotoFor(category) ?? categoryImages[category] ?? null;
            return (
              <Pressable
                key={category}
                onPress={() => setSelectedCategory(category)}
                style={styles.catItem}
              >
                <View
                  style={[
                    styles.catIconCircle,
                    {
                      backgroundColor: active
                        ? theme.colors.orange
                        : tint?.bg ?? theme.colors.elevatedHigh,
                    },
                  ]}
                >
                  {photo ? (
                    <Image
                      source={{ uri: photo }}
                      style={styles.catPhoto}
                      resizeMode="cover"
                    />
                  ) : (
                    <Ionicons
                      name={category === 'All' ? 'apps-outline' : categoryIcon(category)}
                      size={20}
                      color={active ? '#FFFFFF' : tint?.fg ?? theme.colors.secondary}
                    />
                  )}
                </View>
                <Text
                  style={[styles.catLabel, active && styles.catLabelActive]}
                  numberOfLines={1}
                >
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
        {/* Hero */}
        {selectedCategory === 'All' && !search.trim() && (
          <View style={styles.hero}>
            <Image source={SELL_BANNER} style={styles.heroImage} resizeMode="cover" />
            <View style={styles.heroOverlay} pointerEvents="none" />

            <View style={styles.heroContent}>
              <Text style={styles.heroTitle}>
                Sell Your Items{'\n'}Quickly & Easily
              </Text>
              <Pressable
                style={styles.heroButton}
                onPress={() => router.push('/(tabs)/sell' as Href)}
              >
                <Text style={styles.heroButtonText}>Start Selling</Text>
                <Ionicons name="arrow-forward" size={14} color={theme.colors.orangeDark} />
              </Pressable>
            </View>
          </View>
        )}

        {/* Top Deals */}
        {!loading && !error && topDeals.length > 0 && (
          <>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Top Deals</Text>
              <Pressable
                onPress={() => router.push('/deals' as Href)}
                style={styles.seeAllRow}
              >
                <Text style={styles.seeAllText}>See All</Text>
                <Ionicons name="chevron-forward" size={14} color={theme.colors.orangeDark} />
              </Pressable>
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
                const seller = getSeller(product.profiles);

                return (
                  <Pressable
                    key={`deal-${product.id}`}
                    onPress={() => openProduct(product.id)}
                    style={styles.dealCard}
                  >
                    <View style={styles.dealPoster}>
                      {firstImage ? (
                        <Image
                          source={{ uri: firstImage.media_url }}
                          style={styles.dealImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={styles.imagePlaceholder}>
                          <Text style={styles.productInitials}>
                            {getInitials(product.title)}
                          </Text>
                        </View>
                      )}
                      <View style={styles.dealBadge}>
                        <Text style={styles.dealBadgeText}>
                          {conditionLabel(product.item_condition)}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.dealName} numberOfLines={1}>
                      {product.title}
                    </Text>
                    <Text style={styles.dealPrice}>
                      {formatPrice(Number(product.price))}
                    </Text>
                    <Text style={styles.dealSeller} numberOfLines={1}>
                      {seller?.full_name || 'Fast Store seller'}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        )}

        {/* Product grid */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {search
              ? 'Search results'
              : selectedCategory !== 'All'
                ? selectedCategory
                : 'Recently listed'}
          </Text>
          {!loading && !error && (
            <Text style={styles.sectionCount}>
              {filteredProducts.length}{' '}
              {filteredProducts.length === 1 ? 'item' : 'items'}
            </Text>
          )}
        </View>

        {loading && !refreshing ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color={theme.colors.orange} />
            <Text style={styles.loadingText}>Loading available products...</Text>
          </View>
        ) : error ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="cloud-offline-outline" size={28} color={theme.colors.orangeDark} />
            </View>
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
                  <View style={styles.productPoster}>
                    {firstImage ? (
                      <Image
                        source={{ uri: firstImage.media_url }}
                        style={styles.productPhoto}
                        resizeMode="cover"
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
                  </View>

                  <Text style={styles.productName} numberOfLines={2}>
                    {product.title}
                  </Text>

                  <Text style={styles.productPrice}>
                    {formatPrice(Number(product.price))}
                  </Text>

                  <View style={styles.locationRow}>
                    <Ionicons name="location-outline" size={11} color={theme.colors.muted} />
                    <Text style={styles.productLocation} numberOfLines={1}>
                      {[product.town, product.county].filter(Boolean).join(', ')}
                    </Text>
                  </View>

                  <View style={styles.sellerRow}>
                    <Text style={styles.sellerName} numberOfLines={1}>
                      {seller?.full_name || 'Fast Store seller'}
                    </Text>
                    {seller?.seller_verified && (
                      <View style={styles.verifiedBadge}>
                        <Ionicons name="checkmark-circle" size={10} color={theme.colors.green} />
                        <Text style={styles.verifiedText}>Verified</Text>
                      </View>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {!loading && !error && filteredProducts.length === 0 && (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconWrap}>
              <Ionicons
                name={selectedCategory !== 'All' ? 'pricetag-outline' : 'search-outline'}
                size={28}
                color={theme.colors.orangeDark}
              />
            </View>
            <Text style={styles.emptyTitle}>
              {selectedCategory !== 'All'
                ? `No ${selectedCategory} listings yet`
                : 'No products found'}
            </Text>
            <Text style={styles.emptyDescription}>
              {selectedCategory !== 'All'
                ? `There are no active listings in ${selectedCategory} right now. Try another category or check back soon.`
                : 'There are no matching approved listings yet. Try another search or category.'}
            </Text>
            <Pressable
              style={styles.resetButton}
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
    backgroundColor: theme.colors.surface,
    paddingTop: 10,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
    ...theme.shadow.card,
    zIndex: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandIcon: { width: '100%', height: '100%' },
  brand: {
    fontSize: 22,
    fontWeight: '900',
    color: theme.colors.text,
    letterSpacing: -0.7,
  },
  brandOrange: { color: theme.colors.orange },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconButton: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: theme.colors.elevatedHigh,
    alignItems: 'center', justifyContent: 'center',
  },

  searchBox: {
    height: 46,
    backgroundColor: theme.colors.elevatedHigh,
    borderRadius: theme.radius.lg,
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 14,
    marginHorizontal: 18,
    marginBottom: 12,
  },
  searchIcon: { marginRight: 8 },
  searchInput: {
    flex: 1,
    color: theme.colors.text,
    fontSize: 14,
    outlineStyle: 'none',
  } as any,

  catRail: { gap: 14, paddingHorizontal: 18, paddingBottom: 6 },
  catItem: { alignItems: 'center', width: 64 },
  catIconCircle: {
    width: 52, height: 52, borderRadius: 26,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 6,
    overflow: 'hidden',
  },
  catPhoto: { width: '100%', height: '100%' },
  catLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: theme.colors.secondary,
    textAlign: 'center',
  },
  catLabelActive: { color: theme.colors.orangeDark, fontWeight: '800' },

  content: {
    width: '100%',
    maxWidth: 1264,
    alignSelf: 'center',
    paddingTop: 14,
    paddingBottom: 110,
  },

  hero: {
    width: '100%',
    height: 170,
    borderRadius: theme.radius.xl,
    overflow: 'hidden',
    marginBottom: 22,
    backgroundColor: theme.colors.orange,
    position: 'relative',
    ...theme.shadow.card,
  },
  heroImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  heroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.15)',
  },
  heroContent: {
    flex: 1,
    justifyContent: 'space-between',
    padding: 18,
    maxWidth: '65%',
  },
  heroTitle: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  heroButton: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: theme.radius.pill,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroButtonText: {
    color: theme.colors.orangeDark,
    fontWeight: '900',
    fontSize: 12.5,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: theme.colors.text,
    letterSpacing: -0.3,
  },
  sectionCount: {
    fontSize: 11,
    color: theme.colors.secondary,
    fontWeight: '700',
  },
  seeAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  seeAllText: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.orangeDark,
  },

  dealsList: { gap: 12, paddingBottom: 22 },
  dealCard: { width: 146 },
  dealPoster: {
    width: 146,
    height: 200,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: theme.colors.imageBg,
    position: 'relative',
  },
  dealImage: { width: '100%', height: '100%' },
  dealBadge: {
    position: 'absolute', bottom: 8, left: 8,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 7, paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  dealBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  dealName: {
    fontSize: 12.5,
    fontWeight: '800',
    color: theme.colors.text,
    marginTop: 8,
  },
  dealPrice: {
    fontSize: 14,
    fontWeight: '900',
    color: theme.colors.price,
    marginTop: 3,
  },
  dealSeller: {
    fontSize: 10,
    color: theme.colors.secondary,
    marginTop: 2,
  },

  productGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 20,
  },
  productCard: {
    paddingBottom: 8,
  },
  productPoster: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: theme.colors.imageBg,
    position: 'relative',
    marginBottom: 10,
  },
  productPhoto: { width: '100%', height: '100%' },
  imagePlaceholder: {
    flex: 1, justifyContent: 'center', alignItems: 'center',
    backgroundColor: theme.colors.imageBg,
  },
  productInitials: {
    fontSize: 26, fontWeight: '900', color: theme.colors.muted,
  },
  conditionBadge: {
    position: 'absolute', bottom: 8, left: 8,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: theme.radius.pill,
    paddingHorizontal: 8, paddingVertical: 3,
  },
  conditionText: { color: '#FFFFFF', fontSize: 8.5, fontWeight: '800' },

  productName: {
    color: theme.colors.text,
    fontSize: 12.5, lineHeight: 17,
    fontWeight: '800',
    minHeight: 34,
  },
  productPrice: {
    fontSize: 15, fontWeight: '900',
    color: theme.colors.price,
    marginTop: 4,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3, marginTop: 4,
  },
  productLocation: {
    fontSize: 10, color: theme.colors.secondary, flexShrink: 1,
  },
  sellerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5, marginTop: 6, flexWrap: 'wrap',
  },
  sellerName: {
    color: theme.colors.secondary,
    fontSize: 9.5, fontWeight: '600',
    flexShrink: 1,
  },
  verifiedBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 2,
    backgroundColor: theme.colors.greenLight,
    paddingHorizontal: 5, paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  verifiedText: {
    color: theme.colors.green,
    fontSize: 8, fontWeight: '800',
  },

  loadingState: { alignItems: 'center', paddingVertical: 55 },
  loadingText: {
    color: theme.colors.secondary,
    fontSize: 12, marginTop: 12,
  },
  emptyState: {
    alignItems: 'center', paddingVertical: 50, paddingHorizontal: 20,
  },
  emptyIconWrap: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    color: theme.colors.text, fontSize: 17,
    fontWeight: '800', textAlign: 'center',
  },
  emptyDescription: {
    color: theme.colors.secondary, fontSize: 12,
    marginTop: 8, textAlign: 'center', lineHeight: 19,
  },
  resetButton: {
    marginTop: 16,
    paddingHorizontal: 18, paddingVertical: 9,
    backgroundColor: theme.colors.orangeSoft,
    borderRadius: theme.radius.pill,
  },
  resetText: {
    color: theme.colors.orangeDark,
    fontWeight: '800', fontSize: 12,
  },
  retryButton: {
    backgroundColor: theme.colors.orange,
    paddingHorizontal: 22, paddingVertical: 12,
    borderRadius: theme.radius.pill, marginTop: 18,
  },
  retryButtonText: {
    color: '#FFFFFF', fontSize: 12, fontWeight: '800',
  },

  fab: {
    position: 'absolute', right: 18, bottom: 22,
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: theme.colors.orange,
    alignItems: 'center', justifyContent: 'center',
    ...theme.shadow.sticky,
  },
});