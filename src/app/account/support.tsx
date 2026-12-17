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
  TextInput,
  View,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { theme } from '../../constants/theme';

type Request = {
  id: string;
  subject: string;
  message: string;
  status: string;
  admin_response: string | null;
  created_at: string;
};

function notify(title: string, body: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${body}`);
  else Alert.alert(title, body);
}

function statusLabel(s: string) {
  return s === 'in_progress' ? 'In progress' : s === 'resolved' ? 'Resolved' : s === 'closed' ? 'Closed' : 'Open';
}

function statusVisual(s: string): {
  tint: string;
  accent: string;
  icon: keyof typeof Ionicons.glyphMap;
} {
  if (s === 'resolved') return { tint: theme.colors.greenLight, accent: theme.colors.green, icon: 'checkmark-circle-outline' };
  if (s === 'closed') return { tint: '#F2F2F5', accent: '#5C5C66', icon: 'close-circle-outline' };
  if (s === 'in_progress') return { tint: '#FFF1E6', accent: theme.colors.orangeDark, icon: 'time-outline' };
  return { tint: '#EEF0FF', accent: '#4B4FD6', icon: 'hourglass-outline' };
}

export default function HelpSupportScreen() {
  const { session } = useAuth();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [items, setItems] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (!session?.user?.id) { setLoading(false); return; }
    if (refresh) setRefreshing(true); else setLoading(true);
    const { data, error } = await supabase.from('support_requests')
      .select('id,subject,message,status,admin_response,created_at')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false });
    if (error) notify('Unable to load requests', error.message);
    else setItems((data || []) as Request[]);
    setLoading(false);
    setRefreshing(false);
  }, [session?.user?.id]);

  useEffect(() => { void load(); }, [load]);

  async function submit() {
    if (subject.trim().length < 3) {
      notify('Subject required', 'Enter a subject of at least 3 characters.');
      return;
    }
    if (message.trim().length < 10) {
      notify('More details needed', 'Describe your issue in at least 10 characters.');
      return;
    }
    if (!session?.user?.id) return;
    setSending(true);
    const { error } = await supabase.from('support_requests').insert({
      user_id: session.user.id,
      subject: subject.trim(),
      message: message.trim(),
    });
    setSending(false);
    if (error) { notify('Unable to submit request', error.message); return; }
    setSubject('');
    setMessage('');
    notify('Request submitted', 'Your support request has been received.');
    await load(true);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace('/(tabs)/profile' as Href)
          }
          style={styles.backButton}
          accessibilityLabel="Back to My account"
        >
          <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
          <Text style={styles.back}>My account</Text>
        </Pressable>
        <Text style={styles.kicker}>SUPPORT</Text>
        <Text style={styles.title}>Help and support</Text>
        <Text style={styles.subtitle}>
          Send a question or report a problem with your Fast Store account.
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor={theme.colors.orange}
            colors={[theme.colors.orange]}
          />
        }
      >
        {/* Form card */}
        <View style={styles.formCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionIconChip}>
              <Ionicons name="create-outline" size={15} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.sectionTitle}>New request</Text>
          </View>

          <Text style={styles.label}>Subject</Text>
          <TextInput
            value={subject}
            onChangeText={setSubject}
            style={styles.input}
            placeholder="What do you need help with?"
            placeholderTextColor={theme.colors.muted}
            maxLength={120}
          />

          <Text style={styles.label}>How can we help?</Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
            multiline
            textAlignVertical="top"
            style={[styles.input, styles.multiline]}
            placeholder="Describe the issue. Do not include your password or payment PIN."
            placeholderTextColor={theme.colors.muted}
            maxLength={2000}
          />

          <View style={styles.safetyRow}>
            <Ionicons name="shield-checkmark-outline" size={13} color={theme.colors.green} />
            <Text style={styles.safetyText}>
              Never share your password or M-Pesa PIN with anyone.
            </Text>
          </View>

          <Pressable
            disabled={sending}
            onPress={submit}
            style={[styles.primary, sending && { opacity: 0.6 }]}
          >
            {sending ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="paper-plane-outline" size={16} color="#FFFFFF" />
                <Text style={styles.primaryText}>Submit support request</Text>
              </>
            )}
          </Pressable>
        </View>

        {/* Requests section */}
        <View style={styles.sectionHeaderRowOuter}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionIconChip}>
              <Ionicons name="chatbox-ellipses-outline" size={15} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.sectionTitle}>Your support requests</Text>
          </View>
          {items.length > 0 && (
            <View style={styles.countPill}>
              <Text style={styles.countPillText}>{items.length}</Text>
            </View>
          )}
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.colors.orange} />
            <Text style={styles.empty}>Loading your requests...</Text>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="chatbox-outline" size={28} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.emptyTitle}>No requests yet</Text>
            <Text style={styles.empty}>
              You have not submitted any support requests.
            </Text>
          </View>
        ) : (
          items.map(item => {
            const visual = statusVisual(item.status);
            return (
              <View key={item.id} style={styles.card}>
                <View style={[styles.statusBar, { backgroundColor: visual.accent }]} />

                <View style={styles.statusRow}>
                  <Text style={styles.subject} numberOfLines={2}>{item.subject}</Text>
                  <View style={[styles.statusPill, { backgroundColor: visual.tint }]}>
                    <Ionicons name={visual.icon} size={11} color={visual.accent} />
                    <Text style={[styles.status, { color: visual.accent }]}>
                      {statusLabel(item.status)}
                    </Text>
                  </View>
                </View>

                <Text style={styles.body}>{item.message}</Text>

                {!!item.admin_response && (
                  <View style={styles.response}>
                    <View style={styles.responseHeader}>
                      <View style={styles.responseIconWrap}>
                        <Ionicons name="shield-checkmark" size={13} color={theme.colors.orangeDark} />
                      </View>
                      <Text style={styles.responseTitle}>Fast Store response</Text>
                    </View>
                    <Text style={styles.responseBody}>{item.admin_response}</Text>
                  </View>
                )}

                <View style={styles.dateRow}>
                  <Ionicons name="time-outline" size={11} color={theme.colors.muted} />
                  <Text style={styles.date}>
                    {new Date(item.created_at).toLocaleString()}
                  </Text>
                </View>
              </View>
            );
          })
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },

  /* Header */
  header: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
    ...theme.shadow.card,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingRight: 8,
  },
  back: { fontSize: 13, fontWeight: '800', color: theme.colors.text },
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
    lineHeight: 17,
    color: theme.colors.secondary,
    marginTop: 4,
  },

  container: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 45,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },

  /* Section headers */
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  sectionHeaderRowOuter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 4,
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
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: -0.2,
  },
  countPill: {
    backgroundColor: theme.colors.orangeSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
  },
  countPillText: {
    color: theme.colors.orangeDark,
    fontSize: 11,
    fontWeight: '800',
  },

  /* Form */
  formCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: 16,
    ...theme.shadow.card,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.text,
    marginTop: 12,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    minHeight: 52,
    borderRadius: theme.radius.lg,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: theme.colors.elevatedHigh,
    color: theme.colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  multiline: { minHeight: 130, paddingTop: 14 },
  safetyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  safetyText: {
    fontSize: 11,
    color: theme.colors.secondary,
    flex: 1,
  },
  primary: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
    marginTop: 16,
    ...theme.shadow.card,
  },
  primaryText: {
    fontSize: 13.5,
    fontWeight: '900',
    color: '#FFFFFF',
  },

  /* Requests */
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 14,
    marginBottom: 10,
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
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 4,
  },
  subject: {
    fontSize: 14,
    fontWeight: '900',
    color: theme.colors.text,
    flex: 1,
    lineHeight: 19,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
  },
  status: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  body: {
    fontSize: 12.5,
    lineHeight: 19,
    color: theme.colors.secondary,
    marginTop: 6,
  },
  response: {
    marginTop: 12,
    padding: 12,
    backgroundColor: theme.colors.orangeSoft,
    borderRadius: theme.radius.md,
  },
  responseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  responseIconWrap: {
    width: 22,
    height: 22,
    borderRadius: 8,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  responseTitle: {
    fontSize: 11,
    fontWeight: '900',
    color: theme.colors.orangeDark,
    letterSpacing: 0.3,
  },
  responseBody: {
    fontSize: 12.5,
    lineHeight: 19,
    color: theme.colors.text,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 12,
  },
  date: {
    fontSize: 10.5,
    color: theme.colors.muted,
  },

  /* States */
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 10,
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 26,
    alignItems: 'center',
    marginTop: 4,
    ...theme.shadow.card,
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: theme.colors.text,
    marginBottom: 6,
  },
  empty: {
    fontSize: 12,
    lineHeight: 18,
    color: theme.colors.secondary,
    textAlign: 'center',
    maxWidth: 280,
  },
});