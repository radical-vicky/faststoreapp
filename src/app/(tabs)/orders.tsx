import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, router, type Href } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { theme } from '../../constants/theme';

type Order = {
  id: string;
  buyer_id: string;
  seller_id: string;
  status: string;
  total_amount?: number | string | null;
  total_price?: number | string | null;
  quantity?: number | null;
  fulfillment_method?: string | null;
  created_at: string;
  buyer_name?: string;
  seller_name?: string;
  items?: any[];
  image_url?: string | null;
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

export default function OrdersScreen() {
  const { session } = useAuth();
  const userId = session?.user?.id;

  const [orders, setOrders] = useState<Order[]>([]);
  const [tab, setTab] = useState<Tab>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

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

      const [itemsResult, profilesResult] = await Promise.all([
        supabase.from('order_items').select('*').in('order_id', ids),
        supabase.from('profiles').select('id,full_name').in('id', profileIds),
      ]);

      if (itemsResult.error) throw itemsResult.error;
      if (profilesResult.error) throw profilesResult.error;

      const profiles = profilesResult.data ?? [];
      const items = itemsResult.data ?? [];

      const listingIds = [
        ...new Set(
          items
            .map((it: any) => it.listing_id)
            .filter((v: any): v is string => typeof v === 'string' && v.length > 0),
        ),
      ];

      let mediaByListing: Record<string, string> = {};
      if (listingIds.length > 0) {
        const { data: mediaRows } = await supabase
          .from('listing_media')
          .select('listing_id,media_url,media_type,sort_order')
          .in('listing_id', listingIds)
          .eq('media_type', 'image')
          .order('sort_order', { ascending: true });

        for (const row of (mediaRows ?? []) as any[]) {
          if (row.listing_id && !mediaByListing[row.listing_id]) {
            mediaByListing[row.listing_id] = row.media_url;
          }
        }
      }

      const enriched: Order[] = baseOrders.map((order) => {
        const orderItems = items.filter((item: any) => item.order_id === order.id);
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
          image_url: imageUrl,
        };
      });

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

  const refresh = () => {
    setRefreshing(true);
    loadOrders(false);
  };

  const visibleOrders = orders.filter((order) => {
    if (tab === 'buying') return order.buyer_id === userId;
    if (tab === 'selling') return order.seller_id === userId;
    return true;
  });

  const openOrder = (orderId: string) => {
    router.push({ pathname: '/orders/[id]', params: { id: orderId } } as Href);
  };

  const renderOrder = (order: Order) => {
    const item = order.items?.[0];
    const title = item?.title ?? item?.listing_title ?? 'Marketplace order';
    const amount = order.total_amount ?? order.total_price
      ?? (Number(item?.price ?? 0) * Number(item?.quantity ?? order.quantity ?? 1));

    const pill = statusPillStyle(order.status);

    return (
      <Pressable
        key={order.id}
        onPress={() => openOrder(order.id)}
        style={({ pressed }) => [styles.orderCard, pressed && styles.orderCardPressed]}
      >
        <View style={styles.orderTop}>
          <View style={styles.orderThumb}>
            {order.image_url ? (
              <Image source={{ uri: order.image_url }} style={styles.orderThumbImage} />
            ) : (
              <View style={styles.imagePlaceholder} />
            )}
          </View>

          <View style={styles.orderHeaderText}>
            <Text style={styles.orderTitle} numberOfLines={2}>
              {title}
            </Text>
            <Text style={styles.orderPrice}>{money(amount)}</Text>
          </View>

          <View style={styles.orderHeaderRight}>
            <View style={[styles.statusPill, { backgroundColor: pill.bg }]}>
              <Text style={[styles.statusText, { color: pill.fg }]} numberOfLines={1}>
                {statusLabel(order.status)}
              </Text>
            </View>
            <Text style={styles.orderDate}>
              {new Date(order.created_at).toLocaleDateString('en-KE', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </Text>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)' as Href);
          }}
          style={styles.backButton}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>My Orders</Text>
      </View>

      {/* Tabs */}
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
          ) : (
            visibleOrders.map(renderOrder)
          )}
        </ScrollView>
      )}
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

  /* Tabs */
  tabs: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  tab: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.elevatedHigh,
  },
  tabActive: { backgroundColor: theme.colors.orange },
  tabText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: theme.colors.secondary,
  },
  tabTextActive: { color: '#FFFFFF', fontWeight: '800' },

  /* List */
  listContent: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 60,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },

  /* Order card (compact, tappable) */
  orderCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 14,
    marginBottom: 12,
    ...theme.shadow.card,
  },
  orderCardPressed: {
    opacity: 0.85,
  },
  orderTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  orderThumb: {
    width: 64,
    height: 64,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: theme.colors.imageBg,
  },
  orderThumbImage: { width: '100%', height: '100%' },
  imagePlaceholder: {
    flex: 1,
    backgroundColor: theme.colors.imageBg,
  },
  orderHeaderText: { flex: 1, minWidth: 0 },
  orderTitle: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 18,
  },
  orderPrice: {
    color: theme.colors.price,
    fontSize: 15,
    fontWeight: '900',
    marginTop: 4,
  },
  orderHeaderRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
    maxWidth: 120,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  orderDate: {
    color: theme.colors.secondary,
    fontSize: 11,
    fontWeight: '600',
  },

  /* States */
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 30,
  },
  helperText: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
    textAlign: 'center',
  },
  empty: {
    padding: 30,
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    marginTop: 20,
    ...theme.shadow.card,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.colors.text,
    marginBottom: 7,
  },
});