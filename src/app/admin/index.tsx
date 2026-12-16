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
        <View style={styles.accessBox}>
          <Text style={styles.title}>Admin access required</Text>
          <Text style={styles.muted}>
            This area is available only to authorized Fast Store administrators.
          </Text>
          <Pressable style={styles.primaryButton} onPress={() => router.replace('/(tabs)/profile')}>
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
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={theme.colors.orange}
          />
        }
      >
        <Pressable onPress={() => { if (router.canGoBack()) { router.back(); } else { router.replace('/(tabs)/profile'); } }} style={styles.backButton}>
          <Text style={styles.backText}>‹  My account</Text>
        </Pressable>

        <Text style={styles.title}>Admin dashboard</Text>
        <Text style={styles.subtitle}>Manage seller verification applications.</Text>

        <Pressable
          onPress={() => router.push('/admin/products' as any)}
          style={{
            backgroundColor: theme.colors.orange,
            padding: 15,
            borderRadius: 9,
            alignItems: 'center',
            marginBottom: 18,
          }}
        >
          <Text style={{ color: '#FFFFFF', fontWeight: '900' }}>
            Manage product listings
          </Text>
        </Pressable>

        <View style={styles.summary}>
          <Text style={styles.summaryLabel}>
            {filter.toUpperCase()} APPLICATIONS
          </Text>
          <Text style={styles.summaryNumber}>{pendingCount}</Text>
        </View>

        <View style={styles.filters}>
          {(['pending', 'approved', 'rejected'] as const).map((value) => (
            <Pressable
              key={value}
              onPress={() => setFilter(value)}
              style={[styles.filterButton, filter === value && styles.filterActive]}
            >
              <Text style={[styles.filterText, filter === value && styles.filterTextActive]}>
                {value.charAt(0).toUpperCase() + value.slice(1)}
              </Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={theme.colors.orange} />
            <Text style={styles.muted}>Loading applications...</Text>
          </View>
        ) : error ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{error}</Text>
            <Pressable style={styles.primaryButton} onPress={() => loadApplications()}>
              <Text style={styles.primaryButtonText}>Try again</Text>
            </Pressable>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No {filter} applications</Text>
            <Text style={styles.muted}>
              Seller applications with this status will appear here.
            </Text>
          </View>
        ) : (
          items.map((item) => (
            <View key={item.id} style={styles.application}>
              <View style={styles.applicationTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sellerName}>{item.confirmed_full_name}</Text>
                  <Text style={styles.muted}>ID ending {item.id_number_last4}</Text>
                  <Text style={styles.date}>
                    Submitted {new Date(item.submitted_at).toLocaleDateString()}
                  </Text>
                </View>
                <View style={styles.status}>
                  <Text style={styles.statusText}>{item.status.toUpperCase()}</Text>
                </View>
              </View>

              {item.status === 'rejected' && item.rejection_reason ? (
                <Text style={styles.rejectionText}>
                  Reason: {item.rejection_reason}
                </Text>
              ) : null}

              <Pressable
                style={styles.secondaryButton}
                onPress={() => setSelected(item)}
              >
                <Text style={styles.secondaryButtonText}>View application and documents</Text>
              </Pressable>

              {item.status === 'pending' && (
                <View style={styles.actions}>
                  <Pressable
                    style={styles.approveButton}
                    onPress={() => confirmApproval(item)}
                  >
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
                    <Text style={styles.rejectText}>Reject</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ))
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
            <Pressable onPress={() => {
              setSelected(null);
              setRejecting(false);
            }}>
              <Text style={styles.backText}>‹  Close</Text>
            </Pressable>

            <Text style={styles.title}>Seller application</Text>

            {selected && (
              <>
                <Text style={styles.sellerName}>{selected.confirmed_full_name}</Text>
                <Text style={styles.muted}>ID number ending {selected.id_number_last4}</Text>
                <Text style={styles.documentHeading}>National ID — front</Text>
                {selected.documents.front ? (
                  <Image source={{ uri: selected.documents.front }} style={styles.documentImage} resizeMode="contain" />
                ) : <Text style={styles.muted}>Document preview unavailable.</Text>}

                <Text style={styles.documentHeading}>National ID — back</Text>
                {selected.documents.back ? (
                  <Image source={{ uri: selected.documents.back }} style={styles.documentImage} resizeMode="contain" />
                ) : <Text style={styles.muted}>Document preview unavailable.</Text>}

                <Text style={styles.documentHeading}>Selfie</Text>
                {selected.documents.selfie ? (
                  <Image source={{ uri: selected.documents.selfie }} style={styles.selfieImage} resizeMode="contain" />
                ) : <Text style={styles.muted}>Document preview unavailable.</Text>}

                {selected.status === 'pending' && (
                  <>
                    {rejecting ? (
                      <View style={styles.rejectForm}>
                        <Text style={styles.documentHeading}>Reason for rejection</Text>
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
                          style={[styles.rejectButton, (!reason.trim() || reviewing) && styles.disabled]}
                          onPress={() => reviewApplication(selected, 'rejected', reason.trim())}
                        >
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
                          <Text style={styles.actionText}>Approve seller</Text>
                        </Pressable>
                        <Pressable
                          disabled={reviewing}
                          style={styles.rejectButton}
                          onPress={() => setRejecting(true)}
                        >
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
  container: { padding: 20, paddingBottom: 50, width: '100%', maxWidth: 900, alignSelf: 'center' },
  modalContent: { padding: 20, paddingBottom: 50, width: '100%', maxWidth: 800, alignSelf: 'center' },
  title: { fontSize: 25, fontWeight: '900', color: theme.colors.text, marginTop: 8 },
  subtitle: { fontSize: 13, color: theme.colors.secondary, marginTop: 7, marginBottom: 20 },
  backButton: { marginBottom: 8 },
  backText: { color: theme.colors.orangeDark, fontSize: 14, fontWeight: '800' },
  summary: { backgroundColor: theme.colors.cream, padding: 18, borderRadius: 12, marginBottom: 16 },
  summaryLabel: { color: theme.colors.secondary, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  summaryNumber: { fontSize: 30, color: theme.colors.text, fontWeight: '900', marginTop: 5 },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 17 },
  filterButton: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface },
  filterActive: { backgroundColor: theme.colors.orange, borderColor: theme.colors.orange },
  filterText: { color: theme.colors.secondary, fontSize: 12, fontWeight: '800' },
  filterTextActive: { color: '#FFFFFF' },
  application: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, padding: 16, marginBottom: 12 },
  applicationTop: { flexDirection: 'row', alignItems: 'flex-start' },
  sellerName: { fontSize: 16, fontWeight: '900', color: theme.colors.text, marginBottom: 5 },
  muted: { fontSize: 12, color: theme.colors.secondary, marginTop: 5, lineHeight: 18 },
  date: { fontSize: 10, color: theme.colors.muted, marginTop: 7 },
  status: { backgroundColor: theme.colors.cream, padding: 7, borderRadius: 6 },
  statusText: { color: theme.colors.orangeDark, fontSize: 9, fontWeight: '900' },
  secondaryButton: { borderWidth: 1, borderColor: theme.colors.border, padding: 12, borderRadius: 8, alignItems: 'center', marginTop: 14 },
  secondaryButtonText: { color: theme.colors.text, fontSize: 12, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 9, marginTop: 10 },
  approveButton: { flex: 1, backgroundColor: theme.colors.green, padding: 13, borderRadius: 8, alignItems: 'center' },
  actionText: { color: '#FFFFFF', fontWeight: '900', fontSize: 12 },
  rejectButton: { flex: 1, borderWidth: 1, borderColor: theme.colors.danger, padding: 13, borderRadius: 8, alignItems: 'center' },
  rejectText: { color: theme.colors.danger, fontWeight: '900', fontSize: 12 },
  rejectionText: { color: theme.colors.danger, fontSize: 12, marginTop: 10 },
  center: { alignItems: 'center', justifyContent: 'center', padding: 35 },
  empty: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, padding: 22, alignItems: 'center', marginTop: 8 },
  emptyTitle: { color: theme.colors.text, fontSize: 15, fontWeight: '900' },
  emptyText: { color: theme.colors.secondary, textAlign: 'center', fontSize: 12 },
  accessBox: { flex: 1, padding: 25, justifyContent: 'center' },
  primaryButton: { backgroundColor: theme.colors.orange, padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 18 },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '900' },
  documentHeading: { color: theme.colors.text, fontSize: 14, fontWeight: '900', marginTop: 22, marginBottom: 9 },
  documentImage: { width: '100%', height: 230, backgroundColor: theme.colors.cream, borderRadius: 9 },
  selfieImage: { width: '100%', height: 300, backgroundColor: theme.colors.cream, borderRadius: 9 },
  rejectForm: { marginTop: 10 },
  reasonInput: { minHeight: 100, textAlignVertical: 'top', borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, color: theme.colors.text, borderRadius: 9, padding: 12, marginBottom: 12 },
  disabled: { opacity: 0.45 },
});