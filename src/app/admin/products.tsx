import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { theme } from '../../constants/theme';

type ProductStatus = 'pending' | 'active' | 'rejected';

type ProductMedia = {
  id: string;
  listing_id: string;
  media_type: string;
  media_url: string;
  sort_order: number;
};

type Product = {
  id: string;
  seller_id: string;
  category_id: string | null;
  title: string;
  description: string | null;
  price: number;
  currency: string;
  item_condition: string | null;
  quantity: number;
  county: string | null;
  town: string | null;
  specific_location: string | null;
  fulfillment_method: string | null;
  status: ProductStatus;
  rejection_reason: string | null;
  created_at: string;
  media: ProductMedia[];
  seller_name: string;
  seller_verified: boolean;
};

const filters: { label: string; value: ProductStatus }[] = [
  { label: 'Pending', value: 'pending' },
  { label: 'Approved', value: 'active' },
  { label: 'Rejected', value: 'rejected' },
];

function statusVisual(status: ProductStatus): {
  tint: string;
  accent: string;
  icon: keyof typeof Ionicons.glyphMap;
} {
  if (status === 'active')
    return { tint: theme.colors.greenLight, accent: theme.colors.green, icon: 'checkmark-circle-outline' };
  if (status === 'rejected')
    return { tint: '#FFEDEC', accent: theme.colors.danger, icon: 'close-circle-outline' };
  return { tint: '#FFF1E6', accent: theme.colors.orangeDark, icon: 'hourglass-outline' };
}

export default function AdminProductsScreen() {
  const { session, isLoading: authLoading } = useAuth();
  const user = session?.user;

  const [authorized, setAuthorized] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [filter, setFilter] = useState<ProductStatus>('pending');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Product | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const checkAccess = useCallback(async () => {
    if (!user) {
      setAuthorized(false);
      setCheckingAccess(false);
      return false;
    }

    setCheckingAccess(true);

    const { data, error: profileError } = await supabase
      .from('profiles')
      .select('account_type')
      .eq('id', user.id)
      .maybeSingle();

    const allowed = !profileError && data?.account_type === 'admin';
    setAuthorized(allowed);
    setCheckingAccess(false);

    return allowed;
  }, [user]);

  const loadProducts = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);
    setError('');

    try {
      const { data, error: listingError } = await supabase
        .from('listings')
        .select(
          'id,seller_id,category_id,title,description,price,currency,item_condition,quantity,county,town,specific_location,fulfillment_method,status,rejection_reason,created_at'
        )
        .eq('status', filter)
        .order('created_at', { ascending: false });

      if (listingError) throw listingError;

      const records = data ?? [];
      const listingIds = records.map((item) => item.id);
      const sellerIds = [...new Set(records.map((item) => item.seller_id))];

      let mediaRecords: ProductMedia[] = [];
      let sellerRecords: {
        id: string;
        full_name: string | null;
        seller_verified: boolean;
      }[] = [];

      if (listingIds.length > 0) {
        const { data: mediaData, error: mediaError } = await supabase
          .from('listing_media')
          .select('id,listing_id,media_type,media_url,sort_order')
          .in('listing_id', listingIds)
          .order('sort_order', { ascending: true });

        if (mediaError) throw mediaError;
        mediaRecords = (mediaData ?? []) as ProductMedia[];
      }

      if (sellerIds.length > 0) {
        const { data: sellers, error: sellerError } = await supabase
          .from('public_seller_profiles')
          .select('id,full_name,seller_verified')
          .in('id', sellerIds);

        if (sellerError) throw sellerError;
        sellerRecords = sellers ?? [];
      }

      const results: Product[] = records.map((item) => {
        const seller = sellerRecords.find((entry) => entry.id === item.seller_id);

        return {
          ...item,
          status: item.status as ProductStatus,
          media: mediaRecords.filter((media) => media.listing_id === item.id),
          seller_name: seller?.full_name || 'Fast Store seller',
          seller_verified: seller?.seller_verified ?? false,
        };
      });

      setProducts(results);
    } catch (e) {
      console.error('Admin product loading failed:', e);
      setError('We could not load products. Please refresh and try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter]);

  useEffect(() => {
    if (authLoading) return;

    let mounted = true;

    const run = async () => {
      const allowed = await checkAccess();

      if (mounted && allowed) {
        await loadProducts();
      }
    };

    run();

    return () => {
      mounted = false;
    };
  }, [authLoading, checkAccess, loadProducts]);

  const refresh = async () => {
    setRefreshing(true);
    const allowed = await checkAccess();

    if (allowed) {
      await loadProducts(false);
    } else {
      setRefreshing(false);
    }
  };

  const updateProduct = async (
    product: Product,
    decision: 'active' | 'rejected',
    rejectionReason?: string
  ) => {
    if (saving) return;

    setSaving(true);

    try {
      const { data, error: updateError } = await supabase
        .from('listings')
        .update({
          status: decision,
          rejection_reason: decision === 'rejected' ? rejectionReason?.trim() : null,
        })
        .eq('id', product.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();

      if (updateError) throw updateError;

      if (!data) {
        throw new Error(
          'This listing was not updated. It may already have been reviewed, or administrator update permission may be missing.'
        );
      }

      setSelected(null);
      setRejecting(false);
      setReason('');

      Alert.alert(
        decision === 'active' ? 'Product approved' : 'Product rejected',
        decision === 'active'
          ? 'The product is now approved and can appear in the marketplace.'
          : 'The product has been rejected. The reason has been recorded.'
      );

      await loadProducts(false);
    } catch (e: any) {
      console.error('Admin product review failed:', e);
      Alert.alert(
        'Product review unsuccessful',
        e?.message || 'We could not update this product. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || checkingAccess) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.colors.orange} />
          <Text style={styles.muted}>Checking administrator access...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!user || !authorized) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.accessBox}>
          <View style={styles.accessIconWrap}>
            <Ionicons name="shield-outline" size={32} color={theme.colors.orangeDark} />
          </View>
          <Text style={styles.accessTitle}>Admin access required</Text>
          <Text style={styles.accessMuted}>
            This area is available only to authorized Fast Store administrators.
          </Text>
          <Pressable
            style={styles.primaryButton}
            onPress={() => router.replace('/(tabs)/profile')}
          >
            <Ionicons name="chevron-back" size={16} color="#FFFFFF" />
            <Text style={styles.primaryButtonText}>Return to profile</Text>
          </Pressable>
        </View>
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
            onRefresh={refresh}
            tintColor={theme.colors.orange}
            colors={[theme.colors.orange]}
          />
        }
      >
        {/* Header */}
        <Pressable
          onPress={() => router.replace('/admin')}
          style={styles.backButton}
          accessibilityLabel="Back to Admin dashboard"
        >
          <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
          <Text style={styles.back}>Admin dashboard</Text>
        </Pressable>

        <Text style={styles.kicker}>MARKETPLACE CONTROL</Text>
        <Text style={styles.title}>Product management</Text>
        <Text style={styles.subtitle}>
          Review product listings before they appear publicly.
        </Text>

        {/* Summary */}
        <View style={styles.summary}>
          <View style={styles.summaryTextCol}>
            <Text style={styles.summaryLabel}>
              {filter === 'active' ? 'APPROVED' : filter.toUpperCase()} PRODUCTS
            </Text>
            <Text style={styles.summaryNumber}>{products.length}</Text>
          </View>
          <View style={styles.summaryIconWrap}>
            <Ionicons name="cube-outline" size={26} color={theme.colors.orangeDark} />
          </View>
        </View>

        {/* Filters */}
        <View style={styles.filters}>
          {filters.map((item) => {
            const active = filter === item.value;
            return (
              <Pressable
                key={item.value}
                onPress={() => setFilter(item.value)}
                style={[styles.filterButton, active && styles.filterActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* List states */}
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={theme.colors.orange} />
            <Text style={styles.muted}>Loading products...</Text>
          </View>
        ) : error ? (
          <View style={styles.empty}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="cloud-offline-outline" size={28} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.emptyTitle}>Could not load products</Text>
            <Text style={styles.emptyText}>{error}</Text>
            <Pressable style={styles.primaryButton} onPress={() => loadProducts()}>
              <Text style={styles.primaryButtonText}>Try again</Text>
            </Pressable>
          </View>
        ) : products.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="cube-outline" size={28} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.emptyTitle}>No {filter} products</Text>
            <Text style={styles.emptyText}>
              Products with this status will appear here.
            </Text>
          </View>
        ) : (
          products.map((product) => {
            const firstImage = product.media.find(
              (item) => item.media_type !== 'video'
            );
            const visual = statusVisual(product.status);

            return (
              <View key={product.id} style={styles.productCard}>
                <View style={[styles.statusBar, { backgroundColor: visual.accent }]} />

                <View style={styles.productTop}>
                  {firstImage ? (
                    <Image
                      source={{ uri: firstImage.media_url }}
                      style={styles.thumbnail}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.thumbnailPlaceholder}>
                      <Ionicons name="image-outline" size={22} color={theme.colors.muted} />
                      <Text style={styles.thumbPlaceholderText}>No photo</Text>
                    </View>
                  )}

                  <View style={styles.productInfo}>
                    <Text style={styles.productTitle} numberOfLines={2}>
                      {product.title}
                    </Text>
                    <Text style={styles.price}>
                      {product.currency || 'KES'}{' '}
                      {Number(product.price).toLocaleString()}
                    </Text>
                    <View style={styles.metaRow}>
                      <Ionicons name="layers-outline" size={12} color={theme.colors.muted} />
                      <Text style={styles.metaText}>
                        {product.quantity} available
                      </Text>
                    </View>
                    <View style={styles.metaRow}>
                      <Ionicons name="images-outline" size={12} color={theme.colors.muted} />
                      <Text style={styles.metaText}>
                        {product.media.length} media file(s)
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.statusPill, { backgroundColor: visual.tint }]}>
                    <Ionicons name={visual.icon} size={11} color={visual.accent} />
                    <Text style={[styles.statusText, { color: visual.accent }]}>
                      {product.status === 'active' ? 'APPROVED' : product.status.toUpperCase()}
                    </Text>
                  </View>
                </View>

                <View style={styles.sellerRow}>
                  <Ionicons name="storefront-outline" size={13} color={theme.colors.orangeDark} />
                  <Text style={styles.sellerName}>{product.seller_name}</Text>
                  {product.seller_verified ? (
                    <View style={styles.verifiedBadge}>
                      <Ionicons name="checkmark-circle" size={11} color={theme.colors.green} />
                      <Text style={styles.verified}>Verified</Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.locationRow}>
                  <Ionicons name="location-outline" size={12} color={theme.colors.muted} />
                  <Text style={styles.location} numberOfLines={1}>
                    {[product.town, product.county].filter(Boolean).join(', ') ||
                      'Location not provided'}
                  </Text>
                </View>

                <View style={styles.dateRow}>
                  <Ionicons name="time-outline" size={11} color={theme.colors.muted} />
                  <Text style={styles.date}>
                    Submitted {new Date(product.created_at).toLocaleDateString()}
                  </Text>
                </View>

                {product.status === 'rejected' && product.rejection_reason ? (
                  <View style={styles.rejectionPanel}>
                    <Ionicons name="alert-circle" size={14} color={theme.colors.danger} />
                    <Text style={styles.rejectionText}>
                      Reason: {product.rejection_reason}
                    </Text>
                  </View>
                ) : null}

                <Pressable
                  style={styles.secondaryButton}
                  onPress={() => setSelected(product)}
                >
                  <Ionicons name="document-text-outline" size={15} color={theme.colors.orangeDark} />
                  <Text style={styles.secondaryButtonText}>
                    View product details and media
                  </Text>
                </Pressable>

                {product.status === 'pending' ? (
                  <View style={styles.actions}>
                    <Pressable
                      disabled={saving}
                      style={[styles.approveButton, saving && styles.disabled]}
                      onPress={() => {
                        if (Platform.OS === 'web') {
                          void updateProduct(product, 'active');
                          return;
                        }

                        Alert.alert(
                          'Approve this product?',
                          `Make "${product.title}" publicly available in the marketplace?`,
                          [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: 'Approve',
                              onPress: () => updateProduct(product, 'active'),
                            },
                          ]
                        );
                      }}
                    >
                      <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.actionText}>Approve product</Text>
                    </Pressable>

                    <Pressable
                      disabled={saving}
                      style={[styles.rejectButton, saving && styles.disabled]}
                      onPress={() => {
                        setSelected(product);
                        setReason('');
                        setRejecting(true);
                      }}
                    >
                      <Ionicons name="close-circle-outline" size={16} color={theme.colors.danger} />
                      <Text style={styles.rejectText}>Reject</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Modal */}
      <Modal
        visible={!!selected}
        animationType="slide"
        onRequestClose={() => {
          setSelected(null);
          setRejecting(false);
        }}
      >
        <SafeAreaView style={styles.modalSafe} edges={['top']}>
          <ScrollView
            contentContainerStyle={styles.modalContent}
            showsVerticalScrollIndicator={false}
          >
            <Pressable
              onPress={() => {
                setSelected(null);
                setRejecting(false);
              }}
              style={styles.backButton}
              accessibilityLabel="Close"
            >
              <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
              <Text style={styles.back}>Close</Text>
            </Pressable>

            {selected ? (
              <>
                <Text style={styles.kicker}>REVIEW</Text>
                <Text style={styles.title}>{selected.title}</Text>
                <Text style={styles.price}>
                  {selected.currency || 'KES'}{' '}
                  {Number(selected.price).toLocaleString()}
                </Text>

                <View style={styles.metaCard}>
                  <View style={styles.metaCardRow}>
                    <Ionicons name="storefront-outline" size={13} color={theme.colors.orangeDark} />
                    <Text style={styles.metaCardText}>Seller: {selected.seller_name}</Text>
                  </View>
                  <View style={styles.metaCardRow}>
                    <Ionicons name="card-outline" size={13} color={theme.colors.orangeDark} />
                    <Text style={styles.metaCardText}>Listing ID: {selected.id}</Text>
                  </View>
                </View>

                <View style={styles.sectionHeaderRow}>
                  <View style={styles.sectionIconChip}>
                    <Ionicons name="document-text-outline" size={15} color={theme.colors.orangeDark} />
                  </View>
                  <Text style={styles.sectionTitle}>Description</Text>
                </View>
                <Text style={styles.description}>
                  {selected.description || 'No description provided.'}
                </Text>

                <View style={styles.sectionHeaderRow}>
                  <View style={styles.sectionIconChip}>
                    <Ionicons name="information-circle-outline" size={15} color={theme.colors.orangeDark} />
                  </View>
                  <Text style={styles.sectionTitle}>Product information</Text>
                </View>
                <View style={styles.infoPanel}>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Condition</Text>
                    <Text style={styles.infoValue}>
                      {selected.item_condition || 'Not specified'}
                    </Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Quantity</Text>
                    <Text style={styles.infoValue}>{selected.quantity}</Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Location</Text>
                    <Text style={styles.infoValue} numberOfLines={2}>
                      {[selected.specific_location, selected.town, selected.county]
                        .filter(Boolean)
                        .join(', ') || 'Not provided'}
                    </Text>
                  </View>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Fulfilment</Text>
                    <Text style={styles.infoValue}>
                      {selected.fulfillment_method || 'Not specified'}
                    </Text>
                  </View>
                </View>

                <View style={styles.sectionHeaderRow}>
                  <View style={styles.sectionIconChip}>
                    <Ionicons name="images-outline" size={15} color={theme.colors.orangeDark} />
                  </View>
                  <Text style={styles.sectionTitle}>Product photos and videos</Text>
                </View>
                {selected.media.length === 0 ? (
                  <Text style={styles.muted}>No media attached.</Text>
                ) : (
                  selected.media.map((media) => (
                    <View key={media.id} style={styles.mediaItem}>
                      {media.media_type === 'video' ? (
                        <View style={styles.videoPlaceholder}>
                          <View style={styles.videoHeaderRow}>
                            <Ionicons name="play-circle-outline" size={18} color={theme.colors.orangeDark} />
                            <Text style={styles.videoText}>VIDEO · Open media URL</Text>
                          </View>
                          <Text style={styles.mediaUrl} selectable>
                            {media.media_url}
                          </Text>
                        </View>
                      ) : (
                        <Image
                          source={{ uri: media.media_url }}
                          style={styles.detailImage}
                          resizeMode="contain"
                        />
                      )}
                    </View>
                  ))
                )}

                {selected.status === 'pending' ? (
                  rejecting ? (
                    <View style={styles.rejectForm}>
                      <View style={styles.rejectFormHeader}>
                        <View style={[styles.sectionIconChip, { backgroundColor: '#FFEDEC' }]}>
                          <Ionicons name="create-outline" size={15} color={theme.colors.danger} />
                        </View>
                        <Text style={styles.rejectFormTitle}>Reason for rejection</Text>
                      </View>
                      <TextInput
                        value={reason}
                        onChangeText={setReason}
                        placeholder="Explain why this product cannot be approved"
                        placeholderTextColor={theme.colors.muted}
                        multiline
                        style={styles.reasonInput}
                      />
                      <Pressable
                        disabled={saving || !reason.trim()}
                        style={[
                          styles.rejectButtonFull,
                          (!reason.trim() || saving) && styles.disabled,
                        ]}
                        onPress={() =>
                          updateProduct(selected, 'rejected', reason)
                        }
                      >
                        <Ionicons name="close-circle-outline" size={16} color={theme.colors.danger} />
                        <Text style={styles.rejectText}>
                          {saving ? 'Submitting...' : 'Confirm rejection'}
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <View style={styles.actions}>
                      <Pressable
                        disabled={saving}
                        style={styles.approveButton}
                        onPress={() => {
                          if (Platform.OS === 'web') {
                            void updateProduct(selected, 'active');
                            return;
                          }

                          Alert.alert(
                            'Approve this product?',
                            `Make "${selected.title}" publicly available?`,
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Approve',
                                onPress: () =>
                                  updateProduct(selected, 'active'),
                              },
                            ]
                          );
                        }}
                      >
                        <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                        <Text style={styles.actionText}>Approve product</Text>
                      </Pressable>
                      <Pressable
                        disabled={saving}
                        style={styles.rejectButton}
                        onPress={() => setRejecting(true)}
                      >
                        <Ionicons name="close-circle-outline" size={16} color={theme.colors.danger} />
                        <Text style={styles.rejectText}>Reject</Text>
                      </Pressable>
                    </View>
                  )
                ) : null}
              </>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  modalSafe: { flex: 1, backgroundColor: theme.colors.background },

  container: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 55,
    width: '100%',
    maxWidth: 950,
    alignSelf: 'center',
  },
  modalContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 55,
    width: '100%',
    maxWidth: 850,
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
    fontSize: 12.5,
    color: theme.colors.secondary,
    marginTop: 5,
    marginBottom: 18,
  },

  /* Summary */
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.orangeSoft,
    borderRadius: theme.radius.lg,
    padding: 18,
    marginBottom: 16,
  },
  summaryTextCol: { flex: 1 },
  summaryLabel: {
    color: theme.colors.orangeDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  summaryNumber: {
    fontSize: 32,
    color: theme.colors.text,
    fontWeight: '900',
    marginTop: 5,
  },
  summaryIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Filters */
  filters: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  filterButton: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.elevatedHigh,
  },
  filterActive: { backgroundColor: theme.colors.orange },
  filterText: {
    color: theme.colors.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  filterTextActive: { color: '#FFFFFF', fontWeight: '800' },

  /* Product card */
  productCard: {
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
  productTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  thumbnail: {
    width: 96,
    height: 96,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.imageBg,
  },
  thumbnailPlaceholder: {
    width: 96,
    height: 96,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.imageBg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  thumbPlaceholderText: {
    color: theme.colors.muted,
    fontSize: 11,
  },
  productInfo: {
    flex: 1,
    justifyContent: 'center',
    gap: 4,
  },
  productTitle: {
    color: theme.colors.text,
    fontSize: 14.5,
    fontWeight: '900',
    lineHeight: 19,
  },
  price: {
    color: theme.colors.price,
    fontSize: 17,
    fontWeight: '900',
    marginTop: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  metaText: {
    color: theme.colors.secondary,
    fontSize: 11,
  },

  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
    alignSelf: 'flex-start',
  },
  statusText: {
    fontSize: 9.5,
    fontWeight: '800',
  },

  /* Seller + location rows */
  sellerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    flexWrap: 'wrap',
  },
  sellerName: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '800',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: theme.colors.greenLight,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  verified: {
    color: theme.colors.green,
    fontSize: 9.5,
    fontWeight: '800',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
  },
  location: {
    color: theme.colors.secondary,
    fontSize: 11.5,
    flex: 1,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 5,
  },
  date: {
    color: theme.colors.muted,
    fontSize: 10.5,
  },

  /* Rejection panel */
  rejectionPanel: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: theme.radius.md,
    backgroundColor: '#FFEDEC',
    marginTop: 12,
  },
  rejectionText: {
    color: theme.colors.danger,
    fontSize: 11.5,
    lineHeight: 17,
    flex: 1,
  },

  /* Buttons */
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: theme.colors.orangeSoft,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    marginTop: 12,
  },
  secondaryButtonText: {
    color: theme.colors.orangeDark,
    fontSize: 12,
    fontWeight: '800',
  },
  actions: { flexDirection: 'row', gap: 9, marginTop: 10 },
  approveButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.green,
    paddingVertical: 13,
    borderRadius: theme.radius.pill,
    ...theme.shadow.card,
  },
  actionText: { color: '#FFFFFF', fontWeight: '900', fontSize: 12.5 },
  rejectButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFF5F5',
    borderWidth: 1.5,
    borderColor: theme.colors.danger,
    paddingVertical: 13,
    borderRadius: theme.radius.pill,
  },
  rejectButtonFull: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFF5F5',
    borderWidth: 1.5,
    borderColor: theme.colors.danger,
    paddingVertical: 13,
    borderRadius: theme.radius.pill,
    marginTop: 10,
  },
  rejectText: {
    color: theme.colors.danger,
    fontWeight: '900',
    fontSize: 12.5,
    textAlign: 'center',
  },
  disabled: { opacity: 0.45 },

  /* States */
  empty: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 22,
    alignItems: 'center',
    marginTop: 8,
    ...theme.shadow.card,
  },
  emptyIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyText: {
    color: theme.colors.secondary,
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 18,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 35,
    gap: 12,
  },
  muted: {
    color: theme.colors.secondary,
    fontSize: 12,
    marginTop: 6,
    lineHeight: 18,
  },

  /* Access denied */
  accessBox: {
    flex: 1,
    padding: 25,
    justifyContent: 'center',
    alignItems: 'center',
  },
  accessIconWrap: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  accessTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: theme.colors.text,
    textAlign: 'center',
  },
  accessMuted: {
    fontSize: 13,
    color: theme.colors.secondary,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 20,
    maxWidth: 320,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.orange,
    paddingVertical: 13,
    paddingHorizontal: 22,
    borderRadius: theme.radius.pill,
    marginTop: 20,
    ...theme.shadow.card,
  },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13 },

  /* Modal — details */
  metaCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 14,
    marginTop: 12,
    gap: 8,
    ...theme.shadow.card,
  },
  metaCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaCardText: {
    color: theme.colors.secondary,
    fontSize: 12,
    flex: 1,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 20,
    marginBottom: 10,
  },
  sectionIconChip: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 14.5,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  description: {
    color: theme.colors.secondary,
    fontSize: 13,
    lineHeight: 20,
  },

  infoPanel: {
    backgroundColor: theme.colors.background,
    borderRadius: theme.radius.md,
    padding: 12,
    gap: 10,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  infoLabel: {
    color: theme.colors.secondary,
    fontSize: 11.5,
    fontWeight: '700',
    minWidth: 80,
  },
  infoValue: {
    color: theme.colors.text,
    fontSize: 12.5,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },

  mediaItem: { marginBottom: 12 },
  detailImage: {
    width: '100%',
    height: 280,
    backgroundColor: theme.colors.imageBg,
    borderRadius: theme.radius.md,
  },
  videoPlaceholder: {
    backgroundColor: theme.colors.orangeSoft,
    borderRadius: theme.radius.md,
    padding: 14,
  },
  videoHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  videoText: {
    color: theme.colors.orangeDark,
    fontWeight: '900',
    fontSize: 12,
  },
  mediaUrl: {
    color: theme.colors.secondary,
    fontSize: 10,
    marginTop: 8,
  },

  /* Reject form */
  rejectForm: {
    marginTop: 18,
    padding: 14,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    ...theme.shadow.card,
  },
  rejectFormHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  rejectFormTitle: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '900',
  },
  reasonInput: {
    minHeight: 100,
    textAlignVertical: 'top',
    backgroundColor: theme.colors.elevatedHigh,
    color: theme.colors.text,
    borderRadius: theme.radius.md,
    padding: 12,
    fontSize: 13,
    marginBottom: 4,
  },
});