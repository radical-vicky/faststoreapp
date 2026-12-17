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
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { theme } from '../../constants/theme';

type Notice = {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, any>;
  read_at: string | null;
  created_at: string;
};

function typeVisual(type: string): {
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  accent: string;
} {
  const t = (type || '').toLowerCase();
  if (t.includes('message') || t.includes('chat'))
    return { icon: 'chatbubbles-outline', tint: '#E9F6FB', accent: '#0E7C99' };
  if (t.includes('order') || t.includes('payment'))
    return { icon: 'receipt-outline', tint: '#FFF1E6', accent: '#D95E00' };
  if (t.includes('sub') || t.includes('plan') || t.includes('billing'))
    return { icon: 'card-outline', tint: '#EEF0FF', accent: '#4B4FD6' };
  if (t.includes('verify') || t.includes('verification'))
    return { icon: 'shield-checkmark-outline', tint: '#E7F7EE', accent: '#12A150' };
  if (t.includes('listing') || t.includes('product') || t.includes('review'))
    return { icon: 'pricetags-outline', tint: '#FDECF3', accent: '#C2255C' };
  return { icon: 'notifications-outline', tint: '#F2F2F5', accent: '#5C5C66' };
}

export default function NotificationsScreen() {
  const { session } = useAuth();
  const [items, setItems] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (!session?.user?.id) { setItems([]); setLoading(false); return; }
    if (refresh) setRefreshing(true); else setLoading(true);
    const { data, error } = await supabase.from('notifications')
      .select('id,type,title,body,data,read_at,created_at')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) {
      if (Platform.OS === 'web') window.alert(error.message);
      else Alert.alert('Notifications', error.message);
    } else setItems((data || []) as Notice[]);
    setLoading(false);
    setRefreshing(false);
  }, [session?.user?.id]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!session?.user?.id) return;
    const channel = supabase.channel(`fast-store-notifications-${session.user.id}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'notifications',
        filter: `user_id=eq.${session.user.id}`,
      }, () => { void load(true); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [session?.user?.id, load]);

  async function markRead(item: Notice) {
    if (item.read_at) return;
    const now = new Date().toISOString();
    const { error } = await supabase.from('notifications')
      .update({ read_at: now }).eq('id', item.id).eq('user_id', session?.user?.id);
    if (error) {
      if (Platform.OS === 'web') window.alert(error.message);
      else Alert.alert('Unable to update', error.message);
      return;
    }
    setItems(old => old.map(x => x.id === item.id ? { ...x, read_at: now } : x));
  }

  async function markAllRead() {
    const { error } = await supabase.from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', session?.user?.id).is('read_at', null);
    if (error) {
      if (Platform.OS === 'web') window.alert(error.message);
      else Alert.alert('Unable to update', error.message);
    } else void load(true);
  }

  const unread = items.filter(x => !x.read_at).length;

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

        <View style={styles.heading}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>UPDATES</Text>
            <Text style={styles.title}>Notifications</Text>
            <Text style={styles.subtitle}>
              {unread > 0
                ? `${unread} unread ${unread === 1 ? 'update' : 'updates'}`
                : 'You are all caught up'}
            </Text>
          </View>

          {unread > 0 && (
            <Pressable onPress={markAllRead} style={styles.markAllButton}>
              <Ionicons name="checkmark-done-outline" size={14} color={theme.colors.orangeDark} />
              <Text style={styles.markAll}>Mark all read</Text>
            </Pressable>
          )}
        </View>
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
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.colors.orange} />
            <Text style={styles.muted}>Loading notifications...</Text>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="notifications-off-outline" size={30} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.emptyTitle}>You're all caught up</Text>
            <Text style={styles.muted}>
              Product reviews, messages and subscription updates will appear here.
            </Text>
          </View>
        ) : (
          items.map(item => {
            const visual = typeVisual(item.type);
            const isUnread = !item.read_at;
            return (
              <Pressable
                key={item.id}
                onPress={() => markRead(item)}
                style={[styles.card, isUnread && styles.unreadCard]}
              >
                {isUnread && (
                  <View style={[styles.unreadBar, { backgroundColor: visual.accent }]} />
                )}

                <View style={[styles.iconChip, { backgroundColor: visual.tint }]}>
                  <Ionicons name={visual.icon} size={18} color={visual.accent} />
                </View>

                <View style={styles.cardContent}>
                  <View style={styles.row}>
                    <Text
                      style={[styles.noticeTitle, !isUnread && styles.noticeTitleRead]}
                      numberOfLines={2}
                    >
                      {item.title}
                    </Text>
                    {isUnread && (
                      <View style={[styles.dot, { backgroundColor: visual.accent }]} />
                    )}
                  </View>
                  <Text style={styles.body}>{item.body}</Text>
                  <View style={styles.dateRow}>
                    <Ionicons name="time-outline" size={11} color={theme.colors.muted} />
                    <Text style={styles.date}>
                      {new Date(item.created_at).toLocaleString()}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })
        )}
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
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    gap: 12,
  },
  kicker: {
    color: theme.colors.orangeDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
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
    color: theme.colors.secondary,
    marginTop: 4,
  },
  markAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.orangeSoft,
  },
  markAll: {
    fontSize: 11.5,
    fontWeight: '800',
    color: theme.colors.orangeDark,
  },

  /* List */
  container: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 45,
    width: '100%',
    maxWidth: 850,
    alignSelf: 'center',
  },

  /* Notification card */
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    marginBottom: 10,
    overflow: 'hidden',
    ...theme.shadow.card,
  },
  unreadCard: {
    backgroundColor: '#FFFBF6',
  },
  unreadBar: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 4,
  },
  iconChip: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardContent: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  noticeTitle: {
    fontSize: 13.5,
    fontWeight: '900',
    color: theme.colors.text,
    flex: 1,
    lineHeight: 18,
  },
  noticeTitleRead: {
    fontWeight: '700',
    color: theme.colors.secondary,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  body: {
    fontSize: 12.5,
    lineHeight: 19,
    color: theme.colors.secondary,
    marginTop: 6,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 9,
  },
  date: {
    fontSize: 10.5,
    color: theme.colors.muted,
  },

  /* States */
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
    gap: 12,
  },
  empty: {
    marginTop: 25,
    padding: 26,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    alignItems: 'center',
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
    marginBottom: 7,
    textAlign: 'center',
  },
  muted: {
    fontSize: 12,
    lineHeight: 18,
    color: theme.colors.secondary,
    textAlign: 'center',
    maxWidth: 300,
  },
});