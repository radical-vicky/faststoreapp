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
import { router, useLocalSearchParams } from 'expo-router';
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
  if (Platform.OS === 'web') {
    window.alert(message);
  } else {
    Alert.alert('Messaging', message);
  }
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
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(conversationId);


  const [userId, setUserId] = useState('');
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [draft, setDraft] = useState('');
  const [listingTitle, setListingTitle] = useState('Conversation');
  const [partnerName, setPartnerName] = useState('Fast Store user');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const loadMessages = useCallback(async () => {
    if (!isValidConversationId) {
      setLoading(false);
      return;
    }

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        setUserId('');
        setMessages([]);
        setLoading(false);
        return;
      }

      setUserId(user.id);

      const { data: conversation, error: conversationError } =
        await supabase
          .from('conversations')
          .select('id, listing_id, buyer_id, seller_id')
          .eq('id', conversationId)
          .single();

      if (conversationError) throw conversationError;

      const partnerId =
        conversation.buyer_id === user.id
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
  }, [conversationId]);

  useEffect(() => {
    if (!isValidConversationId) {
      setLoading(false);

      if (conversationId) {
        router.replace('/messages');
      }

      return;
    }

    loadMessages();

    const channel = supabase
      .channel(`fast-store-conversation-${conversationId}`)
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
  }, [conversationId, loadMessages]);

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

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={theme.colors.orange} />
        <Text style={styles.muted}>Opening conversation...</Text>
      </SafeAreaView>
    );
  }

  if (!userId) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.heading}>Sign in to continue</Text>
        <Text style={styles.muted}>
          You need to sign in to access your messages.
        </Text>
        <Pressable
          style={styles.sendButton}
          onPress={() => router.push('/(auth)/login')}
        >
          <Text style={styles.sendButtonText}>Sign in</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/messages');
            }
          }}
          style={styles.backButton}
        >
          <Text style={styles.backText}>‹</Text>
        </Pressable>

        <View style={styles.headerText}>
          <Text style={styles.partner} numberOfLines={1}>
            {partnerName}
          </Text>
          <Text style={styles.listing} numberOfLines={1}>
            {listingTitle}
          </Text>
        </View>

        <Pressable
          onPress={() => router.push('/messages')}
          style={styles.inboxButton}
        >
          <Text style={styles.inboxText}>Inbox</Text>
        </Pressable>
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
          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Fast Store conversation</Text>
            <Text style={styles.noticeText}>
              Discuss the product, availability and collection arrangements
              directly with the other person. Payments are arranged directly
              between buyer and seller.
            </Text>
          </View>

          {messages.length === 0 ? (
            <View style={styles.emptyMessages}>
              <Text style={styles.emptyTitle}>Start the conversation</Text>
              <Text style={styles.muted}>
                Send a message to discuss this product.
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
                      style={[
                        styles.bubbleText,
                        mine && styles.myBubbleText,
                      ]}
                    >
                      {message.body}
                    </Text>

                    <Text
                      style={[
                        styles.messageTime,
                        mine && styles.myMessageTime,
                      ]}
                    >
                      {formatMessageTime(message.created_at)}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>

        <View style={styles.composer}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Write a message..."
            placeholderTextColor={theme.colors.secondary}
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
          >
            <Text style={styles.sendButtonText}>
              {sending ? 'Sending' : 'Send'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  flex: {
    flex: 1,
  },
  header: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    gap: 12,
  },
  backButton: {
    width: 30,
    justifyContent: 'center',
  },
  backText: {
    color: theme.colors.text,
    fontSize: 31,
  },
  headerText: {
    flex: 1,
  },
  partner: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  listing: {
    color: theme.colors.secondary,
    fontSize: 11,
    marginTop: 3,
  },
  inboxButton: {
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  inboxText: {
    color: theme.colors.orange,
    fontSize: 12,
    fontWeight: '800',
  },
  messagesContent: {
    paddingHorizontal: 15,
    paddingTop: 15,
    paddingBottom: 20,
    flexGrow: 1,
  },
  notice: {
    backgroundColor: '#FFF3E8',
    borderColor: '#F6D9BF',
    borderWidth: 1,
    borderRadius: 8,
    padding: 13,
    marginBottom: 20,
  },
  noticeTitle: {
    color: '#A85412',
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 5,
  },
  noticeText: {
    color: '#754B2C',
    fontSize: 11,
    lineHeight: 17,
  },
  emptyMessages: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 45,
  },
  emptyTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  muted: {
    color: theme.colors.secondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
  },
  messageRow: {
    width: '100%',
    flexDirection: 'row',
    marginBottom: 12,
  },
  myMessageRow: {
    justifyContent: 'flex-end',
  },
  theirMessageRow: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '84%',
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 12,
  },
  myBubble: {
    backgroundColor: theme.colors.orange,
    borderBottomRightRadius: 3,
  },
  theirBubble: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderBottomLeftRadius: 3,
  },
  bubbleText: {
    color: theme.colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  myBubbleText: {
    color: '#FFFFFF',
  },
  messageTime: {
    color: theme.colors.secondary,
    fontSize: 9,
    textAlign: 'right',
    marginTop: 5,
  },
  myMessageTime: {
    color: '#FFF0E2',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.background,
    gap: 9,
  },
  input: {
    flex: 1,
    minHeight: 45,
    maxHeight: 120,
    backgroundColor: theme.colors.surface,
    color: theme.colors.text,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 9,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
  },
  sendButton: {
    minHeight: 45,
    paddingHorizontal: 18,
    backgroundColor: theme.colors.orange,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: {
    opacity: 0.45,
  },
  sendButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  center: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 25,
  },
  heading: {
    color: theme.colors.text,
    fontSize: 21,
    fontWeight: '800',
  },
});

