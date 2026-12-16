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

import { router, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../../lib/auth-context';
import { isSupabaseConfigured } from '../../lib/supabase';
import { theme } from '../../constants/theme';

export default function LoginScreen() {
  const { signIn } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    setError('');

    if (!isSupabaseConfigured) {
      setError('Supabase is not configured. Check your .env file.');
      return;
    }

    if (!email.trim() || !password) {
      setError('Enter your email address and password.');
      return;
    }

    try {
      setLoading(true);
      await signIn(email, password);
      router.replace('/(tabs)' as Href);
    } catch (err: any) {
      setError(
        err?.message === 'Invalid login credentials'
          ? 'Incorrect email or password.'
          : err?.message || 'Unable to sign in. Please try again.',
      );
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
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable onPress={() => router.replace('/(tabs)' as Href)}>
            <Text style={styles.back}>Continue browsing</Text>
          </Pressable>

          <View style={styles.brandBlock}>
            <Text style={styles.brand}>
              Fast<Text style={styles.orange}> Store</Text>
            </Text>
            <Text style={styles.heading}>Welcome back</Text>
            <Text style={styles.subtitle}>
              Sign in to continue to your account.
            </Text>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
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
            autoCorrect={false}
            style={styles.input}
          />

          <Text style={styles.label}>Password</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Enter your password"
            placeholderTextColor={theme.colors.muted}
            secureTextEntry
            style={styles.input}
            onSubmitEditing={handleLogin}
          />

          <Pressable
            style={styles.forgot}
            onPress={() => router.push('/(auth)/forgot-password')}
          >
            <Text style={styles.forgotText}>Forgot password?</Text>
          </Pressable>

          <Pressable
            style={[styles.button, loading && styles.disabled]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>Sign in</Text>
            )}
          </Pressable>

          <View style={styles.bottom}>
            <Text style={styles.bottomText}>New to Fast Store? </Text>
            <Pressable onPress={() => router.push('/(auth)/register')}>
              <Text style={styles.link}>Create an account</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  flex: { flex: 1 },
  container: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    padding: 24,
    paddingTop: 18,
    paddingBottom: 45,
    flexGrow: 1,
    justifyContent: 'center',
  },
  back: { color: theme.colors.orangeDark, fontSize: 12, fontWeight: '800' },
  brandBlock: { marginTop: 48, marginBottom: 32 },
  brand: { fontSize: 28, fontWeight: '900', color: theme.colors.text },
  orange: { color: theme.colors.orange },
  heading: { color: theme.colors.text, fontSize: 27, fontWeight: '900', marginTop: 32 },
  subtitle: { color: theme.colors.secondary, fontSize: 13, marginTop: 8 },
  label: { color: theme.colors.text, fontSize: 12, fontWeight: '800', marginBottom: 8, marginTop: 17 },
  input: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 9,
    minHeight: 51,
    paddingHorizontal: 14,
    color: theme.colors.text,
    fontSize: 13,
  },
  forgot: { alignSelf: 'flex-end', marginTop: 14 },
  forgotText: { color: theme.colors.orangeDark, fontWeight: '800', fontSize: 12 },
  button: {
    backgroundColor: theme.colors.orange,
    minHeight: 52,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 27,
  },
  disabled: { opacity: 0.65 },
  buttonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14 },
  bottom: { flexDirection: 'row', justifyContent: 'center', marginTop: 28, flexWrap: 'wrap' },
  bottomText: { color: theme.colors.secondary, fontSize: 12 },
  link: { color: theme.colors.orangeDark, fontSize: 12, fontWeight: '900' },
  errorBox: { backgroundColor: '#FCEBE8', padding: 12, borderRadius: 8, marginBottom: 8 },
  errorText: { color: theme.colors.danger, fontSize: 12, lineHeight: 18 },
});


