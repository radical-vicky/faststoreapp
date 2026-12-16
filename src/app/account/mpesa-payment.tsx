import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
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
      <SafeAreaView style={styles.center}>
        <Stack.Screen options={{ title: 'M-Pesa receiving number' }} />
        <ActivityIndicator size="large" color={theme.colors.orange} />
      </SafeAreaView>
    );
  }

  if (!isSeller) {
    return (
      <SafeAreaView style={styles.container}>
        <Stack.Screen options={{ title: 'M-Pesa receiving number' }} />
        <View style={styles.content}>
          <Text style={styles.heading}>Seller account required</Text>
          <Text style={styles.description}>
            Only seller accounts can register a product-payment receiving number.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <Stack.Screen options={{ title: 'M-Pesa receiving number' }} />

      <View style={styles.content}>
        <Text style={styles.heading}>Your M-Pesa number</Text>
        <Text style={styles.description}>
          Buyers send product payments directly to this number after placing an order.
        </Text>

        <Text style={styles.label}>M-Pesa receiving phone</Text>
        <TextInput
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder="0712345678"
          placeholderTextColor={theme.colors.muted}
          style={styles.input}
          autoComplete="tel"
        />

        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Important</Text>
          <Text style={styles.noticeText}>
            Use a number you control and can receive M-Pesa payments on.
          </Text>
          <Text style={styles.noticeText}>
            This is separate from your normal contact phone number.
          </Text>
          <Text style={styles.noticeText}>
            Fast Store does not collect or hold buyer payments. You must check your own M-Pesa account before confirming an order.
          </Text>
        </View>

        <Pressable
          onPress={save}
          disabled={saving}
          style={[styles.button, saving && styles.disabled]}
        >
          {saving
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.buttonText}>Save M-Pesa number</Text>}
        </Pressable>

        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>Back</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.background },
  content: { padding: 22 },
  heading: { fontSize: 25, fontWeight: '800', color: theme.colors.text },
  description: { color: theme.colors.secondary, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 24 },
  label: { color: theme.colors.text, fontSize: 13, fontWeight: '700', marginBottom: 8 },
  input: { height: 52, paddingHorizontal: 14, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, color: theme.colors.text, fontSize: 16 },
  notice: { marginTop: 20, padding: 16, backgroundColor: theme.colors.cream, gap: 8 },
  noticeTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  noticeText: { fontSize: 12, lineHeight: 18, color: theme.colors.secondary },
  button: { marginTop: 22, height: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.orange },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  disabled: { opacity: 0.6 },
  backButton: { marginTop: 16, padding: 12, alignItems: 'center' },
  backText: { color: theme.colors.secondary, fontWeight: '700' },
});


