import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { theme } from '../../constants/theme';

type Listing = {
  id: string;
  seller_id: string;
  title: string;
  price: number;
  currency: string;
  quantity: number;
  fulfillment_method: string;
  status: string;
  image_url: string | null;
};

function notify(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

export default function CheckoutScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const { session, isLoading: authLoading } = useAuth();

  const [listing, setListing] = useState<Listing | null>(null);
  const [buyerPhone, setBuyerPhone] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [fulfillment, setFulfillment] = useState<'delivery' | 'pickup'>('delivery');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCheckout = useCallback(async () => {
    if (authLoading) return;

    if (!session?.user?.id) {
      setLoadError('Please sign in before proceeding to checkout.');
      setLoading(false);
      return;
    }

    if (!params.id) {
      setLoadError('The product ID is missing. Please return to the product and try again.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError('');

    try {
      const { data: product, error: productError } = await supabase
        .from('listings')
        .select(`
          id,
          seller_id,
          title,
          price,
          currency,
          quantity,
          fulfillment_method,
          status,
          listing_media(media_url, media_type, sort_order)
        `)
        .eq('id', params.id)
        .eq('status', 'active')
        .maybeSingle();

      if (productError) throw productError;
      if (!product) throw new Error('This product is no longer available.');

      if (product.seller_id === session.user.id) {
        throw new Error('You cannot place an order for your own product.');
      }

      const { data: buyer, error: buyerError } = await supabase
        .from('profiles')
        .select('phone')
        .eq('id', session.user.id)
        .maybeSingle();

      if (buyerError) throw buyerError;

      // First image from listing_media
      const firstImage = [...(product.listing_media || [])]
        .filter((m: any) => m.media_type === 'image')
        .sort((a: any, b: any) => a.sort_order - b.sort_order)[0];

      setListing({
        id: product.id,
        seller_id: product.seller_id,
        title: product.title,
        price: product.price,
        currency: product.currency,
        quantity: product.quantity,
        fulfillment_method: product.fulfillment_method,
        status: product.status,
        image_url: firstImage?.media_url ?? null,
      });

      setBuyerPhone(buyer?.phone ?? '');

      if (product.fulfillment_method === 'pickup') {
        setFulfillment('pickup');
      } else {
        setFulfillment('delivery');
      }
    } catch (error: any) {
      const message = error?.message ?? 'Unable to load checkout.';
      console.error('Checkout loading error:', error);
      setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, [authLoading, params.id, session?.user?.id]);

  useEffect(() => {
    loadCheckout();
  }, [loadCheckout]);

  const placeOrder = async () => {
    if (!session?.user?.id || !listing) return;

    const parsedQuantity = Number.parseInt(quantity, 10);

    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
      notify('Invalid quantity', 'Enter a valid quantity.');
      return;
    }

    if (parsedQuantity > listing.quantity) {
      notify('Insufficient stock', `Only ${listing.quantity} items are currently listed.`);
      return;
    }

    const normalizedPhone = buyerPhone.trim().replace(/[\s-]/g, '');
    const phoneDigits = normalizedPhone.replace(/^\+/, '');

    if (!/^(?:254[17]\d{8}|0[17]\d{8})$/.test(phoneDigits)) {
      notify(
        'Valid phone number required',
        'Enter a valid Kenyan mobile number, for example 0712345678, 0112345678 or 254712345678.',
      );
      return;
    }

    setSubmitting(true);

    try {
      const { data: orderId, error } = await supabase.rpc(
        'create_fast_store_order',
        {
          p_listing_id: listing.id,
          p_quantity: parsedQuantity,
          p_fulfillment_method: fulfillment,
          p_buyer_phone: normalizedPhone,
        },
      );

      if (error) throw error;

      if (!orderId) {
        throw new Error('The order could not be created. Please try again.');
      }

      router.replace('/(tabs)/orders');
      notify(
        'Order reserved',
        'You have 5 minutes to pay the seller directly through M-Pesa and upload your payment proof in Orders.',
      );
    } catch (error: any) {
      notify(
        'Unable to place order',
        error?.message ?? 'The order could not be created. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const total = listing
    ? Number(listing.price) * Math.max(0, Number.parseInt(quantity, 10) || 0)
    : 0;

  if (loading) {
    return (
      <SafeAreaView style={styles.center} edges={['top']}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator size="large" color={theme.colors.orange} />
        <Text style={styles.loadingText}>Preparing checkout...</Text>
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.center} edges={['top']}>
        <Stack.Screen options={{ headerShown: false }} />
        <Text style={styles.errorTitle}>Checkout unavailable</Text>
        <Text style={styles.loadingText}>{loadError}</Text>
        <Pressable
          style={styles.errorButton}
          onPress={() => router.replace('/(tabs)')}
        >
          <Text style={styles.errorButtonText}>Return to Discover</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!listing) return null;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace('/(tabs)')
          }
          style={styles.backButton}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Checkout</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Product summary card — with image */}
        <View style={styles.productCard}>
          <View style={styles.productThumb}>
            {listing.image_url ? (
              <Image
                source={{ uri: listing.image_url }}
                style={styles.productThumbImage}
                resizeMode="cover"
              />
            ) : (
              <View style={styles.productThumbPlaceholder}>
                <Ionicons
                  name="image-outline"
                  size={28}
                  color={theme.colors.muted}
                />
              </View>
            )}
          </View>

          <View style={styles.productInfo}>
            <Text style={styles.productTitle} numberOfLines={2}>
              {listing.title}
            </Text>
            <Text style={styles.productPrice}>
              KSh {Number(listing.price).toLocaleString('en-KE')}
            </Text>
            <Text style={styles.stockText}>{listing.quantity} available</Text>
          </View>
        </View>

        {/* Quantity */}
        <Text style={styles.label}>Quantity</Text>
        <TextInput
          value={quantity}
          onChangeText={setQuantity}
          keyboardType="number-pad"
          style={styles.input}
          placeholder="Enter quantity"
          placeholderTextColor={theme.colors.muted}
        />

        {/* Fulfilment */}
        <Text style={styles.label}>Fulfilment</Text>
        <View style={styles.choiceRow}>
          {listing.fulfillment_method !== 'pickup' && (
            <Pressable
              onPress={() => setFulfillment('delivery')}
              style={[styles.choice, fulfillment === 'delivery' && styles.choiceActive]}
            >
              <Text
                style={[
                  styles.choiceText,
                  fulfillment === 'delivery' && styles.choiceTextActive,
                ]}
              >
                Delivery
              </Text>
            </Pressable>
          )}

          {listing.fulfillment_method !== 'delivery' && (
            <Pressable
              onPress={() => setFulfillment('pickup')}
              style={[styles.choice, fulfillment === 'pickup' && styles.choiceActive]}
            >
              <Text
                style={[
                  styles.choiceText,
                  fulfillment === 'pickup' && styles.choiceTextActive,
                ]}
              >
                Pickup
              </Text>
            </Pressable>
          )}
        </View>

        {/* Contact phone */}
        <Text style={styles.label}>Buyer's contact phone number</Text>
        <Text style={styles.phoneHint}>
          Enter the number the seller can use to contact you about this order.
        </Text>
        <TextInput
          value={buyerPhone}
          onChangeText={setBuyerPhone}
          keyboardType="phone-pad"
          style={styles.input}
          placeholder="0712345678"
          placeholderTextColor={theme.colors.muted}
          maxLength={13}
          autoComplete="tel"
        />

        {/* Order total */}
        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>Order total</Text>
          <Text style={styles.totalAmount}>
            KSh {total.toLocaleString('en-KE')}
          </Text>
        </View>

        {/* How M-Pesa works */}
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>How M-Pesa payment works</Text>
          <Text style={styles.noticeText}>
            1. Placing this order reserves the stock for 5 minutes.
          </Text>
          <Text style={styles.noticeText}>
            2. You will receive the seller's registered M-Pesa number in Orders.
          </Text>
          <Text style={styles.noticeText}>
            3. Send the payment directly to the seller and upload your payment proof.
          </Text>
          <Text style={styles.noticeText}>
            4. The seller checks their M-Pesa account and confirms the payment.
          </Text>
          <Text style={styles.noticeText}>
            Fast Store does not collect or hold product payments. An uploaded image alone does not confirm payment.
          </Text>
        </View>

        {/* Sticky bottom CTA */}
        <View style={styles.bottomBar}>
          <Pressable
            onPress={placeOrder}
            disabled={submitting}
            style={[styles.submitButton, submitting && styles.disabledButton]}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.submitText}>Reserve order · 5 minutes</Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
    padding: 25,
  },
  loadingText: {
    marginTop: 12,
    color: theme.colors.secondary,
    fontSize: 12,
    textAlign: 'center',
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: theme.colors.text,
    textAlign: 'center',
  },
  errorButton: {
    backgroundColor: theme.colors.orange,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    marginTop: 22,
  },
  errorButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },

  /* Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
  },

  content: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 40,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },

  /* Product card — with thumbnail */
  productCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: 14,
    marginBottom: 16,
    ...theme.shadow.card,
  },
  productThumb: {
    width: 84,
    height: 84,
    borderRadius: theme.radius.md,
    overflow: 'hidden',
    backgroundColor: theme.colors.imageBg,
  },
  productThumbImage: { width: '100%', height: '100%' },
  productThumbPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.imageBg,
  },
  productInfo: { flex: 1, minWidth: 0 },
  productTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.text,
    lineHeight: 20,
  },
  productPrice: {
    fontSize: 19,
    fontWeight: '900',
    color: theme.colors.orangeDark,
    marginTop: 6,
  },
  stockText: {
    fontSize: 11.5,
    color: theme.colors.secondary,
    marginTop: 4,
  },

  /* Form */
  label: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.text,
    marginBottom: 8,
    marginTop: 14,
  },
  phoneHint: {
    fontSize: 12,
    color: theme.colors.secondary,
    marginBottom: 8,
    lineHeight: 18,
    marginTop: -3,
  },
  input: {
    minHeight: 50,
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
    backgroundColor: theme.colors.surface,
    color: theme.colors.text,
    fontSize: 14,
    borderWidth: 1,
    borderColor: theme.colors.hairline,
  },

  /* Fulfilment choice */
  choiceRow: {
    flexDirection: 'row',
    gap: 10,
  },
  choice: {
    flex: 1,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.elevatedHigh,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  choiceActive: {
    backgroundColor: theme.colors.orangeSoft,
    borderColor: theme.colors.orange,
  },
  choiceText: {
    color: theme.colors.secondary,
    fontWeight: '700',
    fontSize: 13,
  },
  choiceTextActive: {
    color: theme.colors.orangeDark,
    fontWeight: '800',
  },

  /* Total card */
  totalCard: {
    marginTop: 24,
    paddingVertical: 18,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.orangeSoft,
    borderRadius: theme.radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  totalLabel: {
    color: theme.colors.text,
    fontWeight: '800',
    fontSize: 14,
  },
  totalAmount: {
    color: theme.colors.orangeDark,
    fontSize: 22,
    fontWeight: '900',
  },

  /* Notice */
  notice: {
    marginTop: 20,
    padding: 16,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    gap: 8,
    ...theme.shadow.card,
  },
  noticeTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: theme.colors.text,
    marginBottom: 4,
  },
  noticeText: {
    fontSize: 12.5,
    lineHeight: 19,
    color: theme.colors.secondary,
  },

  /* Bottom bar */
  bottomBar: {
    marginTop: 24,
    paddingTop: 12,
  },
  submitButton: {
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
    ...theme.shadow.card,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  disabledButton: {
    opacity: 0.55,
  },
});