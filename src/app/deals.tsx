import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { supabase } from '../lib/supabase';
import { theme } from '../constants/theme';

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
  created_at: string;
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

export default function DealsScreen() {
  const { width } = useWindowDimensions();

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

  const loadDeals = useCallback(async () => {
    setError('');
    try {
      const { data, error: queryError } = await supabase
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
          created_at,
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
        .limit(120);

      if (queryError) throw queryError;

      const ordered = ((data || []) as unknown as Listing[]).map((listing) => ({
        ...listing,
        listing_media: [...(listing.listing_media || [])].sort(
          (a, b) => a.sort_order - b.sort_order,
        ),
      }));

      setProducts(ordered);
    } catch (err: any) {
      console.error('Deals load error:', err);
      setError(err?.message || 'Unable to load deals. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDeals();
  }, [loadDeals]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadDeals();
  }, [loadDeals]);

  const openProduct = (id: string) => {
    router.push({ pathname: '/product/[id]', params: { id } } as Href);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace('/(tabs)' as Href)
          }
          style={styles.backButton}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
          <Text style={styles.back}>Back</Text>
        </Pressable>

        <Text style={styles.kicker}>TOP DEALS</Text>
        <Text style={styles.title}>All Deals</Text>
        <Text style={styles.subtitle}>
          {products.length} {products.length === 1 ? 'item' : 'items'} currently on the marketplace
        </Text>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingHorizontal: horizontalPadding },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.orange}
            colors={[theme.colors.orange]}
          />
        }
      >
        {loading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color={theme.colors.orange} />
            <Text style={styles.loadingText}>Loading deals...</Text>
          </View>
        ) : error ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="cloud-offline-outline" size={28} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.emptyTitle}>Unable to load deals</Text>
            <Text style={styles.emptyDescription}>{error}</Text>
            <Pressable style={styles.retryButton} onPress={loadDeals}>
              <Text style={styles.retryButtonText}>Try again</Text>
            </Pressable>
          </View>
        ) : products.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="pricetag-outline" size={28} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.emptyTitle}>No deals yet</Text>
            <Text style={styles.emptyDescription}>
              Active listings will appear here as they're posted.
            </Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {products.map((product) => {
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
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  container: { flex: 1 },

  /* Header */
  header: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
    ...theme.shadow.card,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingRight: 8,
  },
  back: { color: theme.colors.text, fontSize: 13, fontWeight: '800' },
  kicker: {
    color: theme.colors.orangeDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
    marginTop: 6,
    marginBottom: 2,
  },
  title: {
    color: theme.colors.text,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  subtitle: {
    color: theme.colors.secondary,
    fontSize: 12.5,
    marginTop: 4,
  },

  content: {
    width: '100%',
    maxWidth: 1264,
    alignSelf: 'center',
    paddingTop: 14,
    paddingBottom: 60,
  },

  /* Grid — same movie-poster style as Home */
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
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
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.imageBg,
  },
  productInitials: {
    fontSize: 26,
    fontWeight: '900',
    color: theme.colors.muted,
  },
  conditionBadge: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: theme.radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  conditionText: { color: '#FFFFFF', fontSize: 8.5, fontWeight: '800' },

  productName: {
    color: theme.colors.text,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '800',
    minHeight: 34,
  },
  productPrice: {
    fontSize: 15,
    fontWeight: '900',
    color: theme.colors.price,
    marginTop: 4,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 4,
  },
  productLocation: {
    fontSize: 10,
    color: theme.colors.secondary,
    flexShrink: 1,
  },
  sellerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
    flexWrap: 'wrap',
  },
  sellerName: {
    color: theme.colors.secondary,
    fontSize: 9.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: theme.colors.greenLight,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
  },
  verifiedText: {
    color: theme.colors.green,
    fontSize: 8,
    fontWeight: '800',
  },

  /* States */
  loadingState: {
    alignItems: 'center',
    paddingVertical: 55,
  },
  loadingText: {
    color: theme.colors.secondary,
    fontSize: 12,
    marginTop: 12,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 50,
    paddingHorizontal: 20,
  },
  emptyIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyDescription: {
    color: theme.colors.secondary,
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center',
    lineHeight: 19,
  },
  retryButton: {
    backgroundColor: theme.colors.orange,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    marginTop: 18,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
});