import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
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
  image_url?: string | null;   // NEW: first listing image
};

type Tab = 'all' | 'buying' | 'selling';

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
    completed: 'Payment confirmed · Sale completed',
    expired: 'Expired',
    cancelled: 'Cancelled',
  };
  return labels[status] ?? status.replaceAll('_', ' ');
}

export default function OrdersScreen() {
  const { session } = useAuth();
  const userId = session?.user?.id;

  const [orders, setOrders] = useState<Order[]>([]);
  const [tab, setTab] = useState<Tab>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyOrder, setBusyOrder] = useState<string | null>(null);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [clock, setClock] = useState(Date.now());

  const loadOrders = useCallback(async (showLoader = true) => {
    if (!userId) {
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
        .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const baseOrders = (data ?? []) as Order[];
      if (baseOrders.length === 0) {
        setOrders([]);
        return;
      }

      const ids = baseOrders.map((order) => order.id);
      const profileIds = [
        ...new Set(baseOrders.flatMap((order) => [order.buyer_id, order.seller_id])),
      ];

      const [itemsResult, proofsResult, profilesResult] = await Promise.all([
        supabase.from('order_items').select('*').in('order_id', ids),
        supabase.from('order_payment_proofs')
          .select('id,order_id,uploaded_by,storage_path,created_at')
          .in('order_id', ids)
          .order('created_at', { ascending: false }),
        supabase.from('profiles')
          .select('id,full_name,phone')
          .in('id', profileIds),
      ]);

      if (itemsResult.error) throw itemsResult.error;
      if (proofsResult.error) throw proofsResult.error;
      if (profilesResult.error) throw profilesResult.error;

      const profiles = profilesResult.data ?? [];
      const items = itemsResult.data ?? [];
      const proofs = proofsResult.data ?? [];

      // NEW: collect listing ids from order_items and load first image per listing.
      const listingIds = [
        ...new Set(
          items
            .map((it: any) => it.listing_id)
            .filter((v: any): v is string => typeof v === 'string' && v.length > 0),
        ),
      ];

      let mediaByListing: Record<string, string> = {};
      if (listingIds.length > 0) {
        const { data: mediaRows, error: mediaError } = await supabase
          .from('listing_media')
          .select('listing_id,media_url,media_type,sort_order')
          .in('listing_id', listingIds)
          .eq('media_type', 'image')
          .order('sort_order', { ascending: true });

        if (mediaError) {
          console.warn('Listing media could not be loaded:', mediaError.message);
        } else {
          for (const row of (mediaRows ?? []) as any[]) {
            if (row.listing_id && !mediaByListing[row.listing_id]) {
              mediaByListing[row.listing_id] = row.media_url;
            }
          }
        }
      }

      const enriched = await Promise.all(baseOrders.map(async (order) => {
        const orderItems = items.filter((item: any) => item.order_id === order.id);
        const proof = proofs.find((item: any) => item.order_id === order.id);

        let proofUrl: string | null = null;
        if (proof?.storage_path) {
          const { data: signed, error: signedError } = await supabase.storage
            .from('order-payment-proofs')
            .createSignedUrl(proof.storage_path, 300);

          if (!signedError) proofUrl = signed?.signedUrl ?? null;
        }

        const buyer = profiles.find((p: any) => p.id === order.buyer_id);
        const seller = profiles.find((p: any) => p.id === order.seller_id);

        const firstItem = orderItems[0];
        const imageUrl =
          (firstItem?.listing_id && mediaByListing[firstItem.listing_id]) ||
          firstItem?.image_url ||
          null;

        return {
          ...order,
          items: orderItems,
          buyer_name: buyer?.full_name ?? 'Buyer',
          seller_name: seller?.full_name ?? 'Seller',
          buyer_phone: order.buyer_phone ?? buyer?.phone ?? null,
          seller_phone: order.seller_phone ?? seller?.phone ?? null,
          proofPath: proof?.storage_path ?? null,
          proofUrl,
          image_url: imageUrl,
        } as Order;
      }));

      setOrders(enriched);
    } catch (error: any) {
      message('Orders could not be loaded', error?.message ?? 'Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    const interval = setInterval(() => {
      setClock(Date.now());
      supabase.rpc('expire_fast_store_payment_orders').then(({ error }) => {
        if (error) console.warn('Order expiry check:', error.message);
      });
    }, 15000);

    return () => clearInterval(interval);
  }, []);

  const refresh = () => {
    setRefreshing(true);
    loadOrders(false);
  };

  const uploadProof = async (order: Order) => {
    if (!userId) return;

    const deadline = order.payment_expires_at
      ? new Date(order.payment_expires_at).getTime()
      : 0;

    if (deadline <= Date.now()) {
      message('Payment time expired', 'This order can no longer accept payment proof.');
      await loadOrders();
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
        .upload(path, blob, {
          contentType,
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data: proofId, error: submitError } = await supabase.rpc(
        'submit_fast_store_order_payment_proof',
        {
          p_order_id: order.id,
          p_storage_path: path,
        },
      );

      if (submitError) throw submitError;

      if (!proofId) {
        throw new Error('The payment deadline has expired. This order cannot accept proof.');
      }

      message(
        'Payment proof submitted',
        'The seller can now review your proof and check their M-Pesa account.',
      );

      await loadOrders(false);
    } catch (error: any) {
      message('Upload failed', error?.message ?? 'Unable to submit payment proof.');
    } finally {
      setBusyOrder(null);
    }
  };

  const confirmPayment = async (order: Order) => {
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
      await loadOrders(false);
    } catch (error: any) {
      message('Could not confirm payment', error?.message ?? 'Please refresh and try again.');
    } finally {
      setBusyOrder(null);
    }
  };

  const rejectPayment = async (order: Order) => {
    const reason = (rejectReasons[order.id] ?? '').trim();

    if (reason.length < 3) {
      message('Reason required', 'Enter a short explanation before rejecting this payment proof.');
      return;
    }

    setBusyOrder(order.id);
    try {
      const { data, error } = await supabase.rpc(
        'reject_fast_store_order_payment',
        {
          p_order_id: order.id,
          p_reason: reason,
        },
      );

      if (error) throw error;

      message(
        data === 'expired' ? 'Order expired' : 'Proof rejected',
        data === 'expired'
          ? 'The payment window has expired and the reserved stock has been released.'
          : 'The buyer can review your reason and submit another proof before the deadline.',
      );

      setRejectReasons((current) => ({ ...current, [order.id]: '' }));
      await loadOrders(false);
    } catch (error: any) {
      message('Could not reject proof', error?.message ?? 'Please try again.');
    } finally {
      setBusyOrder(null);
    }
  };

  const visibleOrders = orders.filter((order) => {
    if (tab === 'buying') return order.buyer_id === userId;
    if (tab === 'selling') return order.seller_id === userId;
    return true;
  });

  const renderOrder = (order: Order) => {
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

    return (
      <View key={order.id} style={styles.orderCard}>
        <View style={styles.orderHeader}>
          {/* NEW: item thumbnail */}
          <View style={styles.orderThumb}>
            {order.image_url ? (
              <Image
                source={{ uri: order.image_url }}
                style={styles.orderThumbImage}
                resizeMode="cover"
              />
            ) : (
              <Ionicons name="image-outline" size={22} color={theme.colors.muted} />
            )}
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.orderTitle} numberOfLines={2}>{title}</Text>
            <Text style={styles.orderDate}>
              {new Date(order.created_at).toLocaleString()}
            </Text>
          </View>
          <View style={styles.statusPill}>
            <Text style={styles.statusText}>{statusLabel(order.status)}</Text>
          </View>
        </View>

        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Order total</Text>
          <Text style={styles.amount}>{money(amount)}</Text>
        </View>

        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Quantity</Text>
          <Text style={styles.detailValue}>
            {order.quantity ?? item?.quantity ?? '—'}
          </Text>
        </View>

        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Fulfilment</Text>
          <Text style={styles.detailValue}>
            {order.fulfillment_method ?? '—'}
          </Text>
        </View>

        <View style={styles.divider} />

        <Text style={styles.sectionLabel}>
          {isBuyer ? 'Seller details' : 'Buyer details'}
        </Text>
        <Text style={styles.personName}>
          {isBuyer ? order.seller_name : order.buyer_name}
        </Text>
        <Text style={styles.detailValue}>
          Contact: {isBuyer ? order.seller_phone ?? 'Not provided' : order.buyer_phone ?? 'Not provided'}
        </Text>

        {isPaymentOpen && (
          <View style={styles.deadlinePanel}>
            <Text style={styles.deadlineText}>
              {deadlinePassed ? 'Payment deadline reached' : remainingTime(order.payment_expires_at)}
            </Text>
            <Text style={styles.helperText}>
              {isBuyer
                ? 'Upload your payment proof before the five-minute reservation expires.'
                : 'This order is waiting for the buyer to submit payment proof.'}
            </Text>
          </View>
        )}

        {order.status === 'payment_rejected' && order.payment_rejection_reason && (
          <View style={styles.rejectionPanel}>
            <Text style={styles.rejectionTitle}>Seller's rejection reason</Text>
            <Text style={styles.rejectionText}>{order.payment_rejection_reason}</Text>
          </View>
        )}

        {order.status === 'payment_submitted' && (
          <View style={styles.proofPanel}>
            <Text style={styles.sectionLabel}>M-Pesa payment proof</Text>
            {order.proofUrl ? (
              <Pressable onPress={() => Linking.openURL(order.proofUrl!)}>
                <Image source={{ uri: order.proofUrl }} style={styles.proofImage} resizeMode="contain" />
                <Text style={styles.linkText}>Open payment proof</Text>
              </Pressable>
            ) : (
              <Text style={styles.helperText}>Payment proof is submitted. Refresh if the image is not yet available.</Text>
            )}
            {isSeller && (
              <Text style={styles.warningText}>
                Verify the money in your own M-Pesa account. Do not rely on the screenshot alone.
              </Text>
            )}
          </View>
        )}

        {canUpload && (
          <Pressable
            style={styles.primaryButton}
            disabled={busyOrder === order.id}
            onPress={() => uploadProof(order)}
          >
            {busyOrder === order.id
              ? <ActivityIndicator color="#fff" />
              : <Text style={styles.primaryButtonText}>
                  {order.status === 'payment_rejected' ? 'Upload new payment proof' : 'Upload M-Pesa payment proof'}
                </Text>}
          </Pressable>
        )}

        {canReview && (
          <View style={styles.sellerActions}>
            <Pressable
              style={styles.primaryButton}
              disabled={busyOrder === order.id}
              onPress={() => confirmPayment(order)}
            >
              {busyOrder === order.id
                ? <ActivityIndicator color="#fff" />
                : <Text style={styles.primaryButtonText}>Confirm money received</Text>}
            </Pressable>

            <Text style={styles.label}>Reason for rejecting proof</Text>
            <TextInput
              value={rejectReasons[order.id] ?? ''}
              onChangeText={(value) => setRejectReasons((current) => ({
                ...current,
                [order.id]: value,
              }))}
              placeholder="Explain why the proof cannot be accepted"
              placeholderTextColor={theme.colors.muted}
              multiline
              style={styles.reasonInput}
            />
            <Pressable
              style={styles.rejectButton}
              disabled={busyOrder === order.id}
              onPress={() => rejectPayment(order)}
            >
              <Text style={styles.rejectButtonText}>Reject payment proof</Text>
            </Pressable>
          </View>
        )}

        {order.status === 'completed' && (
          <View style={styles.completedPanel}>
            <Text style={styles.completedText}>
              Payment confirmed by the seller. Sale completed.
            </Text>
          </View>
        )}

        {order.status === 'expired' && (
          <Text style={styles.expiredText}>
            The reservation expired. The stock is available again.
          </Text>
        )}

        <Text style={styles.orderId}>Order reference: {order.id}</Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.header}>
        <Text style={styles.heading}>Orders</Text>
        <Text style={styles.subtitle}>Track purchases and manage customer orders.</Text>
      </View>

      <View style={styles.tabs}>
        {([
          ['all', 'All'],
          ['buying', 'Buying'],
          ['selling', 'Selling'],
        ] as [Tab, string][]).map(([key, label]) => (
          <Pressable
            key={key}
            onPress={() => setTab(key)}
            style={[styles.tab, tab === key && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.orange} />
          <Text style={styles.helperText}>Loading orders...</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={theme.colors.orange}
              colors={[theme.colors.orange]}
            />
          }
        >
          {visibleOrders.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No orders yet</Text>
              <Text style={styles.helperText}>
                Orders will appear here when you buy or sell an item.
              </Text>
            </View>
          ) : visibleOrders.map(renderOrder)}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 12 },
  heading: { fontSize: 24, fontWeight: '900', color: theme.colors.text, letterSpacing: -0.6 },
  subtitle: { marginTop: 4, color: theme.colors.secondary, fontSize: 12 },
  tabs: { flexDirection: 'row', paddingHorizontal: 18, gap: 8, marginBottom: 12 },
  tab: {
    flex: 1, paddingVertical: 10, alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1, borderColor: theme.colors.border,
    borderRadius: theme.radius.pill,
  },
  tabActive: { backgroundColor: theme.colors.orange, borderColor: theme.colors.orange },
  tabText: { fontSize: 12, fontWeight: '800', color: theme.colors.secondary },
  tabTextActive: { color: '#FFFFFF' },
  listContent: { paddingHorizontal: 18, paddingBottom: 60 },
  orderCard: {
    backgroundColor: theme.colors.card,
    borderWidth: 1, borderColor: theme.colors.hairline,
    padding: 16, marginBottom: 14,
    ...theme.shadow.card,
  },
  orderHeader: {
    flexDirection: 'row', alignItems: 'flex-start',
    gap: 12, marginBottom: 12,
  },
  orderThumb: {
    width: 56, height: 56,
    backgroundColor: theme.colors.imageBg,
    borderWidth: 1, borderColor: theme.colors.hairline,
    alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden',
  },
  orderThumbImage: { width: '100%', height: '100%' },
  orderTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
  orderDate: { marginTop: 4, color: theme.colors.muted, fontSize: 11 },
  statusPill: {
    backgroundColor: theme.colors.orangeSoft,
    paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: theme.radius.pill,
  },
  statusText: { fontSize: 10, fontWeight: '800', color: theme.colors.orangeDark },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 },
  detailLabel: { color: theme.colors.secondary, fontSize: 12 },
  detailValue: { color: theme.colors.text, fontSize: 12, fontWeight: '600' },
  amount: { color: theme.colors.price, fontSize: 15, fontWeight: '900' },
  divider: { height: 1, backgroundColor: theme.colors.hairline, marginVertical: 12 },
  sectionLabel: {
    color: theme.colors.secondary, fontSize: 11, fontWeight: '800',
    marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5,
  },
  personName: { color: theme.colors.text, fontSize: 14, fontWeight: '700', marginBottom: 4 },
  helperText: { fontSize: 12, lineHeight: 18, color: theme.colors.secondary },
  deadlinePanel: {
    marginTop: 14, padding: 13,
    borderWidth: 1, borderColor: theme.colors.orange,
    backgroundColor: theme.colors.orangeTint,
  },
  deadlineText: { color: theme.colors.orangeDark, fontWeight: '900', fontSize: 15, marginBottom: 5 },
  rejectionPanel: {
    marginTop: 12, padding: 12,
    backgroundColor: theme.colors.orangeTint,
    borderLeftWidth: 3, borderLeftColor: theme.colors.danger,
  },
  rejectionTitle: { color: theme.colors.danger, fontWeight: '800', fontSize: 12, marginBottom: 5 },
  rejectionText: { color: theme.colors.text, fontSize: 13 },
  proofPanel: { marginTop: 14, padding: 12, borderWidth: 1, borderColor: theme.colors.border },
  proofImage: {
    width: '100%', height: 220,
    backgroundColor: theme.colors.imageBg, marginVertical: 8,
  },
  linkText: { color: theme.colors.orange, fontWeight: '800', fontSize: 13 },
  warningText: { color: theme.colors.danger, fontSize: 12, lineHeight: 18, marginTop: 10 },
  primaryButton: {
    minHeight: 48, paddingHorizontal: 14,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.colors.orange, marginTop: 14,
    borderRadius: theme.radius.md,
  },
  primaryButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  sellerActions: { marginTop: 8 },
  label: { color: theme.colors.text, fontSize: 12, fontWeight: '800', marginTop: 14, marginBottom: 7 },
  reasonInput: {
    minHeight: 76, borderWidth: 1, borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface, padding: 12,
    color: theme.colors.text, textAlignVertical: 'top',
    borderRadius: theme.radius.md,
  },
  rejectButton: {
    minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: theme.colors.danger,
    marginTop: 10, borderRadius: theme.radius.md,
  },
  rejectButtonText: { color: theme.colors.danger, fontWeight: '900', fontSize: 13 },
  completedPanel: { marginTop: 14, padding: 12, backgroundColor: theme.colors.greenLight },
  completedText: { color: theme.colors.green, fontSize: 13, fontWeight: '700' },
  expiredText: { color: theme.colors.danger, fontSize: 12, marginTop: 12 },
  orderId: { color: theme.colors.muted, fontSize: 9, marginTop: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  empty: {
    padding: 30, alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderWidth: 1, borderColor: theme.colors.hairline,
    marginTop: 20,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.text, marginBottom: 7 },
});