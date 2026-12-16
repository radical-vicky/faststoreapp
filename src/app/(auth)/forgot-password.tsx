import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../../lib/auth-context';
import { isSupabaseConfigured } from '../../lib/supabase';
import { theme } from '../../constants/theme';

export default function ForgotPasswordScreen() {
  const { resetPassword } = useAuth();

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleReset = async () => {
    setError('');
    setSuccess('');

    if (!isSupabaseConfigured) {
      setError('Supabase is not configured. Check your .env file.');
      return;
    }

    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }

    try {
      setLoading(true);
      await resetPassword(email);
      setSuccess('If an account exists for this email, a password reset link will be sent.');
    } catch (err: any) {
      setError(err?.message || 'Unable to request a password reset.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace("/(auth)/login" as any)}>
            <Text style={styles.back}>Back to sign in</Text>
          </Pressable>

          <Text style={styles.brand}>
            Fast<Text style={styles.orange}> Store</Text>
          </Text>

          <Text style={styles.heading}>Reset your password</Text>
          <Text style={styles.subtitle}>
            Enter your account email address to request a password reset link.
          </Text>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {success ? (
            <View style={styles.successBox}>
              <Text style={styles.successText}>{success}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>Email address</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={theme.colors.muted}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />

          <Pressable
            style={styles.button}
            onPress={handleReset}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>Send reset link</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  flex: { flex: 1 },
  container: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: 24, paddingTop: 20, flexGrow: 1, justifyContent: 'center' },
  back: { color: theme.colors.orangeDark, fontSize: 12, fontWeight: '800' },
  brand: { fontSize: 27, fontWeight: '900', color: theme.colors.text, marginTop: 45 },
  orange: { color: theme.colors.orange },
  heading: { color: theme.colors.text, fontSize: 25, fontWeight: '900', marginTop: 30 },
  subtitle: { color: theme.colors.secondary, fontSize: 13, lineHeight: 20, marginTop: 9, marginBottom: 22 },
  label: { color: theme.colors.text, fontSize: 12, fontWeight: '800', marginBottom: 8 },
  input: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 9, minHeight: 51, paddingHorizontal: 14, color: theme.colors.text },
  button: { backgroundColor: theme.colors.orange, minHeight: 52, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 22 },
  buttonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14 },
  errorBox: { backgroundColor: '#FCEBE8', padding: 12, borderRadius: 8, marginBottom: 12 },
  errorText: { color: theme.colors.danger, fontSize: 12 },
  successBox: { backgroundColor: theme.colors.greenLight, padding: 12, borderRadius: 8, marginBottom: 12 },
  successText: { color: theme.colors.green, fontSize: 12, lineHeight: 18 },
});
