import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { theme } from '../../constants/theme';

type MessageItem = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

function showError(message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert('Messaging', message);
}

function formatMessageTime(value: string) {
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const conversationId = Array.isArray(id) ? id[0] : id;
  const isValidConversationId =
    typeof conversationId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      conversationId
    );

  const { session, isLoading: authLoading } = useAuth();
  const userId = session?.user?.id ?? '';

  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [draft, setDraft] = useState('');
  const [listingTitle, setListingTitle] = useState('Conversation');
  const [partnerName, setPartnerName] = useState('Fast Store user');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const loadMessages = useCallback(async () => {
    if (!isValidConversationId || !userId) {
      setLoading(false);
      return;
    }

    try {
      const { data: conversation, error: conversationError } = await supabase
        .from('conversations')
        .select('id, listing_id, buyer_id, seller_id')
        .eq('id', conversationId)
        .single();

      if (conversationError) throw conversationError;

      const partnerId =
        conversation.buyer_id === userId
          ? conversation.seller_id
          : conversation.buyer_id;

      const [
        { data: listing, error: listingError },
        { data: profile, error: profileError },
        { data: messageRows, error: messagesError },
      ] = await Promise.all([
        supabase
          .from('listings')
          .select('title')
          .eq('id', conversation.listing_id)
          .maybeSingle(),

        supabase
          .from('profiles')
          .select('full_name')
          .eq('id', partnerId)
          .maybeSingle(),

        supabase
          .from('messages')
          .select('id, conversation_id, sender_id, body, created_at')
          .eq('conversation_id', conversationId)
          .order('created_at', { ascending: true }),
      ]);

      if (listingError) throw listingError;
      if (profileError) throw profileError;
      if (messagesError) throw messagesError;

      setListingTitle(listing?.title || 'Product listing');
      setPartnerName(profile?.full_name || 'Fast Store user');
      setMessages((messageRows || []) as MessageItem[]);
    } catch (error: any) {
      console.error('Conversation loading error:', error);
      showError(error.message || 'Could not load this conversation.');
    } finally {
      setLoading(false);
    }
  }, [conversationId, userId]);

  useEffect(() => {
    if (!isValidConversationId) {
      setLoading(false);
      if (conversationId) router.replace('/messages');
      return;
    }

    if (authLoading) return;

    if (!userId) {
      setLoading(false);
      return;
    }

    loadMessages();
  }, [authLoading, isValidConversationId, conversationId, userId, loadMessages]);

  useEffect(() => {
    if (!isValidConversationId || authLoading || !userId) return;

    const channelName = `fast-store-conversation-${conversationId}-${userId}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => loadMessages()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId, userId, authLoading, isValidConversationId, loadMessages]);

  const sendMessage = async () => {
    const body = draft.trim();
    if (!body || sending || !isValidConversationId) return;

    if (!userId) {
      showError('Please sign in before sending a message.');
      return;
    }

    setSending(true);

    try {
      const { error } = await supabase.from('messages').insert({
        conversation_id: conversationId,
        sender_id: userId,
        body,
      });

      if (error) throw error;

      setDraft('');
      await loadMessages();
    } catch (error: any) {
      console.error('Send message error:', error);
      showError(error.message || 'Your message could not be sent.');
    } finally {
      setSending(false);
    }
  };

  if (authLoading || loading) {
    return (
      <SafeAreaView style={styles.center} edges={['top']}>
        <ActivityIndicator size="large" color={theme.colors.orange} />
        <Text style={styles.muted}>Opening conversation...</Text>
      </SafeAreaView>
    );
  }

  if (!userId) {
    return (
      <SafeAreaView style={styles.center} edges={['top']}>
        <Text style={styles.heading}>Sign in to continue</Text>
        <Text style={styles.muted}>
          You need to sign in to access your messages.
        </Text>
        <Pressable
          style={styles.signInButton}
          onPress={() => router.push('/(auth)/login' as Href)}
        >
          <Text style={styles.signInButtonText}>Sign in</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const partnerInitial = partnerName.charAt(0).toUpperCase();

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/messages');
          }}
          style={styles.headerButton}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={24} color={theme.colors.text} />
        </Pressable>

        <View style={styles.avatar}>
          <Text style={styles.avatarInitials}>{partnerInitial}</Text>
        </View>

        <View style={styles.headerText}>
          <Text style={styles.partnerName} numberOfLines={1}>
            {partnerName}
          </Text>
          <Text style={styles.listingName} numberOfLines={1}>
            {listingTitle}
          </Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 5 : 0}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.messagesContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {messages.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>Start the conversation</Text>
              <Text style={styles.muted}>
                Send a message to discuss this product with {partnerName}.
              </Text>
            </View>
          ) : (
            messages.map((message) => {
              const mine = message.sender_id === userId;

              return (
                <View
                  key={message.id}
                  style={[
                    styles.messageRow,
                    mine ? styles.myMessageRow : styles.theirMessageRow,
                  ]}
                >
                  <View
                    style={[
                      styles.bubble,
                      mine ? styles.myBubble : styles.theirBubble,
                    ]}
                  >
                    <Text
                      style={[styles.bubbleText, mine && styles.myBubbleText]}
                    >
                      {message.body}
                    </Text>
                  </View>
                  <Text
                    style={[styles.messageTime, mine && styles.myMessageTime]}
                  >
                    {formatMessageTime(message.created_at)}
                  </Text>
                </View>
              );
            })
          )}
        </ScrollView>

        <View style={styles.composer}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Type a message..."
            placeholderTextColor={theme.colors.muted}
            style={styles.input}
            multiline
            maxLength={5000}
            editable={!sending}
            returnKeyType="default"
          />

          <Pressable
            onPress={sendMessage}
            disabled={!draft.trim() || sending}
            style={[
              styles.sendButton,
              (!draft.trim() || sending) && styles.sendDisabled,
            ]}
            accessibilityLabel="Send message"
          >
            {sending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="arrow-up" size={20} color="#FFFFFF" />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
    gap: 4,
  },
  headerButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: theme.colors.orangeDark,
    fontSize: 16,
    fontWeight: '900',
  },
  headerText: { flex: 1, marginLeft: 8, minWidth: 0 },
  partnerName: {
    fontSize: 15,
    fontWeight: '900',
    color: theme.colors.text,
  },
  listingName: {
    fontSize: 12,
    color: theme.colors.secondary,
    marginTop: 2,
  },
  messagesContent: {
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 20,
    flexGrow: 1,
  },
  messageRow: { width: '100%', marginBottom: 12 },
  myMessageRow: { alignItems: 'flex-end' },
  theirMessageRow: { alignItems: 'flex-start' },
  bubble: {
    maxWidth: '78%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
  },
  myBubble: {
    backgroundColor: theme.colors.orange,
    borderBottomRightRadius: 6,
  },
  theirBubble: {
    backgroundColor: theme.colors.surface,
    borderBottomLeftRadius: 6,
  },
  bubbleText: {
    fontSize: 14.5,
    lineHeight: 20,
    color: theme.colors.text,
  },
  myBubbleText: { color: '#FFFFFF' },
  messageTime: {
    fontSize: 10,
    color: theme.colors.muted,
    marginTop: 4,
    marginHorizontal: 4,
  },
  myMessageTime: { textAlign: 'right' },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: theme.colors.text,
    textAlign: 'center',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 28 : 12,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.hairline,
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    backgroundColor: theme.colors.elevatedHigh,
    color: theme.colors.text,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 11,
    fontSize: 14.5,
    lineHeight: 20,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.4 },
  center: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 25,
  },
  heading: {
    fontSize: 20,
    fontWeight: '900',
    color: theme.colors.text,
    textAlign: 'center',
  },
  muted: {
    fontSize: 13,
    color: theme.colors.secondary,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
    maxWidth: 300,
  },
  signInButton: {
    marginTop: 22,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.orange,
  },
  signInButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
});