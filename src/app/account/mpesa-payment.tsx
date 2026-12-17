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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { theme } from '../../constants/theme';

function notify(title: string, body: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${body}`);
  else Alert.alert(title, body);
}

function normalizeKenyanPhone(value: string) {
  const digits = value.replace(/\D/g, '');

  if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^[17]\d{8}$/.test(digits)) return `254${digits}`;
  if (/^254[17]\d{8}$/.test(digits)) return digits;

  return null;
}

export default function MpesaPaymentNumberScreen() {
  const router = useRouter();
  const { session } = useAuth();

  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isSeller, setIsSeller] = useState(false);

  const load = useCallback(async () => {
    const userId = session?.user?.id;
    if (!userId) {
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('account_type,mpesa_payment_phone')
        .eq('id', userId)
        .single();

      if (error) throw error;

      if (data.account_type !== 'seller' && data.account_type !== 'admin') {
        setIsSeller(false);
        return;
      }

      setIsSeller(true);
      setPhone(data.mpesa_payment_phone ?? '');
    } catch (error: any) {
      notify('Unable to load details', error?.message ?? 'Please try again.');
    } finally {
      setLoading(false);
    }
  }, [session?.user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    const userId = session?.user?.id;
    if (!userId) return;

    const normalized = normalizeKenyanPhone(phone);

    if (!normalized) {
      notify(
        'Invalid M-Pesa number',
        'Enter a valid Kenyan Safaricom-style mobile number, for example 0712345678 or 254712345678.',
      );
      return;
    }

    setSaving(true);

    try {
      const { data, error } = await supabase
        .from('profiles')
        .update({ mpesa_payment_phone: normalized })
        .eq('id', userId)
        .select('mpesa_payment_phone')
        .single();

      if (error) throw error;

      if (!data?.mpesa_payment_phone) {
        throw new Error('The number was not saved. Your profile could not be updated.');
      }

      setPhone(data.mpesa_payment_phone);

      notify(
        'Saved successfully',
        'Your M-Pesa receiving number has been saved successfully.',
      );
    } catch (error: any) {
      notify('Could not save number', error?.message ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center} edges={['top']}>
        <Stack.Screen options={{ title: 'M-Pesa receiving number', headerShown: false }} />
        <ActivityIndicator size="large" color={theme.colors.orange} />
        <Text style={styles.loadingText}>Loading your details...</Text>
      </SafeAreaView>
    );
  }

  if (!isSeller) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <Stack.Screen options={{ title: 'M-Pesa receiving number', headerShown: false }} />
        <View style={styles.restrictedContent}>
          <View style={styles.restrictedIcon}>
            <Ionicons name="storefront-outline" size={30} color={theme.colors.orangeDark} />
          </View>
          <Text style={styles.restrictedTitle}>Seller account required</Text>
          <Text style={styles.restrictedHelper}>
            Only seller accounts can register a product-payment receiving number.
          </Text>
          <Pressable onPress={() => router.back()} style={styles.restrictedButton}>
            <Ionicons name="chevron-back" size={16} color="#FFFFFF" />
            <Text style={styles.restrictedButtonText}>Go back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const preview = normalizeKenyanPhone(phone);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Stack.Screen options={{ title: 'M-Pesa receiving number', headerShown: false }} />

      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backButton}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
          <Text style={styles.back}>Back</Text>
        </Pressable>
        <Text style={styles.kicker}>PAYMENTS</Text>
        <Text style={styles.title}>M-Pesa receiving number</Text>
        <Text style={styles.subtitle}>
          Buyers send product payments directly to this number after placing an order.
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Number card */}
        <View style={styles.card}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionIconChip}>
              <Ionicons name="phone-portrait-outline" size={15} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.sectionTitle}>Your M-Pesa number</Text>
          </View>

          <Text style={styles.label}>M-Pesa receiving phone</Text>
          <View style={styles.inputRow}>
            <View style={styles.inputPrefix}>
              <Text style={styles.inputPrefixText}>+254</Text>
            </View>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="0712345678"
              placeholderTextColor={theme.colors.muted}
              style={styles.input}
              autoComplete="tel"
            />
          </View>

          {phone.length > 0 && (
            <View style={styles.previewRow}>
              <Ionicons
                name={preview ? 'checkmark-circle' : 'alert-circle'}
                size={13}
                color={preview ? theme.colors.green : theme.colors.danger}
              />
              <Text
                style={[
                  styles.previewText,
                  { color: preview ? theme.colors.green : theme.colors.danger },
                ]}
              >
                {preview
                  ? `Will be saved as ${preview}`
                  : 'Enter a valid Kenyan number (07XX XXX XXX or 2547XX XXX XXX)'}
              </Text>
            </View>
          )}

          <Text style={styles.hint}>
            This is separate from your normal contact phone number.
          </Text>
        </View>

        {/* Important notice */}
        <View style={styles.noticeCard}>
          <View style={styles.noticeHeaderRow}>
            <View style={styles.noticeIconWrap}>
              <Ionicons name="information-circle-outline" size={18} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.noticeTitle}>Important</Text>
          </View>

          <View style={styles.noticeList}>
            <View style={styles.noticeRow}>
              <View style={styles.noticeBullet} />
              <Text style={styles.noticeText}>
                Use a number you control and can receive M-Pesa payments on.
              </Text>
            </View>
            <View style={styles.noticeRow}>
              <View style={styles.noticeBullet} />
              <Text style={styles.noticeText}>
                This is separate from your normal contact phone number.
              </Text>
            </View>
            <View style={styles.noticeRow}>
              <View style={styles.noticeBullet} />
              <Text style={styles.noticeText}>
                Fast Store does not collect or hold buyer payments. You must check your own M-Pesa account before confirming an order.
              </Text>
            </View>
          </View>
        </View>

        {/* Sticky-style CTA */}
        <Pressable
          onPress={save}
          disabled={saving}
          style={[styles.button, saving && styles.disabled]}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Ionicons name="checkmark-circle-outline" size={17} color="#FFFFFF" />
              <Text style={styles.buttonText}>Save M-Pesa number</Text>
            </>
          )}
        </Pressable>

        <Text style={styles.footerText}>
          Your number is used only to receive product payments from buyers.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
    gap: 12,
  },
  loadingText: { color: theme.colors.secondary, fontSize: 12 },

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

  /* Content */
  content: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 45,
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },

  /* Card */
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: 16,
    marginBottom: 16,
    ...theme.shadow.card,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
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

  /* Input */
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.text,
    marginTop: 4,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.elevatedHigh,
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
  },
  inputPrefix: {
    paddingHorizontal: 14,
    minHeight: 54,
    justifyContent: 'center',
    backgroundColor: theme.colors.orangeSoft,
  },
  inputPrefixText: {
    color: theme.colors.orangeDark,
    fontSize: 13.5,
    fontWeight: '900',
  },
  input: {
    flex: 1,
    minHeight: 54,
    paddingHorizontal: 14,
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.5,
  },

  /* Preview */
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
  },
  previewText: {
    fontSize: 11.5,
    fontWeight: '700',
    flex: 1,
  },
  hint: {
    fontSize: 11,
    color: theme.colors.secondary,
    lineHeight: 16,
    marginTop: 10,
  },

  /* Notice */
  noticeCard: {
    backgroundColor: theme.colors.orangeSoft,
    borderRadius: theme.radius.lg,
    padding: 14,
    marginBottom: 20,
  },
  noticeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  noticeIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: theme.colors.orangeDark,
  },
  noticeList: { gap: 8 },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  noticeBullet: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: theme.colors.orangeDark,
    marginTop: 7,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: theme.colors.secondary,
  },

  /* Primary button */
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 54,
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
    ...theme.shadow.card,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 13.5,
  },
  disabled: { opacity: 0.6 },

  footerText: {
    fontSize: 10.5,
    color: theme.colors.muted,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 15,
  },

  /* Restricted state */
  restrictedContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  restrictedIcon: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  restrictedTitle: {
    fontSize: 21,
    fontWeight: '900',
    color: theme.colors.text,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  restrictedHelper: {
    fontSize: 13,
    lineHeight: 20,
    color: theme.colors.secondary,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 320,
  },
  restrictedButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.orange,
    paddingVertical: 13,
    paddingHorizontal: 24,
    borderRadius: theme.radius.pill,
    marginTop: 24,
    ...theme.shadow.card,
  },
  restrictedButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
});