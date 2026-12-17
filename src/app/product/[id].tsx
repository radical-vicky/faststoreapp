import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { theme } from '../../constants/theme';

type ListingMedia = {
  id: string;
  media_type: string;
  media_url: string;
  sort_order: number;
};

type SellerProfile = {
  id: string;
  full_name: string | null;
  seller_verified: boolean;
};

type Listing = {
  id: string;
  seller_id: string;
  title: string;
  description: string;
  price: number;
  currency: string;
  item_condition: string;
  quantity: number;
  negotiable: boolean;
  county: string;
  town: string;
  specific_location: string | null;
  location_latitude: number | null;
  location_longitude: number | null;
  fulfillment_method: 'delivery' | 'pickup' | 'both';
  created_at: string;
  categories: { name: string } | null;
  profiles: SellerProfile | null;
  listing_media: ListingMedia[];
};

function showMessage(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

function formatPrice(price: number, currency: string) {
  return `${currency || 'KES'} ${Number(price).toLocaleString('en-KE')}`;
}

function conditionLabel(condition: string) {
  const labels: Record<string, string> = {
    new: 'Brand new',
    like_new: 'Like new',
    used: 'Used',
    refurbished: 'Refurbished',
  };
  return labels[condition] || condition;
}

function fulfillmentLabel(method: Listing['fulfillment_method']) {
  switch (method) {
    case 'delivery':
      return 'Delivery available';
    case 'pickup':
      return 'Pickup available';
    default:
      return 'Delivery and pickup available';
  }
}

function timeAgo(value: string) {
  const then = new Date(value).getTime();
  if (!then) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(value).toLocaleDateString();
}

export default function ProductDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, isLoading: authLoading } = useAuth();

  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedMedia, setSelectedMedia] = useState(0);

  const loadListing = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }

    setLoading(true);

    try {
      const { data, error } = await supabase
        .from('listings')
        .select(`
          id,
          seller_id,
          title,
          description,
          price,
          currency,
          item_condition,
          quantity,
          negotiable,
          county,
          town,
          specific_location,
          location_latitude,
          location_longitude,
          fulfillment_method,
          created_at,
          categories (name),
          listing_media (
            id,
            media_type,
            media_url,
            sort_order
          )
        `)
        .eq('id', id)
        .eq('status', 'active')
        .single();

      if (error) throw error;

      const { data: sellerData, error: sellerError } = await supabase
        .from('public_seller_profiles')
        .select('id, full_name, seller_verified')
        .eq('id', data.seller_id)
        .maybeSingle();

      if (sellerError) {
        console.warn('Public seller profile could not be loaded:', sellerError);
      }

      const normalized = {
        ...data,
        categories: Array.isArray(data.categories)
          ? data.categories[0] ?? null
          : data.categories,
        profiles: sellerData ?? null,
        fulfillment_method: data.fulfillment_method || 'both',
        location_latitude: data.location_latitude ?? null,
        location_longitude: data.location_longitude ?? null,
        listing_media: [...(data.listing_media || [])].sort(
          (a, b) => a.sort_order - b.sort_order
        ),
      } as Listing;

      setListing(normalized);
      setSelectedMedia(0);
    } catch (error) {
      console.error('Product details error:', error);
      setListing(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadListing();
  }, [loadListing]);

  const openMap = async () => {
    if (!listing) return;

    const lat = listing.location_latitude;
    const lng = listing.location_longitude;

    if (
      typeof lat !== 'number' ||
      typeof lng !== 'number' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng)
    ) {
      showMessage(
        'Location unavailable',
        'The seller has not added a map location for this product.'
      );
      return;
    }

    const url = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;

    try {
      await Linking.openURL(url);
    } catch (error) {
      console.error('Open map error:', error);
      showMessage('Unable to open map', 'Please try again.');
    }
  };

  const contactSeller = async () => {
    if (!listing) return;

    if (authLoading) {
      showMessage('Please wait', 'Checking your sign-in status.');
      return;
    }

    const userId = session?.user?.id;

    if (!userId) {
      showMessage(
        'Sign in required',
        'Please sign in to contact this seller.'
      );
      router.push('/(auth)/login' as Href);
      return;
    }

    if (userId === listing.seller_id) {
      showMessage(
        'Your listing',
        'You cannot contact yourself about your own product.'
      );
      return;
    }

    try {
      const { data, error } = await (supabase as any).rpc(
        'start_listing_conversation',
        { p_listing_id: listing.id }
      );

      if (error) throw error;

      if (!data || typeof data !== 'string') {
        throw new Error('Could not start this conversation.');
      }

      router.push({
        pathname: '/messages/[id]',
        params: { id: data },
      } as Href);
    } catch (error: any) {
      console.error('Contact seller error:', error);

      showMessage(
        'Unable to contact seller',
        error?.message || 'Please try again.'
      );
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center} edges={['top']}>
        <ActivityIndicator size="large" color={theme.colors.orange} />
        <Text style={styles.muted}>Loading product...</Text>
      </SafeAreaView>
    );
  }

  if (!listing) {
    return (
      <SafeAreaView style={styles.center} edges={['top']}>
        <Text style={styles.notFoundTitle}>Product unavailable</Text>
        <Text style={styles.muted}>
          This listing may have been removed or is no longer available.
        </Text>
        <Pressable
          style={styles.primaryButton}
          onPress={() => router.replace('/(tabs)')}
        >
          <Text style={styles.primaryButtonText}>Back to discovery</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const activeMedia = listing.listing_media[selectedMedia];
  const sellerName = listing.profiles?.full_name || 'Fast Store seller';
  const hasMapLocation =
    typeof listing.location_latitude === 'number' &&
    typeof listing.location_longitude === 'number';

  const locationText = [listing.town, listing.county].filter(Boolean).join(', ');
  const isOwner = session?.user?.id === listing.seller_id;
  const showActions = !authLoading && !isOwner;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Gallery */}
        <View style={styles.gallery}>
          {activeMedia ? (
            <Image
              source={{ uri: activeMedia.media_url }}
              style={styles.mainImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.noImage}>
              <Text style={styles.noImageText}>No product image</Text>
            </View>
          )}

          <Pressable
            style={styles.backOverlay}
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/(tabs)');
            }}
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
          </Pressable>
        </View>

        {/* Thumbnail strip */}
        {listing.listing_media.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.thumbnailList}
          >
            {listing.listing_media.map((item, index) => (
              <Pressable
                key={item.id}
                onPress={() => setSelectedMedia(index)}
                style={[
                  styles.thumbnail,
                  selectedMedia === index && styles.thumbnailSelected,
                ]}
              >
                <Image
                  source={{ uri: item.media_url }}
                  style={styles.thumbnailImage}
                  resizeMode="cover"
                />
              </Pressable>
            ))}
          </ScrollView>
        )}

        {/* Product summary */}
        <View style={styles.summary}>
          <Text style={styles.title}>{listing.title}</Text>

          {listing.profiles?.seller_verified && (
            <Text style={styles.verifiedText}>Verified Seller</Text>
          )}

          <Text style={styles.price}>
            {formatPrice(listing.price, listing.currency)}
          </Text>

          <Text style={styles.metaText}>
            {locationText || 'Location not provided'}
            {'  ·  '}
            {timeAgo(listing.created_at)}
          </Text>
        </View>

        {/* Product details */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Product Details</Text>

          <Text style={styles.description}>{listing.description}</Text>

          <View style={styles.detailRows}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Condition</Text>
              <Text style={styles.detailValue}>
                {conditionLabel(listing.item_condition)}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Quantity</Text>
              <Text style={styles.detailValue}>{listing.quantity}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Fulfilment</Text>
              <Text style={styles.detailValue}>
                {fulfillmentLabel(listing.fulfillment_method)}
              </Text>
            </View>
            {listing.negotiable && (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Price</Text>
                <Text style={styles.detailValue}>Negotiable</Text>
              </View>
            )}
          </View>
        </View>

        {/* Location */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Location</Text>

          <Text style={styles.location}>
            {[listing.specific_location, listing.town, listing.county]
              .filter(Boolean)
              .join(', ') || 'Location not provided'}
          </Text>

          <Text style={styles.locationHint}>
            The map shows the approximate product location shared by the seller.
          </Text>

          {hasMapLocation && (
            <Pressable style={styles.mapButton} onPress={openMap}>
              <Text style={styles.mapButtonText}>View location on map</Text>
            </Pressable>
          )}
        </View>

        {/* Seller */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Seller</Text>

          <Pressable
            style={styles.sellerRow}
            onPress={() => router.push(`/seller/${listing.seller_id}` as Href)}
          >
            <View style={styles.sellerAvatar}>
              <Text style={styles.sellerInitial}>
                {sellerName.charAt(0).toUpperCase()}
              </Text>
            </View>

            <View style={styles.sellerDetails}>
              <Text style={styles.sellerName}>{sellerName}</Text>
              {listing.profiles?.seller_verified && (
                <Text style={styles.sellerVerifiedText}>Verified Seller</Text>
              )}
            </View>

            <Ionicons name="chevron-forward" size={18} color={theme.colors.muted} />
          </Pressable>
        </View>

        {/* Payment notice */}
        <View style={styles.paymentNotice}>
          <Text style={styles.paymentNoticeTitle}>Pay the seller directly</Text>
          <Text style={styles.paymentNoticeText}>
            {isOwner
              ? 'Buyers arrange payment directly with you. Fast Store does not collect product payments.'
              : 'Discuss the product, availability and collection arrangements directly with the other person. Payments are arranged directly between buyer and seller. Fast Store does not collect product payments.'}
          </Text>
        </View>

        {showActions && <View style={{ height: 110 }} />}
      </ScrollView>

      {/* Sticky bottom actions */}
      {showActions && (
        <View style={styles.bottomBar}>
          <Pressable style={styles.chatButton} onPress={contactSeller}>
            <Text style={styles.chatButtonText}>Chat Seller</Text>
          </Pressable>

          <Pressable
            style={styles.buyButton}
            onPress={() =>
              router.push({
                pathname: '/checkout/[id]',
                params: { id: listing.id },
              } as Href)
            }
          >
            <Text style={styles.buyButtonText}>Buy Now</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  center: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 25,
  },
  content: {
    paddingBottom: 24,
  },
  muted: {
    fontSize: 13,
    lineHeight: 20,
    color: theme.colors.secondary,
    marginTop: 10,
    textAlign: 'center',
    maxWidth: 300,
  },

  /* Gallery */
  gallery: {
    width: '100%',
    height: 380,
    backgroundColor: theme.colors.imageBg,
    position: 'relative',
  },
  mainImage: { width: '100%', height: '100%' },
  noImage: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noImageText: { color: theme.colors.secondary, fontSize: 13 },

  backOverlay: {
    position: 'absolute',
    top: 16,
    left: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  thumbnailList: { gap: 8, padding: 14 },
  thumbnail: {
    width: 62,
    height: 62,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: theme.colors.imageBg,
  },
  thumbnailSelected: {
    borderWidth: 2,
    borderColor: theme.colors.orange,
  },
  thumbnailImage: { width: '100%', height: '100%' },

  /* Summary */
  summary: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: theme.colors.text,
    lineHeight: 28,
    letterSpacing: -0.5,
  },
  verifiedText: {
    color: theme.colors.green,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 6,
  },
  price: {
    color: theme.colors.orange,
    fontSize: 26,
    fontWeight: '900',
    marginTop: 10,
    letterSpacing: -0.5,
  },
  metaText: {
    fontSize: 12,
    color: theme.colors.secondary,
    marginTop: 8,
  },

  /* Sections */
  section: {
    paddingHorizontal: 18,
    paddingTop: 22,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 10,
  },
  description: {
    color: theme.colors.secondary,
    fontSize: 14,
    lineHeight: 22,
  },

  /* Detail rows */
  detailRows: {
    marginTop: 16,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  detailLabel: {
    color: theme.colors.secondary,
    fontSize: 13,
  },
  detailValue: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '700',
  },

  /* Location */
  location: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  locationHint: {
    color: theme.colors.muted,
    fontSize: 11.5,
    lineHeight: 17,
    marginTop: 6,
  },
  mapButton: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.orangeSoft,
  },
  mapButtonText: {
    color: theme.colors.orangeDark,
    fontSize: 12.5,
    fontWeight: '800',
  },

  /* Seller */
  sellerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  sellerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellerInitial: {
    color: theme.colors.orangeDark,
    fontSize: 18,
    fontWeight: '900',
  },
  sellerDetails: {
    flex: 1,
    marginLeft: 12,
  },
  sellerName: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  sellerVerifiedText: {
    color: theme.colors.green,
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 2,
  },

  /* Payment notice */
  paymentNotice: {
    marginHorizontal: 18,
    marginTop: 22,
    padding: 14,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.orangeSoft,
  },
  paymentNoticeTitle: {
    color: theme.colors.orangeDark,
    fontSize: 13,
    fontWeight: '900',
    marginBottom: 4,
  },
  paymentNoticeText: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 18,
  },

  /* Empty / error */
  notFoundTitle: {
    color: theme.colors.text,
    fontSize: 21,
    fontWeight: '900',
    textAlign: 'center',
  },
  primaryButton: {
    minHeight: 48,
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
    paddingHorizontal: 28,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '900',
  },

  /* Bottom bar */
  bottomBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.hairline,
  },
  chatButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.orangeSoft,
  },
  chatButtonText: {
    color: theme.colors.orangeDark,
    fontSize: 14,
    fontWeight: '900',
  },
  buyButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.orange,
  },
  buyButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
});
