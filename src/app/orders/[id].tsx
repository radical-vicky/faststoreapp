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
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, router, useLocalSearchParams, type Href } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { theme } from '../../constants/theme';

type Order = {
  id: string;
  buyer_id: string;
  seller_id: string;
  buyer_phone?: string | null;
  seller_phone?: string | null;
  seller_mpesa_phone?: string | null;
  status: string;
  total_amount?: number | string | null;
  total_price?: number | string | null;
  quantity?: number | null;
  fulfillment_method?: string | null;
  payment_expires_at?: string | null;
  payment_submitted_at?: string | null;
  payment_rejection_reason?: string | null;
  created_at: string;
  buyer_name?: string;
  seller_name?: string;
  items?: any[];
  proofPath?: string | null;
  proofUrl?: string | null;
  image_url?: string | null;
};

function message(title: string, body: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${body}`);
  else Alert.alert(title, body);
}

function money(value: unknown) {
  const amount = Number(value ?? 0);
  return `KSh ${amount.toLocaleString('en-KE')}`;
}

function remainingTime(value?: string | null) {
  if (!value) return 'Payment deadline unavailable';
  const seconds = Math.max(
    0,
    Math.floor((new Date(value).getTime() - Date.now()) / 1000),
  );
  if (seconds <= 0) return 'Payment time expired';
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} remaining`;
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    pending: 'Pending',
    accepted: 'Accepted',
    declined: 'Declined',
    awaiting_payment: 'Awaiting payment',
    payment_submitted: 'Payment proof submitted',
    payment_rejected: 'Payment proof rejected',
    completed: 'Delivered',
    expired: 'Expired',
    cancelled: 'Cancelled',
  };
  return labels[status] ?? status.replaceAll('_', ' ');
}

function statusPillStyle(status: string): { bg: string; fg: string } {
  switch (status) {
    case 'completed':
      return { bg: theme.colors.greenLight, fg: theme.colors.green };
    case 'payment_submitted':
      return { bg: '#E9F6FB', fg: '#0E7C99' };
    case 'awaiting_payment':
    case 'payment_rejected':
      return { bg: '#FFF1E6', fg: theme.colors.orangeDark };
    case 'expired':
    case 'cancelled':
    case 'declined':
      return { bg: '#F2F2F5', fg: '#5C5C66' };
    default:
      return { bg: '#EEF0FF', fg: '#4B4FD6' };
  }
}

export default function OrderDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const userId = session?.user?.id;

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyOrder, setBusyOrder] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [clock, setClock] = useState(Date.now());

  const loadOrder = useCallback(async (showLoader = true) => {
    if (!id || !userId) {
      setLoading(false);
      return;
    }

    if (showLoader) setLoading(true);

    try {
      const { error: expiryError } = await supabase.rpc(
        'expire_fast_store_payment_orders',
      );
      if (expiryError) console.warn('Order expiry refresh:', expiryError.message);

      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (error) throw error;

      const base = data as Order | null;
      if (!base) {
        setOrder(null);
        return;
      }

      const profileIds = [base.buyer_id, base.seller_id];
      const [itemsResult, proofsResult, profilesResult] = await Promise.all([
        supabase.from('order_items').select('*').eq('order_id', base.id),
        supabase.from('order_payment_proofs')
          .select('id,order_id,uploaded_by,storage_path,created_at')
          .eq('order_id', base.id)
          .order('created_at', { ascending: false }),
        supabase.from('profiles').select('id,full_name,phone').in('id', profileIds),
      ]);

      if (itemsResult.error) throw itemsResult.error;
      if (proofsResult.error) throw proofsResult.error;
      if (profilesResult.error) throw profilesResult.error;

      const profiles = profilesResult.data ?? [];
      const items = itemsResult.data ?? [];
      const proof = (proofsResult.data ?? [])[0];

      let proofUrl: string | null = null;
      if (proof?.storage_path) {
        const { data: signed, error: signedError } = await supabase.storage
          .from('order-payment-proofs')
          .createSignedUrl(proof.storage_path, 300);

        if (!signedError) proofUrl = signed?.signedUrl ?? null;
      }

      const buyer = profiles.find((p: any) => p.id === base.buyer_id);
      const seller = profiles.find((p: any) => p.id === base.seller_id);

      // First image for the first item
      const firstItem = items[0];
      let imageUrl: string | null = null;
      if (firstItem?.listing_id) {
        const { data: mediaRows } = await supabase
          .from('listing_media')
          .select('media_url')
          .eq('listing_id', firstItem.listing_id)
          .eq('media_type', 'image')
          .order('sort_order', { ascending: true })
          .limit(1);
        imageUrl = mediaRows?.[0]?.media_url ?? null;
      }
      imageUrl = imageUrl || firstItem?.image_url || null;

      setOrder({
        ...base,
        items,
        buyer_name: buyer?.full_name ?? 'Buyer',
        seller_name: seller?.full_name ?? 'Seller',
        buyer_phone: base.buyer_phone ?? buyer?.phone ?? null,
        seller_phone: base.seller_phone ?? seller?.phone ?? null,
        proofPath: proof?.storage_path ?? null,
        proofUrl,
        image_url: imageUrl,
      } as Order);
    } catch (error: any) {
      message('Order could not be loaded', error?.message ?? 'Please try again.');
    } finally {
      setLoading(false);
    }
  }, [id, userId]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  useEffect(() => {
    const interval = setInterval(() => {
      setClock(Date.now());
      supabase.rpc('expire_fast_store_payment_orders').then(({ error }) => {
        if (error) console.warn('Order expiry check:', error.message);
      });
    }, 15000);

    return () => clearInterval(interval);
  }, []);

  const uploadProof = async () => {
    if (!order || !userId) return;

    const deadline = order.payment_expires_at
      ? new Date(order.payment_expires_at).getTime()
      : 0;

    if (deadline <= Date.now()) {
      message('Payment time expired', 'This order can no longer accept payment proof.');
      await loadOrder();
      return;
    }

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        message('Permission required', 'Allow photo-library access to upload your M-Pesa payment proof.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.8,
      });

      if (result.canceled || !result.assets?.[0]) return;

      setBusyOrder(order.id);

      const asset = result.assets[0];
      const extension = asset.fileName?.split('.').pop()?.toLowerCase()
        || asset.uri.split('.').pop()?.split('?')[0]?.toLowerCase()
        || 'jpg';

      const safeExtension = ['jpg', 'jpeg', 'png', 'webp'].includes(extension)
        ? extension
        : 'jpg';

      const contentType = safeExtension === 'png'
        ? 'image/png'
        : safeExtension === 'webp'
          ? 'image/webp'
          : 'image/jpeg';

      const path = `${order.id}/${userId}/${Date.now()}.${safeExtension}`;

      const response = await fetch(asset.uri);
      const blob = await response.blob();

      const { error: uploadError } = await supabase.storage
        .from('order-payment-proofs')
        .upload(path, blob, { contentType, upsert: false });

      if (uploadError) throw uploadError;

      const { data: proofId, error: submitError } = await supabase.rpc(
        'submit_fast_store_order_payment_proof',
        { p_order_id: order.id, p_storage_path: path },
      );

      if (submitError) throw submitError;

      if (!proofId) {
        throw new Error('The payment deadline has expired. This order cannot accept proof.');
      }

      message(
        'Payment proof submitted',
        'The seller can now review your proof and check their M-Pesa account.',
      );

      await loadOrder(false);
    } catch (error: any) {
      message('Upload failed', error?.message ?? 'Unable to submit payment proof.');
    } finally {
      setBusyOrder(null);
    }
  };

  const confirmPayment = async () => {
    if (!order) return;

    const approved = Platform.OS === 'web'
      ? window.confirm('Have you checked your M-Pesa account and confirmed that the full payment was received?')
      : await new Promise<boolean>((resolve) => {
          Alert.alert(
            'Confirm payment received',
            'Only confirm after checking your own M-Pesa account and verifying the full amount was received.',
            [
              { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
              { text: 'Confirm payment', onPress: () => resolve(true) },
            ],
          );
        });

    if (!approved) return;

    setBusyOrder(order.id);
    try {
      const { data, error } = await supabase.rpc(
        'confirm_fast_store_order_payment',
        { p_order_id: order.id },
      );

      if (error) throw error;
      if (data !== true) throw new Error('The payment could not be confirmed.');

      message('Payment confirmed', 'The order is now completed and the stock has been updated.');
      await loadOrder(false);
    } catch (error: any) {
      message('Could not confirm payment', error?.message ?? 'Please refresh and try again.');
    } finally {
      setBusyOrder(null);
    }
  };

  const rejectPayment = async () => {
    if (!order) return;

    const reason = rejectReason.trim();
    if (reason.length < 3) {
      message('Reason required', 'Enter a short explanation before rejecting this payment proof.');
      return;
    }

    setBusyOrder(order.id);
    try {
      const { data, error } = await supabase.rpc(
        'reject_fast_store_order_payment',
        { p_order_id: order.id, p_reason: reason },
      );

      if (error) throw error;

      message(
        data === 'expired' ? 'Order expired' : 'Proof rejected',
        data === 'expired'
          ? 'The payment window has expired and the reserved stock has been released.'
          : 'The buyer can review your reason and submit another proof before the deadline.',
      );

      setRejectReason('');
      await loadOrder(false);
    } catch (error: any) {
      message('Could not reject proof', error?.message ?? 'Please try again.');
    } finally {
      setBusyOrder(null);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={styles.header}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/(tabs)/orders' as Href);
            }}
            style={styles.backButton}
          >
            <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
          </Pressable>
          <Text style={styles.headerTitle}>Order details</Text>
        </View>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.orange} />
          <Text style={styles.helperText}>Loading order...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={styles.header}>
          <Pressable
            onPress={() => router.replace('/(tabs)/orders' as Href)}
            style={styles.backButton}
          >
            <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
          </Pressable>
          <Text style={styles.headerTitle}>Order details</Text>
        </View>
        <View style={styles.center}>
          <Text style={styles.notFoundTitle}>Order not found</Text>
          <Text style={styles.helperText}>
            This order may have been removed or does not belong to your account.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const isBuyer = order.buyer_id === userId;
  const isSeller = order.seller_id === userId;
  const item = order.items?.[0];
  const title = item?.title ?? item?.listing_title ?? 'Marketplace order';
  const amount = order.total_amount ?? order.total_price
    ?? (Number(item?.price ?? 0) * Number(item?.quantity ?? order.quantity ?? 1));

  const isPaymentOpen =
    order.status === 'awaiting_payment' ||
    order.status === 'payment_rejected';

  const deadlinePassed = order.payment_expires_at
    ? new Date(order.payment_expires_at).getTime() <= clock
    : false;

  const canUpload = isBuyer && isPaymentOpen && !deadlinePassed;
  const canReview = isSeller && order.status === 'payment_submitted';

  const pill = statusPillStyle(order.status);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/orders' as Href);
          }}
          style={styles.backButton}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Order details</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Product card */}
        <View style={styles.productCard}>
          <View style={styles.productThumb}>
            {order.image_url ? (
              <Image source={{ uri: order.image_url }} style={styles.productThumbImage} />
            ) : (
              <View style={styles.imagePlaceholder} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.productTitle} numberOfLines={2}>
              {title}
            </Text>
            <Text style={styles.productPrice}>{money(amount)}</Text>
          </View>
        </View>

        {/* Status + order meta */}
        <View style={styles.section}>
          <View style={styles.row}>
            <Text style={styles.label}>Status</Text>
            <View style={[styles.statusPill, { backgroundColor: pill.bg }]}>
              <Text style={[styles.statusText, { color: pill.fg }]}>
                {statusLabel(order.status)}
              </Text>
            </View>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Order reference</Text>
            <Text style={styles.value}>#{order.id.slice(0, 8)}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Placed on</Text>
            <Text style={styles.value}>
              {new Date(order.created_at).toLocaleString('en-KE', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
          </View>
          {order.quantity ? (
            <View style={styles.row}>
              <Text style={styles.label}>Quantity</Text>
              <Text style={styles.value}>{order.quantity}</Text>
            </View>
          ) : null}
          {order.fulfillment_method ? (
            <View style={styles.row}>
              <Text style={styles.label}>Fulfilment</Text>
              <Text style={styles.value}>{order.fulfillment_method}</Text>
            </View>
          ) : null}
        </View>

        {/* Counterparty */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {isBuyer ? 'Seller' : 'Buyer'}
          </Text>
          <Text style={styles.counterpartyName}>
            {isBuyer ? order.seller_name : order.buyer_name}
          </Text>
          <Text style={styles.counterpartyPhone}>
            {isBuyer
              ? order.seller_phone ?? 'Phone not provided'
              : order.buyer_phone ?? 'Phone not provided'}
          </Text>
        </View>

        {/* Deadline panel */}
        {isPaymentOpen && (
          <View style={[styles.deadlinePanel, deadlinePassed && styles.deadlinePanelPassed]}>
            <Text
              style={[
                styles.deadlineText,
                deadlinePassed && { color: theme.colors.danger },
              ]}
            >
              {deadlinePassed
                ? 'Payment deadline reached'
                : remainingTime(order.payment_expires_at)}
            </Text>
            <Text style={styles.helperText}>
              {isBuyer
                ? 'Upload payment proof before the reservation expires.'
                : 'Waiting for the buyer to submit payment proof.'}
            </Text>
          </View>
        )}

        {/* Rejection */}
        {order.status === 'payment_rejected' && order.payment_rejection_reason && (
          <View style={styles.rejectionPanel}>
            <Text style={styles.rejectionTitle}>Seller's rejection reason</Text>
            <Text style={styles.rejectionText}>{order.payment_rejection_reason}</Text>
          </View>
        )}

        {/* Proof */}
        {order.status === 'payment_submitted' && (
          <View style={styles.proofPanel}>
            <Text style={styles.proofTitle}>M-Pesa payment proof</Text>
            {order.proofUrl ? (
              <Pressable onPress={() => Linking.openURL(order.proofUrl!)}>
                <Image source={{ uri: order.proofUrl }} style={styles.proofImage} resizeMode="contain" />
                <Text style={styles.proofLink}>Open payment proof</Text>
              </Pressable>
            ) : (
              <Text style={styles.helperText}>
                Payment proof submitted. Refresh if the image is not available yet.
              </Text>
            )}
            {isSeller && (
              <Text style={styles.warningText}>
                Verify the money in your own M-Pesa account. Do not rely on the screenshot alone.
              </Text>
            )}
          </View>
        )}

        {/* Upload button */}
        {canUpload && (
          <Pressable
            style={styles.primaryButton}
            disabled={busyOrder === order.id}
            onPress={uploadProof}
          >
            {busyOrder === order.id ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryButtonText}>
                {order.status === 'payment_rejected'
                  ? 'Upload new payment proof'
                  : 'Upload M-Pesa payment proof'}
              </Text>
            )}
          </Pressable>
        )}

        {/* Seller actions */}
        {canReview && (
          <View style={styles.sellerActions}>
            <Pressable
              style={styles.primaryButton}
              disabled={busyOrder === order.id}
              onPress={confirmPayment}
            >
              {busyOrder === order.id ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryButtonText}>Confirm money received</Text>
              )}
            </Pressable>

            <Text style={styles.inputLabel}>Reason for rejecting proof</Text>
            <TextInput
              value={rejectReason}
              onChangeText={setRejectReason}
              placeholder="Explain why the proof cannot be accepted"
              placeholderTextColor={theme.colors.muted}
              multiline
              style={styles.reasonInput}
            />
            <Pressable
              style={styles.rejectButton}
              disabled={busyOrder === order.id}
              onPress={rejectPayment}
            >
              <Text style={styles.rejectButtonText}>Reject payment proof</Text>
            </Pressable>
          </View>
        )}

        {/* Completed / expired */}
        {order.status === 'completed' && (
          <Text style={styles.completedText}>
            Payment confirmed by the seller. Sale completed.
          </Text>
        )}

        {order.status === 'expired' && (
          <Text style={styles.expiredText}>
            The reservation expired. The stock is available again.
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },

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

  /* Content */
  content: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 60,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },

  /* Product card */
  productCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 12,
    marginBottom: 14,
    ...theme.shadow.card,
  },
  productThumb: {
    width: 64,
    height: 64,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: theme.colors.imageBg,
  },
  productThumbImage: { width: '100%', height: '100%' },
  imagePlaceholder: { flex: 1, backgroundColor: theme.colors.imageBg },
  productTitle: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 18,
  },
  productPrice: {
    color: theme.colors.price,
    fontSize: 15,
    fontWeight: '900',
    marginTop: 4,
  },

  /* Sections */
  section: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 14,
    marginBottom: 14,
    ...theme.shadow.card,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '900',
    marginBottom: 8,
    letterSpacing: 0.2,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  label: {
    color: theme.colors.secondary,
    fontSize: 12,
  },
  value: {
    color: theme.colors.text,
    fontSize: 12.5,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'right',
    marginLeft: 12,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  statusText: {
    fontSize: 10.5,
    fontWeight: '800',
  },

  counterpartyName: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  counterpartyPhone: {
    color: theme.colors.secondary,
    fontSize: 12,
    marginTop: 3,
  },

  /* Deadline / rejection / proof panels */
  deadlinePanel: {
    padding: 13,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.orangeSoft,
    marginBottom: 14,
  },
  deadlinePanelPassed: { backgroundColor: '#FFEDEC' },
  deadlineText: {
    color: theme.colors.orangeDark,
    fontWeight: '900',
    fontSize: 14,
  },
  helperText: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
    textAlign: 'left',
  },
  rejectionPanel: {
    padding: 13,
    borderRadius: theme.radius.md,
    backgroundColor: '#FFEDEC',
    marginBottom: 14,
  },
  rejectionTitle: {
    color: theme.colors.danger,
    fontWeight: '800',
    fontSize: 12,
    marginBottom: 4,
  },
  rejectionText: {
    color: theme.colors.text,
    fontSize: 13,
    lineHeight: 18,
  },
  proofPanel: {
    padding: 13,
    borderRadius: theme.radius.md,
    backgroundColor: '#E9F6FB',
    marginBottom: 14,
  },
  proofTitle: {
    color: '#0E7C99',
    fontWeight: '900',
    fontSize: 12.5,
    marginBottom: 8,
  },
  proofImage: {
    width: '100%',
    height: 220,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
  },
  proofLink: {
    color: theme.colors.orangeDark,
    fontWeight: '800',
    fontSize: 12.5,
    marginTop: 8,
  },
  warningText: {
    color: theme.colors.danger,
    fontSize: 11.5,
    lineHeight: 17,
    marginTop: 10,
  },

  /* Buttons */
  primaryButton: {
    minHeight: 50,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
    marginBottom: 12,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '900',
  },
  sellerActions: { marginTop: 4 },
  inputLabel: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 6,
    marginBottom: 6,
  },
  reasonInput: {
    minHeight: 76,
    backgroundColor: theme.colors.elevatedHigh,
    padding: 12,
    color: theme.colors.text,
    textAlignVertical: 'top',
    borderRadius: theme.radius.md,
    fontSize: 13,
    marginBottom: 10,
  },
  rejectButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: theme.colors.danger,
    backgroundColor: '#FFF5F5',
    borderRadius: theme.radius.pill,
  },
  rejectButtonText: {
    color: theme.colors.danger,
    fontWeight: '900',
    fontSize: 13,
  },

  completedText: {
    color: theme.colors.green,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    padding: 12,
    backgroundColor: theme.colors.greenLight,
    borderRadius: theme.radius.md,
  },
  expiredText: {
    color: theme.colors.danger,
    fontSize: 12.5,
    textAlign: 'center',
    padding: 12,
    backgroundColor: '#FFEDEC',
    borderRadius: theme.radius.md,
  },

  /* States */
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 30,
  },
  notFoundTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: theme.colors.text,
    textAlign: 'center',
  },
});