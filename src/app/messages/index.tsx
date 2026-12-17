import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { theme } from '../../constants/theme';

type InboxItem = {
  id: string;
  listingTitle: string;
  sellerName: string;
  productPrice: string;
  lastMessage: string;
  lastMessageAt: string;
};

function formatTime(value: string) {
  const date = new Date(value);
  const now = new Date();

  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  return date.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export default function MessagesInboxScreen() {
  const { session, isLoading: authLoading } = useAuth();
  const userId = session?.user?.id;

  const [items, setItems] = useState<InboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const loadConversations = useCallback(async () => {
    if (!userId) {
      setItems([]);
      setLoading(false);
      return;
    }

    try {
      setErrorMessage('');

      const { data, error } = await supabase
        .from('conversations')
        .select('id, listing_id, buyer_id, seller_id, last_message_at')
        .order('last_message_at', { ascending: false });

      if (error) throw error;

      const conversations = (data || []) as any[];

      if (conversations.length === 0) {
        setItems([]);
        setLoading(false);
        return;
      }

      const listingIds = [
        ...new Set(conversations.map((item) => item.listing_id)),
      ];

      const partnerIds = [
        ...new Set(
          conversations.map((item) =>
            item.buyer_id === userId ? item.seller_id : item.buyer_id
          )
        ),
      ];

      const conversationIds = conversations.map((item) => item.id);

      const [
        { data: listings, error: listingsError },
        { data: profiles, error: profilesError },
        { data: messages, error: messagesError },
      ] = await Promise.all([
        supabase
          .from('listings')
          .select('id, title, price, currency')
          .in('id', listingIds),

        supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', partnerIds),

        supabase
          .from('messages')
          .select('conversation_id, body, created_at')
          .in('conversation_id', conversationIds)
          .order('created_at', { ascending: false }),
      ]);

      if (listingsError) throw listingsError;
      if (profilesError) throw profilesError;
      if (messagesError) throw messagesError;

      const listingMap = new Map(
        (listings || []).map((item: any) => [item.id, item])
      );
      const profileMap = new Map(
        (profiles || []).map((item: any) => [item.id, item])
      );

      const latestMessageMap = new Map<string, any>();
      for (const message of messages || []) {
        if (!latestMessageMap.has(message.conversation_id)) {
          latestMessageMap.set(message.conversation_id, message);
        }
      }

      const formatted = conversations.map((conversation) => {
        const listing: any = listingMap.get(conversation.listing_id);
        const partnerId =
          conversation.buyer_id === userId
            ? conversation.seller_id
            : conversation.buyer_id;
        const profile: any = profileMap.get(partnerId);
        const latest = latestMessageMap.get(conversation.id);

        return {
          id: conversation.id,
          listingTitle: listing?.title || 'Product listing',
          sellerName: profile?.full_name || 'Fast Store user',
          productPrice: listing
            ? `${listing.currency || 'KES'} ${Number(listing.price).toLocaleString('en-KE')}`
            : '',
          lastMessage: latest?.body || 'Start your conversation',
          lastMessageAt: latest?.created_at || conversation.last_message_at,
        };
      });

      setItems(formatted);
    } catch (error: any) {
      console.error('Messages inbox error:', error);
      setErrorMessage(error.message || 'Could not load your conversations.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (authLoading) return; // wait for auth to hydrate
    loadConversations();
  }, [authLoading, loadConversations]);

  useEffect(() => {
    if (authLoading || !userId) return;

    const channelName = `fast-store-inbox-${userId}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        () => loadConversations()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations' },
        () => loadConversations()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [authLoading, userId, loadConversations]);

  if (authLoading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.orange} size="large" />
          <Text style={styles.muted}>Loading conversations...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!userId) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/(tabs)');
            }}
            style={styles.backButton}
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={24} color={theme.colors.text} />
          </Pressable>
          <Text style={styles.title}>Messages</Text>
          <View style={{ width: 40 }} />
        </View>

        <View style={styles.center}>
          <Text style={styles.emptyTitle}>Sign in to see your messages</Text>
          <Text style={styles.muted}>
            Sign in to view your conversations with buyers and sellers.
          </Text>
          <Pressable
            style={styles.primaryButton}
            onPress={() => router.push('/(auth)/login' as Href)}
          >
            <Text style={styles.primaryText}>Sign in</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)');
          }}
          style={styles.backButton}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={24} color={theme.colors.text} />
        </Pressable>
        <Text style={styles.title}>Messages</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.orange} size="large" />
          <Text style={styles.muted}>Loading conversations...</Text>
        </View>
      ) : errorMessage ? (
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>Unable to load messages</Text>
          <Text style={styles.muted}>{errorMessage}</Text>
          <Pressable style={styles.retryButton} onPress={loadConversations}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : items.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>No conversations yet</Text>
          <Text style={styles.muted}>
            When you contact a seller or receive a buyer message, your
            conversations will appear here.
          </Text>
          <Pressable
            style={styles.primaryButton}
            onPress={() => router.replace('/(tabs)' as Href)}
          >
            <Text style={styles.primaryText}>Explore products</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={false}
              onRefresh={loadConversations}
              tintColor={theme.colors.orange}
              colors={[theme.colors.orange]}
            />
          }
        >
          {items.map((item) => (
            <Pressable
              key={item.id}
              style={styles.conversation}
              onPress={() =>
                router.push({
                  pathname: '/messages/[id]',
                  params: { id: item.id },
                } as Href)
              }
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {item.sellerName.charAt(0).toUpperCase()}
                </Text>
              </View>

              <View style={styles.conversationBody}>
                <View style={styles.topLine}>
                  <Text style={styles.person} numberOfLines={1}>
                    {item.sellerName}
                  </Text>
                  <Text style={styles.time}>
                    {formatTime(item.lastMessageAt)}
                  </Text>
                </View>

                <Text style={styles.product} numberOfLines={1}>
                  {item.listingTitle}
                </Text>

                <Text style={styles.message} numberOfLines={1}>
                  {item.lastMessage}
                </Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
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
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: '900',
    color: theme.colors.text,
    textAlign: 'center',
  },
  list: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 40,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },
  conversation: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: theme.colors.orangeDark,
    fontSize: 18,
    fontWeight: '900',
  },
  conversationBody: { flex: 1, minWidth: 0 },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  person: {
    flex: 1,
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '900',
  },
  time: {
    color: theme.colors.muted,
    fontSize: 11,
    fontWeight: '600',
  },
  product: {
    color: theme.colors.secondary,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 3,
  },
  message: {
    color: theme.colors.secondary,
    fontSize: 12.5,
    marginTop: 3,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 8,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '900',
    textAlign: 'center',
  },
  muted: {
    color: theme.colors.secondary,
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 320,
  },
  primaryButton: {
    marginTop: 16,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.orange,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  retryButton: {
    padding: 14,
    marginTop: 8,
  },
  retryText: {
    color: theme.colors.orangeDark,
    fontWeight: '900',
    fontSize: 13,
  },
});