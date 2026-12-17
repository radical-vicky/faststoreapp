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
import { router, type Href } from 'expo-router';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../lib/auth-context';
import { theme } from '../../../constants/theme';

type Status = 'active' | 'pending' | 'rejected' | 'draft' | 'sold' | 'archived';
type Product = {
  id: string;
  title: string;
  price: number;
  currency: string;
  quantity: number;
  status: Status;
  rejection_reason: string | null;
  town: string;
  county: string;
  created_at: string;
  listing_media: { id: string; media_url: string; media_type: string; sort_order: number }[];
};

const filters: { label: string; value: Status | 'all' }[] = [
  { label: 'All', value: 'all' },
  { label: 'Active', value: 'active' },
  { label: 'Pending', value: 'pending' },
  { label: 'Rejected', value: 'rejected' },
  { label: 'Drafts', value: 'draft' },
  { label: 'Sold', value: 'sold' },
  { label: 'Archived', value: 'archived' },
];

const statusLabel: Record<Status, string> = {
  active: 'Published',
  pending: 'Under review',
  rejected: 'Rejected',
  draft: 'Draft',
  sold: 'Sold',
  archived: 'Archived',
};

function statusPillStyle(status: Status): { bg: string; fg: string } {
  switch (status) {
    case 'active':
      return { bg: theme.colors.greenLight, fg: theme.colors.green };
    case 'pending':
      return { bg: '#FFF1E6', fg: theme.colors.orangeDark };
    case 'rejected':
      return { bg: '#FFEDEC', fg: theme.colors.danger };
    case 'sold':
      return { bg: '#EEF0FF', fg: '#4B4FD6' };
    case 'draft':
    case 'archived':
    default:
      return { bg: '#F2F2F5', fg: '#5C5C66' };
  }
}

function notify(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

export default function SellerProductsScreen() {
  const { session } = useAuth();
  const [items, setItems] = useState<Product[]>([]);
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (!session?.user?.id) {
      setItems([]);
      setLoading(false);
      return;
    }
    if (refresh) setRefreshing(true);
    else setLoading(true);

    const { data, error } = await supabase
      .from('listings')
      .select(`
        id,title,price,currency,quantity,status,rejection_reason,
        town,county,created_at,
        listing_media(id,media_url,media_type,sort_order)
      `)
      .eq('seller_id', session.user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('My Products load failed:', error);
      notify('Unable to load products', error.message);
    } else {
      setItems((data || []).map((item: any) => ({
        ...item,
        listing_media: [...(item.listing_media || [])].sort(
          (a: any, b: any) => a.sort_order - b.sort_order
        ),
      })));
    }
    setLoading(false);
    setRefreshing(false);
  }, [session?.user?.id]);

  useEffect(() => { load(); }, [load]);

  const perform = async (item: Product, action: string) => {
    const messages: Record<string, string> = {
      archive: 'Remove this published product from public sale?',
      sold: 'Mark this product as sold?',
      delete: 'Permanently remove this product? Existing order history will be preserved. Removal is blocked while an order is pending or accepted.',
      resubmit: 'Send this corrected product for admin review?',
    };

    const execute = async () => {
      setBusyId(item.id);
      const { data, error } = await supabase.rpc('manage_fast_store_listing', {
        p_listing_id: item.id,
        p_action: action,
        p_changes: {},
      });
      setBusyId(null);

      if (error) {
        notify('Action unsuccessful', error.message);
        return;
      }
      notify('Product updated', action === 'delete'
        ? 'The listing has been removed. Existing order history has been preserved.'
        : `Product status: ${data?.status || 'updated'}.`);
      await load(true);
    };

    if (Platform.OS === 'web') {
      if (window.confirm(messages[action] || 'Continue?')) await execute();
    } else {
      Alert.alert('Confirm action', messages[action] || 'Continue?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', onPress: () => { void execute(); } },
      ]);
    }
  };

  const visible = filter === 'all'
    ? items
    : items.filter(item => item.status === filter);

  if (loading) {
    return (
      <SafeAreaView style={styles.center} edges={['top']}>
        <ActivityIndicator color={theme.colors.orange} size="large" />
        <Text style={styles.muted}>Loading your products...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile' as Href)}
          style={styles.backButton}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>My Products</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor={theme.colors.orange}
            colors={[theme.colors.orange]}
          />
        }
      >
        {/* Chip filters */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filters}
        >
          {filters.map(f => {
            const active = filter === f.value;
            return (
              <Pressable
                key={f.value}
                onPress={() => setFilter(f.value)}
                style={[styles.filter, active && styles.filterActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {visible.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No products here yet</Text>
            <Text style={styles.muted}>
              Products you create will appear here with their current status.
            </Text>
            <Pressable
              style={styles.primary}
              onPress={() => router.push('/(tabs)/sell' as Href)}
            >
              <Text style={styles.primaryText}>Add a product</Text>
            </Pressable>
          </View>
        ) : (
          visible.map(item => {
            const first = item.listing_media?.[0];
            const pill = statusPillStyle(item.status);

            return (
              <View key={item.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.thumb}>
                    {first ? (
                      <Image source={{ uri: first.media_url }} style={styles.thumbImage} />
                    ) : (
                      <View style={styles.imagePlaceholder}>
                        <Text style={styles.thumbInitial}>
                          {item.title.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.info}>
                    <Text style={styles.productTitle} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={styles.price}>
                      {item.currency} {Number(item.price).toLocaleString('en-KE')}
                    </Text>
                    <Text style={styles.meta}>{item.quantity} available · {item.town}, {item.county}</Text>
                  </View>

                  <View style={[styles.statusPill, { backgroundColor: pill.bg }]}>
                    <Text style={[styles.statusText, { color: pill.fg }]}>
                      {statusLabel[item.status]}
                    </Text>
                  </View>
                </View>

                {item.status === 'rejected' && !!item.rejection_reason && (
                  <View style={styles.rejection}>
                    <Text style={styles.rejectionTitle}>Admin feedback</Text>
                    <Text style={styles.rejectionText}>{item.rejection_reason}</Text>
                  </View>
                )}

                <View style={styles.actions}>
                  {['draft', 'pending', 'active', 'rejected'].includes(item.status) && (
                    <Pressable
                      style={styles.action}
                      onPress={() => router.push(`/seller/products/${item.id}` as Href)}
                    >
                      <Text style={styles.actionText}>Edit</Text>
                    </Pressable>
                  )}
                  {item.status === 'active' && (
                    <>
                      <Pressable
                        style={styles.action}
                        disabled={busyId === item.id}
                        onPress={() => perform(item, 'sold')}
                      >
                        <Text style={styles.actionText}>Mark sold</Text>
                      </Pressable>
                      <Pressable
                        style={styles.action}
                        disabled={busyId === item.id}
                        onPress={() => perform(item, 'archive')}
                      >
                        <Text style={styles.actionText}>Archive</Text>
                      </Pressable>
                    </>
                  )}
                  {item.status === 'rejected' && (
                    <Pressable
                      style={styles.action}
                      disabled={busyId === item.id}
                      onPress={() => perform(item, 'resubmit')}
                    >
                      <Text style={styles.actionText}>Resubmit</Text>
                    </Pressable>
                  )}
                  {['draft', 'pending', 'sold', 'archived'].includes(item.status) && (
                    <Pressable
                      style={styles.deleteAction}
                      disabled={busyId === item.id}
                      onPress={() => perform(item, 'delete')}
                    >
                      <Text style={styles.deleteText}>Delete</Text>
                    </Pressable>
                  )}
                  {busyId === item.id && (
                    <ActivityIndicator size="small" color={theme.colors.orange} />
                  )}
                </View>
              </View>
            );
          })
        )}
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
    gap: 12,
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

  container: {
    paddingHorizontal: 18,
    paddingBottom: 50,
    width: '100%',
    maxWidth: 900,
    alignSelf: 'center',
  },

  /* Filters */
  filters: {
    gap: 8,
    paddingVertical: 14,
  },
  filter: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.elevatedHigh,
  },
  filterActive: { backgroundColor: theme.colors.orange },
  filterText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.secondary,
  },
  filterTextActive: { color: '#FFFFFF', fontWeight: '800' },

  /* Product card */
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 14,
    marginBottom: 12,
    ...theme.shadow.card,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: theme.colors.imageBg,
  },
  thumbImage: { width: '100%', height: '100%' },
  imagePlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.imageBg,
  },
  thumbInitial: {
    fontSize: 24,
    fontWeight: '900',
    color: theme.colors.muted,
  },
  info: { flex: 1, minWidth: 0 },
  productTitle: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 18,
  },
  price: {
    fontSize: 15,
    fontWeight: '900',
    color: theme.colors.price,
    marginTop: 4,
  },
  meta: {
    fontSize: 11,
    color: theme.colors.secondary,
    marginTop: 4,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
    alignSelf: 'flex-start',
  },
  statusText: {
    fontSize: 9.5,
    fontWeight: '800',
  },

  /* Rejection */
  rejection: {
    marginTop: 12,
    padding: 12,
    borderRadius: theme.radius.md,
    backgroundColor: '#FFEDEC',
  },
  rejectionTitle: {
    fontSize: 11,
    fontWeight: '900',
    color: theme.colors.danger,
    marginBottom: 4,
  },
  rejectionText: {
    fontSize: 12,
    lineHeight: 17,
    color: theme.colors.text,
  },

  /* Actions */
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: theme.colors.hairline,
    marginTop: 12,
    paddingTop: 12,
    alignItems: 'center',
  },
  action: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.orangeSoft,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.orangeDark,
  },
  deleteAction: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: theme.colors.danger,
  },
  deleteText: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.danger,
  },

  /* Empty */
  empty: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 22,
    alignItems: 'center',
    marginTop: 10,
    ...theme.shadow.card,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: theme.colors.text,
    marginBottom: 7,
    textAlign: 'center',
  },
  muted: {
    fontSize: 12,
    color: theme.colors.secondary,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 300,
  },
  primary: {
    backgroundColor: theme.colors.orange,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    marginTop: 16,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
});