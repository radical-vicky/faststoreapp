import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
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
    return date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  return date.toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
  });
}

export default function MessagesInboxScreen() {
  const [items, setItems] = useState<InboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const loadConversations = useCallback(async () => {
    try {
      setErrorMessage('');

      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        setItems([]);
        setLoading(false);
        return;
      }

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

      const listingIds = [...new Set(
        conversations.map((item) => item.listing_id)
      )];

      const partnerIds = [...new Set(
        conversations.map((item) =>
          item.buyer_id === user.id ? item.seller_id : item.buyer_id
        )
      )];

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
          conversation.buyer_id === user.id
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
          lastMessageAt:
            latest?.created_at || conversation.last_message_at,
        };
      });

      setItems(formatted);
    } catch (error: any) {
      console.error('Messages inbox error:', error);
      setErrorMessage(error.message || 'Could not load your conversations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConversations();

    const channel = supabase
      .channel('fast-store-inbox')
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
  }, [loadConversations]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/(tabs)');
            }
          }}
        >
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>
        <Text style={styles.heading}>Messages</Text>
        <Text style={styles.subtitle}>
          Your conversations with buyers and sellers.
        </Text>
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

                {!!item.productPrice && (
                  <Text style={styles.price}>{item.productPrice}</Text>
                )}

                <Text style={styles.message} numberOfLines={1}>
                  {item.lastMessage}
                </Text>
              </View>

              <Text style={styles.arrow}>›</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  back: {
    color: theme.colors.secondary,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 16,
  },
  heading: {
    color: theme.colors.text,
    fontSize: 27,
    fontWeight: '800',
  },
  subtitle: {
    color: theme.colors.secondary,
    fontSize: 13,
    marginTop: 5,
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 30,
  },
  conversation: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 17,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFF0E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: theme.colors.orange,
    fontSize: 19,
    fontWeight: '800',
  },
  conversationBody: {
    flex: 1,
    minWidth: 0,
  },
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
    fontWeight: '800',
  },
  time: {
    color: theme.colors.secondary,
    fontSize: 10,
  },
  product: {
    color: theme.colors.orange,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
  },
  price: {
    color: theme.colors.text,
    fontSize: 11,
    marginTop: 2,
  },
  message: {
    color: theme.colors.secondary,
    fontSize: 12,
    marginTop: 5,
  },
  arrow: {
    color: theme.colors.secondary,
    fontSize: 24,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  muted: {
    color: theme.colors.secondary,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 9,
  },
  primaryButton: {
    backgroundColor: theme.colors.orange,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 8,
    marginTop: 20,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  retryButton: {
    padding: 14,
    marginTop: 12,
  },
  retryText: {
    color: theme.colors.orange,
    fontWeight: '800',
  },
});
