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
import { router, type Href } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { theme } from '../../constants/theme';

const SUBSCRIPTION_PRICE = 1000;

type Subscription = {
  status: string;
  starts_at: string | null;
  expires_at: string | null;
};

type Payment = {
  id: string;
  status: string;
  amount_kes: number;
  phone_number: string;
  mpesa_receipt: string | null;
  result_description: string | null;
  created_at: string;
};

function notify(title: string, message: string) {
  if (Platform.OS === 'web') {
    window.alert(`${title}\n\n${message}`);
  } else {
    Alert.alert(title, message);
  }
}

function formatDate(value: string | null) {
  if (!value) return 'Not available';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return 'Not available';

  return date.toLocaleDateString('en-KE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default function SellerSubscriptionScreen() {
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [phone, setPhone] = useState('');
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [isSeller, setIsSeller] = useState(false);
  const [verified, setVerified] = useState(false);

  const loadStatus = useCallback(async () => {
    const { data: auth, error: authError } =
      await supabase.auth.getUser();

    if (authError) throw authError;

    if (!auth.user) {
      router.replace('/(auth)/login' as Href);
      return;
    }

    const [profileResult, subscriptionResult, paymentResult] =
      await Promise.all([
        supabase
          .from('profiles')
          .select('account_type,seller_verified')
          .eq('id', auth.user.id)
          .single(),

        supabase
          .from('seller_subscriptions')
          .select('status,starts_at,expires_at')
          .eq('seller_id', auth.user.id)
          .maybeSingle(),

        supabase
          .from('seller_subscription_payments')
          .select('id,status,amount_kes,phone_number,mpesa_receipt,result_description,created_at')
          .eq('seller_id', auth.user.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

    if (profileResult.error) throw profileResult.error;
    if (subscriptionResult.error) throw subscriptionResult.error;
    if (paymentResult.error) throw paymentResult.error;

    setIsSeller(profileResult.data.account_type === 'seller');
    setVerified(profileResult.data.seller_verified === true);
    setSubscription(subscriptionResult.data);
    setPayment(paymentResult.data);

    if (paymentResult.data?.status === 'pending') {
      setPaymentId(paymentResult.data.id);
      setPhone(paymentResult.data.phone_number || '');
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    const initialize = async () => {
      try {
        await loadStatus();
      } catch (error: any) {
        if (mounted) {
          notify(
            'Unable to load subscription',
            error?.message || 'Please try again.'
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    initialize();

    return () => {
      mounted = false;
    };
  }, [loadStatus]);

  // Check pending M-Pesa payments until the callback updates the record.
  useEffect(() => {
    if (!paymentId) return;

    let mounted = true;

    const checkPayment = async () => {
      const { data, error } = await supabase
        .from('seller_subscription_payments')
        .select('id,status,amount_kes,phone_number,mpesa_receipt,result_description,created_at')
        .eq('id', paymentId)
        .maybeSingle();

      if (error || !data || !mounted) return;

      setPayment(data);

      if (data.status !== 'pending') {
        setPaymentId(null);

        try {
          await loadStatus();
        } catch (error) {
          console.error('Subscription refresh error:', error);
        }

        if (data.status === 'paid') {
          notify(
            'Payment confirmed',
            'Your seller subscription is active. You can now submit product listings.'
          );
        } else {
          notify(
            'Payment not completed',
            data.result_description || 'You can try again.'
          );
        }
      }
    };

    checkPayment();

    const interval = setInterval(checkPayment, 5000);

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [paymentId, loadStatus]);

  const startPayment = async () => {
    if (!isSeller) {
      notify(
        'Seller account required',
        'Create a seller account before purchasing a subscription.'
      );
      return;
    }

    if (!verified) {
      notify(
        'Verification required',
        'Your seller identity must be approved before purchasing a subscription.'
      );
      return;
    }

    if (!phone.trim()) {
      notify('Phone number required', 'Enter your M-Pesa phone number.');
      return;
    }

    const digits = phone.replace(/\D/g, '');

    if (
      !/^(?:254[17]\d{8}|0[17]\d{8}|[17]\d{8})$/.test(digits)
    ) {
      notify(
        'Invalid phone number',
        'Enter a valid Kenyan number, for example 0712345678 or 254712345678.'
      );
      return;
    }

    setProcessing(true);

    try {
      const { data: auth, error: authError } =
        await supabase.auth.getUser();

      if (authError) throw authError;
      if (!auth.user) throw new Error('Please sign in again.');

      const { data, error } = await supabase.functions.invoke(
        'mpesa-subscription-push',
        {
          body: { phone: phone.trim() },
        }
      );

      if (error) {
        let message = error.message;

        try {
          const response = await (error as any).context?.json?.();
          if (response?.error) message = response.error;
        } catch {
          // Keep the original function error.
        }

        throw new Error(message || 'Unable to start M-Pesa payment.');
      }

      if (!data?.success || !data?.paymentId) {
        throw new Error(data?.error || 'M-Pesa request was not accepted.');
      }

      setPaymentId(data.paymentId);

      notify(
        'M-Pesa prompt sent',
        data.message ||
          'Check your phone and enter your M-Pesa PIN to complete payment.'
      );
    } catch (error: any) {
      console.error('Subscription payment error:', error);

      notify(
        'Payment could not start',
        error?.message || 'Please check your connection and try again.'
      );
    } finally {
      setProcessing(false);
    }
  };

  const active =
    subscription?.status === 'active' &&
    !!subscription.expires_at &&
    new Date(subscription.expires_at).getTime() > Date.now() &&
    (!subscription.starts_at ||
      new Date(subscription.starts_at).getTime() <= Date.now());

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={theme.colors.orange} />
        <Text style={styles.helper}>Loading your seller subscription...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/profile" as Href)} style={styles.backButton}>
          <Text style={styles.backText}>‹  Back</Text>
        </Pressable>

        <Text style={styles.eyebrow}>FAST STORE SELLER SERVICES</Text>
        <Text style={styles.title}>Seller subscription</Text>
        <Text style={styles.subtitle}>
          Keep your seller account enabled and continue listing products.
        </Text>

        {!isSeller ? (
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Seller account required</Text>
            <Text style={styles.helper}>
              You need a seller account before purchasing this subscription.
            </Text>
            <Pressable
              style={styles.button}
              onPress={() => router.replace('/(tabs)/profile' as Href)}
            >
              <Text style={styles.buttonText}>Go to account</Text>
            </Pressable>
          </View>
        ) : !verified ? (
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Identity verification required</Text>
            <Text style={styles.helper}>
              Your seller identity must be approved before you can subscribe.
            </Text>
            <Pressable
              style={styles.button}
              onPress={() => router.push('/seller/verification' as Href)}
            >
              <Text style={styles.buttonText}>Continue verification</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.plan}>
              <Text style={styles.planLabel}>SELLER PLAN</Text>
              <Text style={styles.price}>
                KSh 1,000
                <Text style={styles.per}> / 30 days</Text>
              </Text>
              <Text style={styles.planDescription}>
                One subscription gives you 30 days of seller listing access.
              </Text>
              <View style={styles.planDivider} />
              <Text style={styles.feature}>• Submit products for admin approval</Text>
              <Text style={styles.feature}>• Manage your marketplace listings</Text>
              <Text style={styles.feature}>• Renew when your subscription expires</Text>
            </View>

            <View style={styles.statusCard}>
              <Text style={styles.statusLabel}>SUBSCRIPTION STATUS</Text>
              <Text
                style={[
                  styles.statusValue,
                  active ? styles.activeText : styles.inactiveText,
                ]}
              >
                {active ? 'Active' : 'Not active'}
              </Text>

              {active && (
                <Text style={styles.statusDetail}>
                  Expires: {formatDate(subscription?.expires_at || null)}
                </Text>
              )}

              {!active && (
                <Text style={styles.statusDetail}>
                  Purchase a subscription to unlock product listing.
                </Text>
              )}
            </View>

            {payment?.status === 'pending' && (
              <View style={styles.pendingCard}>
                <ActivityIndicator color={theme.colors.orange} />
                <Text style={styles.pendingTitle}>Payment awaiting confirmation</Text>
                <Text style={styles.helper}>
                  Complete the M-Pesa prompt on your phone. This page will
                  refresh automatically when the payment is confirmed.
                </Text>
              </View>
            )}

            {payment?.status === 'paid' && (
              <View style={styles.receiptCard}>
                <Text style={styles.receiptTitle}>Last payment confirmed</Text>
                <Text style={styles.receiptText}>
                  Amount: KSh {payment.amount_kes.toLocaleString('en-KE')}
                </Text>
                {payment.mpesa_receipt && (
                  <Text style={styles.receiptText}>
                    M-Pesa receipt: {payment.mpesa_receipt}
                  </Text>
                )}
              </View>
            )}

            {!active && payment?.status !== 'pending' && (
              <View style={styles.paymentCard}>
                <Text style={styles.sectionTitle}>Pay with M-Pesa</Text>
                <Text style={styles.helperLeft}>
                  Enter the number that should receive the STK Push request.
                </Text>

                <Text style={styles.label}>M-Pesa phone number</Text>
                <TextInput
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="0712345678"
                  placeholderTextColor={theme.colors.muted}
                  keyboardType="phone-pad"
                  style={styles.input}
                  editable={!processing}
                />

                <Pressable
                  style={[
                    styles.button,
                    processing && styles.disabled,
                  ]}
                  onPress={startPayment}
                  disabled={processing}
                >
                  {processing ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.buttonText}>
                      Pay KSh 1,000 with M-Pesa
                    </Text>
                  )}
                </Pressable>

                <Text style={styles.secureText}>
                  Your subscription activates only after M-Pesa payment
                  confirmation.
                </Text>
              </View>
            )}

            {active && (
              <Pressable
                style={styles.button}
                onPress={() => router.replace('/(tabs)/sell' as Href)}
              >
                <Text style={styles.buttonText}>Continue to Sell</Text>
              </Pressable>
            )}
          </>
        )}

        <Text style={styles.footer}>
          Fast Store does not collect payments for products sold between
          buyers and sellers. This subscription covers seller account access.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
    padding: 24,
  },
  container: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    padding: 20,
    paddingBottom: 45,
  },
  backButton: { alignSelf: 'flex-start', paddingVertical: 8, marginBottom: 20 },
  backText: { color: theme.colors.orangeDark, fontSize: 14, fontWeight: '800' },
  eyebrow: {
    color: theme.colors.orangeDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  title: {
    color: theme.colors.text,
    fontSize: 27,
    fontWeight: '900',
    marginTop: 7,
  },
  subtitle: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 7,
    marginBottom: 23,
  },
  plan: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    padding: 20,
  },
  planLabel: {
    color: theme.colors.orangeDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  price: {
    color: theme.colors.text,
    fontSize: 29,
    fontWeight: '900',
    marginTop: 12,
  },
  per: {
    color: theme.colors.secondary,
    fontSize: 13,
    fontWeight: '600',
  },
  planDescription: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 7,
  },
  planDivider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginVertical: 17,
  },
  feature: {
    color: theme.colors.text,
    fontSize: 12,
    marginTop: 10,
  },
  statusCard: {
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: '#F6D9BF',
    padding: 17,
    borderRadius: 9,
    marginTop: 16,
  },
  statusLabel: {
    color: theme.colors.secondary,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },
  statusValue: { fontSize: 19, fontWeight: '900', marginTop: 7 },
  activeText: { color: theme.colors.green },
  inactiveText: { color: theme.colors.orangeDark },
  statusDetail: {
    color: theme.colors.secondary,
    fontSize: 11,
    marginTop: 7,
    lineHeight: 17,
  },
  paymentCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 17,
    borderRadius: 10,
    marginTop: 17,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
  },
  helper: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 8,
  },
  helperLeft: {
    color: theme.colors.secondary,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 6,
  },
  label: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 18,
    marginBottom: 8,
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
    borderRadius: 8,
    paddingHorizontal: 13,
    color: theme.colors.text,
    fontSize: 14,
  },
  button: {
    minHeight: 51,
    backgroundColor: theme.colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    paddingHorizontal: 15,
    marginTop: 17,
  },
  buttonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  disabled: { opacity: 0.6 },
  secureText: {
    color: theme.colors.secondary,
    fontSize: 10,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 12,
  },
  pendingCard: {
    backgroundColor: theme.colors.cream,
    padding: 19,
    borderRadius: 9,
    alignItems: 'center',
    marginTop: 16,
  },
  pendingTitle: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 13,
    marginTop: 10,
  },
  receiptCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 15,
    borderRadius: 9,
    marginTop: 16,
  },
  receiptTitle: {
    color: theme.colors.green,
    fontSize: 13,
    fontWeight: '900',
  },
  receiptText: {
    color: theme.colors.secondary,
    fontSize: 11,
    marginTop: 7,
  },
  notice: {
    backgroundColor: theme.colors.surface,
    padding: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    alignItems: 'center',
  },
  noticeTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
  },
  footer: {
    color: theme.colors.muted,
    fontSize: 10,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 28,
  },
});
