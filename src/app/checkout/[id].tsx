import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
};

function notify(title: string, message: string) {
  if (Platform.OS === 'web') {
    window.alert(`${title}\n\n${message}`);
  } else {
    Alert.alert(title, message);
  }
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
        .select('id,seller_id,title,price,currency,quantity,fulfillment_method,status')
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


      setListing(product as Listing);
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
      <SafeAreaView style={styles.loading}>
        <Stack.Screen options={{ title: 'Checkout' }} />
        <ActivityIndicator size="large" color={theme.colors.orange} />
        <Text style={styles.loadingText}>Preparing checkout...</Text>
      </SafeAreaView>
    );
  }


  if (loadError) {
    return (
      <SafeAreaView style={styles.loading}>
        <Stack.Screen options={{ title: 'Checkout' }} />
        <Text style={styles.heading}>Checkout unavailable</Text>
        <Text style={styles.loadingText}>{loadError}</Text>
        <Pressable
          onPress={() => router.replace('/(tabs)')}
          style={[styles.submitButton, { paddingHorizontal: 24 }]}
        >
          <Text style={styles.submitText}>Return to Discover</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!listing) return null;

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <Stack.Screen options={{ title: 'Checkout', headerBackTitle: 'Back' }} />

      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)')}
          style={{
            alignSelf: 'flex-start',
            flexDirection: 'row',
            alignItems: 'center',
            paddingVertical: 10,
            paddingHorizontal: 14,
            marginBottom: 18,
            borderRadius: 12,
            backgroundColor: theme.colors.cream,
          }}
        >
          <Text style={{
            color: theme.colors.orangeDark,
            fontSize: 16,
            fontWeight: '700',
          }}>
            {'‹  Back'}
          </Text>
        </Pressable>

        <Text style={styles.heading}>Confirm your order</Text>
        <Text style={styles.subtitle}>
          Reserve this item and complete payment directly with the seller.
        </Text>

        <View style={styles.productCard}>
          <Text style={styles.productTitle}>{listing.title}</Text>
          <Text style={styles.productPrice}>
            KSh {Number(listing.price).toLocaleString('en-KE')}
          </Text>
          <Text style={styles.stockText}>
            Available quantity: {listing.quantity}
          </Text>
        </View>

        <Text style={styles.label}>Quantity</Text>
        <TextInput
          value={quantity}
          onChangeText={setQuantity}
          keyboardType="number-pad"
          style={styles.input}
          placeholder="Enter quantity"
          placeholderTextColor={theme.colors.muted}
        />

        <Text style={styles.label}>Fulfilment</Text>
        <View style={styles.choiceRow}>
          {listing.fulfillment_method !== 'pickup' && (
            <Pressable
              onPress={() => setFulfillment('delivery')}
              style={[
                styles.choice,
                fulfillment === 'delivery' && styles.choiceActive,
              ]}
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
              style={[
                styles.choice,
                fulfillment === 'pickup' && styles.choiceActive,
              ]}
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

        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>Order total</Text>
          <Text style={styles.totalAmount}>
            KSh {total.toLocaleString('en-KE')}
          </Text>
        </View>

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

        <Pressable
          onPress={placeOrder}
          disabled={submitting}
          style={[
            styles.submitButton,
            submitting && styles.disabledButton,
          ]}
        >
          {submitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.submitText}>Reserve order · 5 minutes</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
  },
  loadingText: {
    marginTop: 12,
    color: theme.colors.secondary,
  },
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  heading: {
    fontSize: 25,
    fontWeight: '800',
    color: theme.colors.text,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    color: theme.colors.secondary,
    marginTop: 6,
    marginBottom: 22,
  },
  productCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 18,
    marginBottom: 22,
  },
  productTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.text,
  },
  productPrice: {
    fontSize: 22,
    fontWeight: '800',
    color: theme.colors.orangeDark,
    marginTop: 8,
  },
  stockText: {
    fontSize: 12,
    color: theme.colors.secondary,
    marginTop: 5,
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: 8,
    marginTop: 14,
  },
  phoneHint: { fontSize: 12, color: theme.colors.secondary, marginTop: -3, marginBottom: 8, lineHeight: 18 },
  input: {
    minHeight: 49,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 14,
    color: theme.colors.text,
    fontSize: 15,
  },
  choiceRow: {
    flexDirection: 'row',
    gap: 10,
  },
  choice: {
    flex: 1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    padding: 14,
    alignItems: 'center',
  },
  choiceActive: {
    borderColor: theme.colors.orange,
    backgroundColor: theme.colors.cream,
  },
  choiceText: {
    color: theme.colors.secondary,
    fontWeight: '600',
  },
  choiceTextActive: {
    color: theme.colors.orangeDark,
    fontWeight: '800',
  },
  totalCard: {
    marginTop: 24,
    paddingVertical: 18,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.cream,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  totalLabel: {
    color: theme.colors.text,
    fontWeight: '700',
    fontSize: 15,
  },
  totalAmount: {
    color: theme.colors.orangeDark,
    fontSize: 21,
    fontWeight: '800',
  },
  notice: {
    marginTop: 20,
    padding: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 8,
  },
  noticeTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.text,
    marginBottom: 3,
  },
  noticeText: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.secondary,
  },
  submitButton: {
    marginTop: 22,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.orange,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  disabledButton: {
    opacity: 0.5,
  },
  warning: {
    marginTop: 12,
    color: theme.colors.danger,
    fontSize: 13,
    lineHeight: 19,
  },
});








