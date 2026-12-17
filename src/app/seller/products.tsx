import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  RefreshControl,
} from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { theme } from '../../constants/theme';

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

function statusVisual(status: Status): {
  tint: string;
  accent: string;
  icon: keyof typeof Ionicons.glyphMap;
} {
  switch (status) {
    case 'active':
      return { tint: theme.colors.greenLight, accent: theme.colors.green, icon: 'checkmark-circle-outline' };
    case 'pending':
      return { tint: '#FFF1E6', accent: theme.colors.orangeDark, icon: 'hourglass-outline' };
    case 'rejected':
      return { tint: '#FFEDEC', accent: theme.colors.danger, icon: 'alert-circle-outline' };
    case 'sold':
      return { tint: '#EEF0FF', accent: '#4B4FD6', icon: 'cash-outline' };
    case 'archived':
      return { tint: '#F2F2F5', accent: '#5C5C66', icon: 'archive-outline' };
    case 'draft':
    default:
      return { tint: '#F2F2F5', accent: '#5C5C66', icon: 'create-outline' };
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
        {/* Header */}
        <Pressable
          onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile')}
          style={styles.backButton}
          accessibilityLabel="Back to My account"
        >
          <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
          <Text style={styles.back}>My account</Text>
        </Pressable>

        <Text style={styles.kicker}>SELLER</Text>
        <Text style={styles.title}>My Products</Text>
        <Text style={styles.subtitle}>
          Manage your listings and track their approval status.
        </Text>

        {/* Summary counters */}
        <View style={styles.summary}>
          {(['active', 'pending', 'rejected'] as Status[]).map(status => {
            const visual = statusVisual(status);
            const count = items.filter(x => x.status === status).length;
            const active = filter === status;
            return (
              <Pressable
                key={status}
                style={[styles.summaryItem, active && styles.summaryItemActive]}
                onPress={() => setFilter(status)}
              >
                <View style={[styles.summaryIcon, { backgroundColor: visual.tint }]}>
                  <Ionicons name={visual.icon} size={16} color={visual.accent} />
                </View>
                <Text style={styles.summaryNumber}>{count}</Text>
                <Text style={styles.summaryLabel}>{statusLabel[status]}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Filters */}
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

        {/* List */}
        {visible.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="cube-outline" size={30} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.emptyTitle}>No products here yet</Text>
            <Text style={styles.muted}>
              Products you create will appear here with their current status.
            </Text>
            <Pressable
              style={styles.primary}
              onPress={() => router.push('/(tabs)/sell' as Href)}
            >
              <Ionicons name="add-circle-outline" size={16} color="#FFFFFF" />
              <Text style={styles.primaryText}>Add a product</Text>
            </Pressable>
          </View>
        ) : visible.map(item => {
          const first = item.listing_media?.[0];
          const visual = statusVisual(item.status);
          const showEdit = ['draft', 'pending', 'active', 'rejected'].includes(item.status);
          const showSold = item.status === 'active';
          const showArchive = item.status === 'active';
          const showResubmit = item.status === 'rejected';
          const showDelete = ['draft', 'pending', 'sold', 'archived'].includes(item.status);

          return (
            <View key={item.id} style={styles.card}>
              <View style={[styles.statusBar, { backgroundColor: visual.accent }]} />

              <View style={styles.productRow}>
                {first ? (
                  <Image
                    source={{ uri: first.media_url }}
                    style={styles.image}
                    contentFit="cover"
                    transition={200}
                  />
                ) : (
                  <View style={[styles.image, styles.noImage]}>
                    <Ionicons name="image-outline" size={24} color={theme.colors.muted} />
                    <Text style={styles.noImageText}>No image</Text>
                  </View>
                )}

                <View style={styles.productDetails}>
                  <Text style={styles.productTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={styles.price}>
                    {item.currency} {Number(item.price).toLocaleString('en-KE')}
                  </Text>
                  <View style={styles.metaRow}>
                    <Ionicons name="layers-outline" size={11} color={theme.colors.muted} />
                    <Text style={styles.meta}>{item.quantity} available</Text>
                  </View>
                  <View style={styles.metaRow}>
                    <Ionicons name="location-outline" size={11} color={theme.colors.muted} />
                    <Text style={styles.meta} numberOfLines={1}>
                      {item.town}, {item.county}
                    </Text>
                  </View>
                  <View style={[styles.statusPill, { backgroundColor: visual.tint }]}>
                    <Ionicons name={visual.icon} size={11} color={visual.accent} />
                    <Text style={[styles.statusText, { color: visual.accent }]}>
                      {statusLabel[item.status]}
                    </Text>
                  </View>
                </View>
              </View>

              {item.status === 'rejected' && !!item.rejection_reason && (
                <View style={styles.rejection}>
                  <View style={styles.rejectionHeader}>
                    <Ionicons name="alert-circle" size={14} color={theme.colors.danger} />
                    <Text style={styles.rejectionTitle}>Admin feedback</Text>
                  </View>
                  <Text style={styles.rejectionText}>{item.rejection_reason}</Text>
                </View>
              )}

              <View style={styles.actions}>
                {showEdit && (
                  <Pressable
                    style={styles.actionPill}
                    onPress={() => router.push(`/seller/products/${item.id}` as Href)}
                  >
                    <Ionicons name="create-outline" size={13} color={theme.colors.orangeDark} />
                    <Text style={styles.actionText}>Edit</Text>
                  </Pressable>
                )}
                {showSold && (
                  <Pressable
                    style={styles.actionPill}
                    disabled={busyId === item.id}
                    onPress={() => perform(item, 'sold')}
                  >
                    <Ionicons name="cash-outline" size={13} color={theme.colors.orangeDark} />
                    <Text style={styles.actionText}>Mark sold</Text>
                  </Pressable>
                )}
                {showArchive && (
                  <Pressable
                    style={styles.actionPill}
                    disabled={busyId === item.id}
                    onPress={() => perform(item, 'archive')}
                  >
                    <Ionicons name="archive-outline" size={13} color={theme.colors.orangeDark} />
                    <Text style={styles.actionText}>Archive</Text>
                  </Pressable>
                )}
                {showResubmit && (
                  <Pressable
                    style={styles.actionPill}
                    disabled={busyId === item.id}
                    onPress={() => perform(item, 'resubmit')}
                  >
                    <Ionicons name="send-outline" size={13} color={theme.colors.orangeDark} />
                    <Text style={styles.actionText}>Resubmit</Text>
                  </Pressable>
                )}
                {showDelete && (
                  <Pressable
                    style={styles.deletePill}
                    disabled={busyId === item.id}
                    onPress={() => perform(item, 'delete')}
                  >
                    <Ionicons name="trash-outline" size={13} color={theme.colors.danger} />
                    <Text style={styles.deleteText}>Delete</Text>
                  </Pressable>
                )}
                {busyId === item.id && (
                  <ActivityIndicator size="small" color={theme.colors.orange} />
                )}
              </View>
            </View>
          );
        })}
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
  container: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 45,
    width: '100%',
    maxWidth: 900,
    alignSelf: 'center',
  },

  /* Header */
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingRight: 8,
    marginBottom: 6,
  },
  back: { color: theme.colors.text, fontSize: 13, fontWeight: '800' },
  kicker: {
    color: theme.colors.orangeDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
    marginTop: 4,
    marginBottom: 2,
  },
  title: {
    fontSize: 24,
    fontWeight: '900',
    color: theme.colors.text,
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 18,
    color: theme.colors.secondary,
    marginTop: 5,
    marginBottom: 18,
  },

  /* Summary */
  summary: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  summaryItem: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    ...theme.shadow.card,
  },
  summaryItemActive: {
    borderWidth: 1.5,
    borderColor: theme.colors.orange,
  },
  summaryIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  summaryNumber: {
    fontSize: 20,
    fontWeight: '900',
    color: theme.colors.text,
  },
  summaryLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.secondary,
    marginTop: 3,
    textAlign: 'center',
  },

  /* Filters */
  filters: {
    gap: 8,
    paddingBottom: 15,
  },
  filter: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.elevatedHigh,
  },
  filterActive: {
    backgroundColor: theme.colors.orange,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.secondary,
  },
  filterTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },

  /* Product card */
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 14,
    marginBottom: 12,
    overflow: 'hidden',
    ...theme.shadow.card,
  },
  statusBar: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 4,
  },
  productRow: {
    flexDirection: 'row',
    gap: 12,
  },
  image: {
    width: 96,
    height: 96,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.imageBg,
  },
  noImage: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  noImageText: {
    fontSize: 10,
    color: theme.colors.muted,
  },
  productDetails: {
    flex: 1,
    justifyContent: 'center',
    minWidth: 0,
  },
  productTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: theme.colors.text,
    lineHeight: 19,
  },
  price: {
    fontSize: 15,
    fontWeight: '900',
    color: theme.colors.price,
    marginTop: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  meta: {
    fontSize: 11,
    color: theme.colors.secondary,
    flexShrink: 1,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
    marginTop: 8,
  },
  statusText: {
    fontSize: 9.5,
    fontWeight: '800',
  },

  /* Rejection */
  rejection: {
    backgroundColor: '#FFEDEC',
    borderRadius: theme.radius.md,
    padding: 12,
    marginTop: 12,
  },
  rejectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  rejectionTitle: {
    fontSize: 11.5,
    fontWeight: '900',
    color: theme.colors.danger,
  },
  rejectionText: {
    fontSize: 12,
    lineHeight: 18,
    color: theme.colors.text,
  },

  /* Actions */
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: theme.colors.hairline,
    marginTop: 13,
    paddingTop: 12,
    alignItems: 'center',
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.orangeSoft,
  },
  actionText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: theme.colors.orangeDark,
  },
  deletePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: theme.colors.danger,
  },
  deleteText: {
    fontSize: 11.5,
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
  emptyIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: theme.colors.orange,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    marginTop: 16,
    ...theme.shadow.card,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '900',
  },
});