import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  Platform,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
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
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.orange} />
          <Text style={styles.muted}>Checking administrator access...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!user || !authorized) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={styles.title}>Admin access required</Text>
          <Pressable
            style={styles.primaryButton}
            onPress={() => router.replace('/(tabs)/profile')}
          >
            <Text style={styles.primaryButtonText}>Return to profile</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={theme.colors.orange}
          />
        }
      >
        <Pressable
          onPress={() => router.replace('/admin')}
          style={styles.backButton}
        >
          <Text style={styles.backText}>‹  Admin dashboard</Text>
        </Pressable>

        <Text style={styles.eyebrow}>MARKETPLACE CONTROL</Text>
        <Text style={styles.title}>Product management</Text>
        <Text style={styles.subtitle}>
          Review product listings before they appear publicly.
        </Text>

        <View style={styles.summary}>
          <Text style={styles.summaryLabel}>
            {filter === 'active' ? 'APPROVED' : filter.toUpperCase()} PRODUCTS
          </Text>
          <Text style={styles.summaryNumber}>{products.length}</Text>
        </View>

        <View style={styles.filters}>
          {filters.map((item) => (
            <Pressable
              key={item.value}
              onPress={() => setFilter(item.value)}
              style={[
                styles.filterButton,
                filter === item.value && styles.filterActive,
              ]}
            >
              <Text
                style={[
                  styles.filterText,
                  filter === item.value && styles.filterTextActive,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={theme.colors.orange} />
            <Text style={styles.muted}>Loading products...</Text>
          </View>
        ) : error ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{error}</Text>
            <Pressable style={styles.primaryButton} onPress={() => loadProducts()}>
              <Text style={styles.primaryButtonText}>Try again</Text>
            </Pressable>
          </View>
        ) : products.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No {filter} products</Text>
            <Text style={styles.muted}>
              Products with this status will appear here.
            </Text>
          </View>
        ) : (
          products.map((product) => {
            const firstImage = product.media.find(
              (item) => item.media_type !== 'video'
            );

            return (
              <View key={product.id} style={styles.productCard}>
                <View style={styles.productTop}>
                  {firstImage ? (
                    <Image
                      source={{ uri: firstImage.media_url }}
                      style={styles.thumbnail}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.thumbnailPlaceholder}>
                      <Text style={styles.muted}>No photo</Text>
                    </View>
                  )}

                  <View style={styles.productInfo}>
                    <Text style={styles.productTitle}>{product.title}</Text>
                    <Text style={styles.price}>
                      {product.currency || 'KES'}{' '}
                      {Number(product.price).toLocaleString()}
                    </Text>
                    <Text style={styles.muted}>
                      {product.quantity} available
                    </Text>
                    <Text style={styles.muted}>
                      {product.media.length} media file(s)
                    </Text>
                  </View>
                </View>

                <View style={styles.sellerRow}>
                  <Text style={styles.sellerName}>{product.seller_name}</Text>
                  {product.seller_verified ? (
                    <Text style={styles.verified}>Verified seller</Text>
                  ) : null}
                </View>

                <Text style={styles.location}>
                  {[product.town, product.county].filter(Boolean).join(', ') ||
                    'Location not provided'}
                </Text>
                <Text style={styles.date}>
                  Submitted {new Date(product.created_at).toLocaleDateString()}
                </Text>

                {product.status === 'rejected' && product.rejection_reason ? (
                  <Text style={styles.rejectionText}>
                    Reason: {product.rejection_reason}
                  </Text>
                ) : null}

                <Pressable
                  style={styles.secondaryButton}
                  onPress={() => setSelected(product)}
                >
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
                      <Text style={styles.rejectText}>Reject</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      <Modal
        visible={!!selected}
        animationType="slide"
        onRequestClose={() => {
          setSelected(null);
          setRejecting(false);
        }}
      >
        <SafeAreaView style={styles.modalSafe}>
          <ScrollView contentContainerStyle={styles.modalContent}>
            <Pressable
              onPress={() => {
                setSelected(null);
                setRejecting(false);
              }}
            >
              <Text style={styles.backText}>‹  Close</Text>
            </Pressable>

            {selected ? (
              <>
                <Text style={styles.title}>{selected.title}</Text>
                <Text style={styles.price}>
                  {selected.currency || 'KES'}{' '}
                  {Number(selected.price).toLocaleString()}
                </Text>
                <Text style={styles.muted}>
                  Seller: {selected.seller_name}
                </Text>
                <Text style={styles.muted}>
                  Listing ID: {selected.id}
                </Text>

                <Text style={styles.sectionTitle}>Description</Text>
                <Text style={styles.description}>
                  {selected.description || 'No description provided.'}
                </Text>

                <Text style={styles.sectionTitle}>Product information</Text>
                <Text style={styles.detail}>
                  Condition: {selected.item_condition || 'Not specified'}
                </Text>
                <Text style={styles.detail}>Quantity: {selected.quantity}</Text>
                <Text style={styles.detail}>
                  Location: {[selected.specific_location, selected.town, selected.county]
                    .filter(Boolean)
                    .join(', ') || 'Not provided'}
                </Text>
                <Text style={styles.detail}>
                  Fulfilment: {selected.fulfillment_method || 'Not specified'}
                </Text>

                <Text style={styles.sectionTitle}>Product photos and videos</Text>
                {selected.media.length === 0 ? (
                  <Text style={styles.muted}>No media attached.</Text>
                ) : (
                  selected.media.map((media) => (
                    <View key={media.id} style={styles.mediaItem}>
                      {media.media_type === 'video' ? (
                        <View style={styles.videoPlaceholder}>
                          <Text style={styles.videoText}>
                            VIDEO · Open media URL
                          </Text>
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
                      <Text style={styles.sectionTitle}>
                        Reason for rejection
                      </Text>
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
                          styles.rejectButton,
                          (!reason.trim() || saving) && styles.disabled,
                        ]}
                        onPress={() =>
                          updateProduct(selected, 'rejected', reason)
                        }
                      >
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
                        <Text style={styles.actionText}>Approve product</Text>
                      </Pressable>
                      <Pressable
                        disabled={saving}
                        style={styles.rejectButton}
                        onPress={() => setRejecting(true)}
                      >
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
    padding: 20,
    paddingBottom: 55,
    width: '100%',
    maxWidth: 950,
    alignSelf: 'center',
  },
  modalContent: {
    padding: 20,
    paddingBottom: 55,
    width: '100%',
    maxWidth: 850,
    alignSelf: 'center',
  },
  backButton: { marginBottom: 18 },
  backText: {
    color: theme.colors.orangeDark,
    fontSize: 14,
    fontWeight: '800',
  },
  eyebrow: {
    color: theme.colors.orangeDark,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginTop: 8,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    color: theme.colors.text,
    marginTop: 8,
  },
  subtitle: {
    fontSize: 13,
    color: theme.colors.secondary,
    marginTop: 7,
    marginBottom: 20,
  },
  summary: {
    backgroundColor: theme.colors.cream,
    padding: 18,
    borderRadius: 12,
    marginBottom: 16,
  },
  summaryLabel: {
    color: theme.colors.secondary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  summaryNumber: {
    fontSize: 30,
    color: theme.colors.text,
    fontWeight: '900',
    marginTop: 5,
  },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 17 },
  filterButton: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  filterActive: {
    backgroundColor: theme.colors.orange,
    borderColor: theme.colors.orange,
  },
  filterText: {
    color: theme.colors.secondary,
    fontSize: 12,
    fontWeight: '800',
  },
  filterTextActive: { color: '#FFFFFF' },
  productCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    padding: 15,
    marginBottom: 13,
  },
  productTop: { flexDirection: 'row', gap: 13 },
  thumbnail: {
    width: 104,
    height: 104,
    borderRadius: 8,
    backgroundColor: theme.colors.cream,
  },
  thumbnailPlaceholder: {
    width: 104,
    height: 104,
    borderRadius: 8,
    backgroundColor: theme.colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productInfo: { flex: 1, justifyContent: 'center' },
  productTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
  },
  price: {
    color: theme.colors.orangeDark,
    fontSize: 18,
    fontWeight: '900',
    marginTop: 5,
  },
  muted: {
    color: theme.colors.secondary,
    fontSize: 12,
    marginTop: 5,
    lineHeight: 18,
  },
  sellerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 13,
  },
  sellerName: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '800',
  },
  verified: {
    color: theme.colors.green,
    fontSize: 10,
    fontWeight: '800',
  },
  location: {
    color: theme.colors.secondary,
    fontSize: 12,
    marginTop: 7,
  },
  date: {
    color: theme.colors.muted,
    fontSize: 10,
    marginTop: 6,
  },
  secondaryButton: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 14,
  },
  secondaryButtonText: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  actions: { flexDirection: 'row', gap: 9, marginTop: 10 },
  approveButton: {
    flex: 1,
    backgroundColor: theme.colors.green,
    padding: 13,
    borderRadius: 8,
    alignItems: 'center',
  },
  actionText: { color: '#FFFFFF', fontWeight: '900', fontSize: 12 },
  rejectButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: theme.colors.danger,
    padding: 13,
    borderRadius: 8,
    alignItems: 'center',
  },
  rejectText: {
    color: theme.colors.danger,
    fontWeight: '900',
    fontSize: 12,
    textAlign: 'center',
  },
  empty: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    padding: 22,
    alignItems: 'center',
    marginTop: 8,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '900',
  },
  emptyText: {
    color: theme.colors.secondary,
    textAlign: 'center',
    fontSize: 12,
  },
  center: { alignItems: 'center', justifyContent: 'center', padding: 35 },
  primaryButton: {
    backgroundColor: theme.colors.orange,
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 18,
  },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '900' },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '900',
    marginTop: 23,
    marginBottom: 9,
  },
  description: {
    color: theme.colors.secondary,
    fontSize: 13,
    lineHeight: 21,
  },
  detail: {
    color: theme.colors.secondary,
    fontSize: 12,
    marginTop: 7,
  },
  mediaItem: { marginBottom: 12 },
  detailImage: {
    width: '100%',
    height: 280,
    backgroundColor: theme.colors.cream,
    borderRadius: 9,
  },
  videoPlaceholder: {
    backgroundColor: theme.colors.cream,
    borderRadius: 9,
    padding: 15,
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
  rejectionText: {
    color: theme.colors.danger,
    fontSize: 12,
    marginTop: 10,
  },
  rejectForm: { marginTop: 10 },
  reasonInput: {
    minHeight: 100,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    color: theme.colors.text,
    borderRadius: 9,
    padding: 12,
    marginBottom: 12,
  },
  disabled: { opacity: 0.45 },
});