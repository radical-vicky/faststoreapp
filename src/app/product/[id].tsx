import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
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
  categories: {
    name: string;
  } | null;
  profiles: SellerProfile | null;
  listing_media: ListingMedia[];
};

function showMessage(title: string, message: string) {
  if (Platform.OS === 'web') {
    window.alert(`${title}\n\n${message}`);
  } else {
    Alert.alert(title, message);
  }
}

function formatPrice(price: number, currency: string) {
  return `${currency || 'KES'} ${Number(price).toLocaleString('en-KE')}`;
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
      // Do not query the private profiles table from this public screen.
      // Seller details are loaded separately from the safe public view.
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
          categories (
            name
          ),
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

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError) throw authError;

      if (!authData.user) {
        showMessage(
          'Sign in required',
          'Please sign in to contact this seller.'
        );
        router.push('/(auth)/login' as Href);
        return;
      }

      if (authData.user.id === listing.seller_id) {
        showMessage(
          'Your listing',
          'You cannot contact yourself about your own product.'
        );
        return;
      }

      const { data, error } = await (supabase as any).rpc(
        'start_listing_conversation',
        { p_listing_id: listing.id }
      );

      if (error) throw error;

      if (!data) {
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
        error.message || 'Please try again.'
      );
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={theme.colors.orange} />
        <Text style={styles.muted}>Loading product...</Text>
      </SafeAreaView>
    );
  }

  if (!listing) {
    return (
      <SafeAreaView style={styles.center}>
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

  const locationText = [
    listing.specific_location,
    listing.town,
    listing.county,
  ].filter(Boolean).join(', ');

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.topBar}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/(tabs)');
              }
            }}
            style={styles.backButton}
          >
            <View style={styles.backText}><Ionicons name="chevron-back" size={17} color={theme.colors.text} /><Text style={styles.backLabel}>Back</Text></View>
          </Pressable>

          <Pressable
            onPress={() => router.push('/messages' as Href)}
            style={styles.messagesButton}
          >
            <Text style={styles.messagesText}>Messages</Text>
          </Pressable>
        </View>

        {activeMedia ? (
          <View style={styles.gallery}>
            <Image
              source={{ uri: activeMedia.media_url }}
              style={styles.mainImage}
              contentFit="contain"
            />

            {activeMedia.media_type === 'video' && (
              <View style={styles.videoOverlay}>
                <Text style={styles.videoOverlayText}>Video preview</Text>
              </View>
            )}
          </View>
        ) : (
          <View style={styles.noImage}>
            <Text style={styles.noImageText}>No product image available</Text>
          </View>
        )}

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
                  contentFit="cover"
                />
              </Pressable>
            ))}
          </ScrollView>
        )}

        <View style={styles.productInfo}>
          <Text style={styles.category}>
            {listing.categories?.name || 'Product'}
          </Text>

          <Text style={styles.title}>{listing.title}</Text>

          <Text style={styles.price}>
            {formatPrice(listing.price, listing.currency)}
          </Text>

          <View style={styles.tags}>
            <View style={styles.tag}>
              <Text style={styles.tagText}>{listing.item_condition}</Text>
            </View>

            <View style={styles.tag}>
              <Text style={styles.tagText}>
                {listing.quantity} available
              </Text>
            </View>

            {listing.negotiable && (
              <View style={styles.tag}>
                <Text style={styles.tagText}>Negotiable</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Product description</Text>
          <Text style={styles.description}>{listing.description}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Location</Text>

          <Text style={styles.location}>
            {locationText || 'Location not provided'}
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

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Delivery and collection</Text>

          <View style={styles.fulfillmentPanel}>
            <Text style={styles.fulfillmentTitle}>
              {fulfillmentLabel(listing.fulfillment_method)}
            </Text>
            <Text style={styles.fulfillmentDescription}>
              {session?.user?.id === listing.seller_id
                ? 'Buyers can contact you to confirm delivery arrangements, collection details and any delivery charges.'
                : 'Discuss product availability, delivery arrangements, collection details and any delivery charges directly with the seller. Contact the seller if you need clarification.'}
            </Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Seller information</Text>

          <Pressable
            style={styles.sellerCard}
            onPress={() =>
              router.push(`/seller/${listing.seller_id}` as Href)
            }
          >
            <View style={styles.sellerAvatar}>
              <Text style={styles.sellerInitial}>
                {sellerName.charAt(0).toUpperCase()}
              </Text>
            </View>

            <View style={styles.sellerDetails}>
              <Text style={styles.sellerName}>{sellerName}</Text>

              {listing.profiles?.seller_verified && (
                <Text style={styles.verifiedText}>Verified seller</Text>
              )}

              <Text style={styles.sellerLink}>View seller profile</Text>
            </View>

            <Ionicons name="chevron-forward" size={19} color={theme.colors.secondary} />
          </Pressable>
        </View>

        <View style={styles.paymentNotice}>
          <Text style={styles.paymentNoticeTitle}>Pay the seller directly</Text>
          <Text style={styles.paymentNoticeText}>
            {session?.user?.id === listing.seller_id
              ? 'Buyers arrange payment directly with you. Fast Store does not collect product payments.'
              : 'Discuss the product, availability and collection arrangements directly with the other person. Payments are arranged directly between buyer and seller. Fast Store does not collect product payments.'}
          </Text>
        </View>

        {!authLoading && session?.user?.id !== listing.seller_id ? (
          <View style={styles.actionGroup}>
            <Pressable
              style={styles.primaryButton}
              onPress={() =>
                router.push({
                  pathname: '/checkout/[id]',
                  params: { id: listing.id },
                } as Href)
              }
            >
              <Text style={styles.primaryButtonText}>Continue to checkout</Text>
            </Pressable>

            <Pressable
              style={styles.contactButton}
              onPress={contactSeller}
            >
              <Text style={styles.contactButtonText}>
                Contact seller (optional)
              </Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  center: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 25,
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 40,
  },
  muted: {
    fontSize: 13,
    lineHeight: 20,
    color: theme.colors.secondary,
    marginTop: 8,
    textAlign: 'center',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    paddingVertical: 14,
  },
  backLabel: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  backText: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  messagesButton: {
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  messagesText: {
    color: theme.colors.orange,
    fontSize: 13,
    fontWeight: '800',
  },
  gallery: {
    width: '100%',
    height: 330,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: theme.colors.surface,
    position: 'relative',
  },
  mainImage: {
    width: '100%',
    height: '100%',
  },
  noImage: {
    height: 260,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noImageText: {
    color: theme.colors.secondary,
    fontSize: 13,
  },
  videoOverlay: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    backgroundColor: '#171717',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 5,
  },
  videoOverlayText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  thumbnailList: {
    gap: 9,
    paddingTop: 12,
  },
  thumbnail: {
    width: 65,
    height: 65,
    borderRadius: 7,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  thumbnailSelected: {
    borderWidth: 2,
    borderColor: theme.colors.orange,
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  productInfo: {
    paddingTop: 22,
  },
  category: {
    color: theme.colors.orange,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 7,
  },
  title: {
    color: theme.colors.text,
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 31,
  },
  price: {
    color: theme.colors.orange,
    fontSize: 25,
    fontWeight: '900',
    marginTop: 12,
  },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 15,
  },
  tag: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 5,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tagText: {
    color: theme.colors.text,
    fontSize: 11,
    fontWeight: '600',
  },
  section: {
    marginTop: 28,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 11,
  },
  description: {
    color: theme.colors.secondary,
    fontSize: 14,
    lineHeight: 23,
  },
  location: {
    color: theme.colors.secondary,
    fontSize: 14,
    lineHeight: 21,
  },
  locationHint: {
    color: theme.colors.muted,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 7,
  },
  mapButton: {
    alignSelf: 'flex-start',
    marginTop: 13,
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.orange,
    borderRadius: 7,
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  mapButtonText: {
    color: theme.colors.orangeDark,
    fontSize: 12,
    fontWeight: '800',
  },
  fulfillmentPanel: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 9,
    padding: 15,
  },
  fulfillmentTitle: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '800',
  },
  fulfillmentDescription: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 6,
  },
  sellerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: 9,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sellerAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FFF0E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellerInitial: {
    color: theme.colors.orange,
    fontSize: 19,
    fontWeight: '800',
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
  verifiedText: {
    color: '#218653',
    fontSize: 11,
    fontWeight: '800',
    marginTop: 3,
  },
  sellerLink: {
    color: theme.colors.secondary,
    fontSize: 11,
    marginTop: 4,
  },
  sellerArrow: {
    color: theme.colors.secondary,
    fontSize: 25,
  },
  paymentNotice: {
    backgroundColor: '#FFF3E8',
    borderColor: '#F6D9BF',
    borderWidth: 1,
    borderRadius: 9,
    padding: 15,
    marginTop: 25,
  },
  paymentNoticeTitle: {
    color: '#A85412',
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 5,
  },
  paymentNoticeText: {
    color: '#754B2C',
    fontSize: 12,
    lineHeight: 19,
  },
  actionGroup: {
    marginTop: 22,
    gap: 10,
  },
  contactButton: {
    minHeight: 43,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 9,
    backgroundColor: theme.colors.surface,
  },
  contactButtonText: {
    color: theme.colors.secondary,
    fontSize: 12,
    fontWeight: '800',
  },
  primaryButton: {
    minHeight: 53,
    backgroundColor: theme.colors.orange,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  notFoundTitle: {
    color: theme.colors.text,
    fontSize: 21,
    fontWeight: '800',
  },
});



