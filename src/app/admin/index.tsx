import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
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

type Verification = {
  id: string;
  seller_id: string;
  status: 'pending' | 'approved' | 'rejected';
  confirmed_full_name: string;
  id_number_last4: string;
  id_front_path: string;
  id_back_path: string;
  selfie_path: string;
  rejection_reason: string | null;
  submitted_at: string;
  reviewed_at: string | null;
};

type DocumentUrls = {
  front: string | null;
  back: string | null;
  selfie: string | null;
};

type ReviewItem = Verification & {
  documents: DocumentUrls;
};

const BUCKET = 'seller-verification-documents';

function statusVisual(status: Verification['status']): {
  tint: string;
  accent: string;
  icon: keyof typeof Ionicons.glyphMap;
} {
  if (status === 'approved')
    return { tint: theme.colors.greenLight, accent: theme.colors.green, icon: 'checkmark-circle-outline' };
  if (status === 'rejected')
    return { tint: '#FFEDEC', accent: theme.colors.danger, icon: 'close-circle-outline' };
  return { tint: '#FFF1E6', accent: theme.colors.orangeDark, icon: 'hourglass-outline' };
}

export default function AdminDashboardScreen() {
  const { session, isLoading: authLoading } = useAuth();
  const user = session?.user;

  const [authorized, setAuthorized] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<ReviewItem | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [reviewing, setReviewing] = useState(false);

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

  const loadApplications = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);
    setError('');

    try {
      const { data, error: queryError } = await supabase
        .from('seller_verifications')
        .select(
          'id,seller_id,status,confirmed_full_name,id_number_last4,id_front_path,id_back_path,selfie_path,rejection_reason,submitted_at,reviewed_at'
        )
        .eq('status', filter)
        .order('submitted_at', { ascending: false });

      if (queryError) throw queryError;

      const records = (data ?? []) as Verification[];

      const results = await Promise.all(
        records.map(async (record) => {
          const [front, back, selfie] = await Promise.all([
            supabase.storage.from(BUCKET).createSignedUrl(record.id_front_path, 300),
            supabase.storage.from(BUCKET).createSignedUrl(record.id_back_path, 300),
            supabase.storage.from(BUCKET).createSignedUrl(record.selfie_path, 300),
          ]);

          return {
            ...record,
            documents: {
              front: front.data?.signedUrl ?? null,
              back: back.data?.signedUrl ?? null,
              selfie: selfie.data?.signedUrl ?? null,
            },
          };
        })
      );

      setItems(results);
    } catch (e) {
      console.error('Admin verification loading failed:', e);
      setError('We could not load applications. Please refresh and try again.');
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
        await loadApplications();
      }
    };

    run();

    return () => {
      mounted = false;
    };
  }, [authLoading, checkAccess, loadApplications]);

  const refresh = async () => {
    setRefreshing(true);
    const allowed = await checkAccess();

    if (allowed) {
      await loadApplications(false);
    } else {
      setRefreshing(false);
    }
  };

  const reviewApplication = async (
    item: ReviewItem,
    decision: 'approved' | 'rejected',
    rejectionReason?: string
  ) => {
    if (reviewing) return;

    setReviewing(true);

    try {
      const { error: reviewError } = await supabase.rpc(
        'review_fast_store_seller_verification',
        {
          p_verification_id: item.id,
          p_decision: decision,
          p_rejection_reason: rejectionReason ?? null,
        }
      );

      if (reviewError) throw reviewError;

      setSelected(null);
      setRejecting(false);
      setReason('');

      Alert.alert(
        decision === 'approved' ? 'Seller approved' : 'Application rejected',
        decision === 'approved'
          ? 'The seller is now verified and can proceed to the subscription step.'
          : 'The application has been rejected and the reason has been recorded.'
      );

      await loadApplications(false);
    } catch (e) {
      console.error('Seller review failed:', e);
      Alert.alert(
        'Review unsuccessful',
        'We could not update this application. Please refresh and try again.'
      );
    } finally {
      setReviewing(false);
    }
  };

  const confirmApproval = (item: ReviewItem) => {
    Alert.alert(
      'Approve seller?',
      `Approve the identity verification for ${item.confirmed_full_name}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve seller',
          onPress: () => reviewApplication(item, 'approved'),
        },
      ]
    );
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

  const pendingCount = items.length;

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
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/(tabs)/profile');
            }
          }}
          style={styles.backButton}
          accessibilityLabel="Back to My account"
        >
          <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
          <Text style={styles.back}>My account</Text>
        </Pressable>

        <Text style={styles.kicker}>ADMIN</Text>
        <Text style={styles.title}>Admin dashboard</Text>
        <Text style={styles.subtitle}>
          Manage seller verification applications.
        </Text>

        {/* Manage products CTA */}
        <Pressable
          onPress={() => router.push('/admin/products' as any)}
          style={styles.manageButton}
        >
          <View style={styles.manageIconWrap}>
            <Ionicons name="pricetags-outline" size={18} color={theme.colors.orangeDark} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.manageTitle}>Manage product listings</Text>
            <Text style={styles.manageSubtitle}>
              Review and approve pending listings.
            </Text>
          </View>
          <View style={styles.manageChevron}>
            <Ionicons name="chevron-forward" size={16} color={theme.colors.orangeDark} />
          </View>
        </Pressable>

        {/* Summary */}
        <View style={styles.summary}>
          <View style={styles.summaryTextCol}>
            <Text style={styles.summaryLabel}>
              {filter.toUpperCase()} APPLICATIONS
            </Text>
            <Text style={styles.summaryNumber}>{pendingCount}</Text>
          </View>
          <View style={styles.summaryIconWrap}>
            <Ionicons name="people-outline" size={26} color={theme.colors.orangeDark} />
          </View>
        </View>

        {/* Filters */}
        <View style={styles.filters}>
          {(['pending', 'approved', 'rejected'] as const).map((value) => {
            const active = filter === value;
            return (
              <Pressable
                key={value}
                onPress={() => setFilter(value)}
                style={[styles.filterButton, active && styles.filterActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {value.charAt(0).toUpperCase() + value.slice(1)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* List states */}
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={theme.colors.orange} />
            <Text style={styles.muted}>Loading applications...</Text>
          </View>
        ) : error ? (
          <View style={styles.empty}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="cloud-offline-outline" size={28} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.emptyTitle}>Could not load applications</Text>
            <Text style={styles.emptyText}>{error}</Text>
            <Pressable style={styles.primaryButton} onPress={() => loadApplications()}>
              <Text style={styles.primaryButtonText}>Try again</Text>
            </Pressable>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="checkmark-done-outline" size={28} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.emptyTitle}>No {filter} applications</Text>
            <Text style={styles.emptyText}>
              Seller applications with this status will appear here.
            </Text>
          </View>
        ) : (
          items.map((item) => {
            const visual = statusVisual(item.status);
            return (
              <View key={item.id} style={styles.application}>
                <View style={[styles.statusBar, { backgroundColor: visual.accent }]} />

                <View style={styles.applicationTop}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {item.confirmed_full_name.charAt(0).toUpperCase()}
                    </Text>
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.sellerName} numberOfLines={2}>
                      {item.confirmed_full_name}
                    </Text>
                    <View style={styles.metaRow}>
                      <Ionicons name="card-outline" size={12} color={theme.colors.muted} />
                      <Text style={styles.metaText}>
                        ID ending {item.id_number_last4}
                      </Text>
                    </View>
                    <View style={styles.metaRow}>
                      <Ionicons name="time-outline" size={12} color={theme.colors.muted} />
                      <Text style={styles.metaText}>
                        Submitted {new Date(item.submitted_at).toLocaleDateString()}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.statusPill, { backgroundColor: visual.tint }]}>
                    <Ionicons name={visual.icon} size={11} color={visual.accent} />
                    <Text style={[styles.statusText, { color: visual.accent }]}>
                      {item.status.toUpperCase()}
                    </Text>
                  </View>
                </View>

                {item.status === 'rejected' && item.rejection_reason ? (
                  <View style={styles.rejectionPanel}>
                    <Ionicons name="alert-circle" size={14} color={theme.colors.danger} />
                    <Text style={styles.rejectionText}>
                      Reason: {item.rejection_reason}
                    </Text>
                  </View>
                ) : null}

                <Pressable
                  style={styles.secondaryButton}
                  onPress={() => setSelected(item)}
                >
                  <Ionicons name="document-text-outline" size={15} color={theme.colors.orangeDark} />
                  <Text style={styles.secondaryButtonText}>
                    View application and documents
                  </Text>
                </Pressable>

                {item.status === 'pending' && (
                  <View style={styles.actions}>
                    <Pressable
                      style={styles.approveButton}
                      onPress={() => confirmApproval(item)}
                    >
                      <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.actionText}>Approve</Text>
                    </Pressable>
                    <Pressable
                      style={styles.rejectButton}
                      onPress={() => {
                        setSelected(item);
                        setReason('');
                        setRejecting(true);
                      }}
                    >
                      <Ionicons name="close-circle-outline" size={16} color={theme.colors.danger} />
                      <Text style={styles.rejectText}>Reject</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Modal — review application */}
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

            <Text style={styles.kicker}>REVIEW</Text>
            <Text style={styles.title}>Seller application</Text>

            {selected && (
              <>
                {/* Identity */}
                <View style={styles.identityCard}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {selected.confirmed_full_name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sellerName} numberOfLines={2}>
                      {selected.confirmed_full_name}
                    </Text>
                    <View style={styles.metaRow}>
                      <Ionicons name="card-outline" size={12} color={theme.colors.muted} />
                      <Text style={styles.metaText}>
                        ID number ending {selected.id_number_last4}
                      </Text>
                    </View>
                  </View>
                </View>

                <Text style={styles.documentHeading}>National ID — front</Text>
                {selected.documents.front ? (
                  <Image
                    source={{ uri: selected.documents.front }}
                    style={styles.documentImage}
                    resizeMode="contain"
                  />
                ) : (
                  <Text style={styles.muted}>Document preview unavailable.</Text>
                )}

                <Text style={styles.documentHeading}>National ID — back</Text>
                {selected.documents.back ? (
                  <Image
                    source={{ uri: selected.documents.back }}
                    style={styles.documentImage}
                    resizeMode="contain"
                  />
                ) : (
                  <Text style={styles.muted}>Document preview unavailable.</Text>
                )}

                <Text style={styles.documentHeading}>Selfie</Text>
                {selected.documents.selfie ? (
                  <Image
                    source={{ uri: selected.documents.selfie }}
                    style={styles.selfieImage}
                    resizeMode="contain"
                  />
                ) : (
                  <Text style={styles.muted}>Document preview unavailable.</Text>
                )}

                {selected.status === 'pending' && (
                  <>
                    {rejecting ? (
                      <View style={styles.rejectForm}>
                        <View style={styles.rejectFormHeader}>
                          <View style={styles.sectionIconChip}>
                            <Ionicons name="create-outline" size={15} color={theme.colors.danger} />
                          </View>
                          <Text style={styles.rejectFormTitle}>Reason for rejection</Text>
                        </View>
                        <TextInput
                          value={reason}
                          onChangeText={setReason}
                          placeholder="Explain what needs to be corrected"
                          placeholderTextColor={theme.colors.muted}
                          multiline
                          style={styles.reasonInput}
                        />
                        <Pressable
                          disabled={reviewing || !reason.trim()}
                          style={[
                            styles.rejectButtonFull,
                            (!reason.trim() || reviewing) && styles.disabled,
                          ]}
                          onPress={() => reviewApplication(selected, 'rejected', reason.trim())}
                        >
                          <Ionicons name="close-circle-outline" size={16} color={theme.colors.danger} />
                          <Text style={styles.rejectText}>
                            {reviewing ? 'Submitting...' : 'Confirm rejection'}
                          </Text>
                        </Pressable>
                      </View>
                    ) : (
                      <View style={styles.actions}>
                        <Pressable
                          disabled={reviewing}
                          style={styles.approveButton}
                          onPress={() => confirmApproval(selected)}
                        >
                          <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                          <Text style={styles.actionText}>Approve seller</Text>
                        </Pressable>
                        <Pressable
                          disabled={reviewing}
                          style={styles.rejectButton}
                          onPress={() => setRejecting(true)}
                        >
                          <Ionicons name="close-circle-outline" size={16} color={theme.colors.danger} />
                          <Text style={styles.rejectText}>Reject application</Text>
                        </Pressable>
                      </View>
                    )}
                  </>
                )}
              </>
            )}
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
    paddingBottom: 50,
    width: '100%',
    maxWidth: 900,
    alignSelf: 'center',
  },
  modalContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 50,
    width: '100%',
    maxWidth: 800,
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

  /* Manage products CTA */
  manageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 14,
    marginBottom: 16,
    ...theme.shadow.card,
  },
  manageIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manageTitle: {
    color: theme.colors.text,
    fontSize: 13.5,
    fontWeight: '900',
  },
  manageSubtitle: {
    color: theme.colors.secondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  manageChevron: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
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

  /* Application card */
  application: {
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
  applicationTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: theme.colors.orangeDark,
    fontSize: 18,
    fontWeight: '900',
  },
  sellerName: {
    fontSize: 15,
    fontWeight: '900',
    color: theme.colors.text,
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  metaText: {
    fontSize: 11,
    color: theme.colors.secondary,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  statusText: {
    fontSize: 9.5,
    fontWeight: '800',
  },

  /* Rejection panel */
  rejectionPanel: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: theme.radius.md,
    backgroundColor: '#FFEDEC',
    marginBottom: 12,
  },
  rejectionText: {
    color: theme.colors.danger,
    fontSize: 11.5,
    lineHeight: 17,
    flex: 1,
  },

  /* Secondary + actions */
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: theme.colors.orangeSoft,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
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
  actionText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 12.5,
  },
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
  },

  /* States */
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 35,
    gap: 12,
  },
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

  /* Primary button */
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
  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 13,
  },

  /* Modal — documents */
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 14,
    marginTop: 14,
    ...theme.shadow.card,
  },
  documentHeading: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '900',
    marginTop: 20,
    marginBottom: 9,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  documentImage: {
    width: '100%',
    height: 230,
    backgroundColor: theme.colors.imageBg,
    borderRadius: theme.radius.md,
  },
  selfieImage: {
    width: '100%',
    height: 300,
    backgroundColor: theme.colors.imageBg,
    borderRadius: theme.radius.md,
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
  sectionIconChip: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#FFEDEC',
    alignItems: 'center',
    justifyContent: 'center',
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

  /* Misc */
  muted: {
    fontSize: 12,
    color: theme.colors.secondary,
    marginTop: 6,
    lineHeight: 18,
  },
  disabled: { opacity: 0.45 },
});