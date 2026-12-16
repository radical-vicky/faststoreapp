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

import { useAuth, type AccountRole } from '../../lib/auth-context';
import { isSupabaseConfigured } from '../../lib/supabase';
import { theme } from '../../constants/theme';

export default function RegisterScreen() {
  const { signUp } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AccountRole>('buyer');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleRegister = async () => {
    setError('');
    setSuccess('');

    if (!isSupabaseConfigured) {
      setError('Supabase is not configured. Check your .env file.');
      return;
    }

    if (!name.trim() || !email.trim() || !password) {
      setError('Complete all the required fields.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }

    if (password.length < 8) {
      setError('Your password must contain at least 8 characters.');
      return;
    }

    try {
      setLoading(true);

      const needsConfirmation = await signUp(
        name,
        email,
        password,
        role,
      );

      if (needsConfirmation) {
        setSuccess(
          'Your account has been created. Check your email for the confirmation link before signing in.',
        );
      } else {
        router.replace('/(tabs)' as Href);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to create your account.');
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

          <Text style={styles.brand}>
            Fast<Text style={styles.orange}> Store</Text>
          </Text>

          <Text style={styles.heading}>Create your account</Text>
          <Text style={styles.subtitle}>
            Join the marketplace and get started.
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

          <Text style={styles.label}>Full name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Your full name"
            placeholderTextColor={theme.colors.muted}
            autoCapitalize="words"
            style={styles.input}
          />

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
            placeholder="At least 8 characters"
            placeholderTextColor={theme.colors.muted}
            secureTextEntry
            style={styles.input}
          />

          <Text style={styles.label}>Choose your account type</Text>

          <View style={styles.roleContainer}>
            <Pressable
              onPress={() => setRole('buyer')}
              style={[
                styles.roleCard,
                role === 'buyer' && styles.roleSelected,
              ]}
            >
              <Text style={[
                styles.roleTitle,
                role === 'buyer' && styles.roleTitleSelected,
              ]}>
                Buyer
              </Text>
              <Text style={styles.roleDescription}>
                Browse products and contact sellers.
              </Text>
              {role === 'buyer' && (
                <Text style={styles.selectedText}>Selected</Text>
              )}
            </Pressable>

            <Pressable
              onPress={() => setRole('seller')}
              style={[
                styles.roleCard,
                role === 'seller' && styles.roleSelected,
              ]}
            >
              <Text style={[
                styles.roleTitle,
                role === 'seller' && styles.roleTitleSelected,
              ]}>
                Seller
              </Text>
              <Text style={styles.roleDescription}>
                Prepare to verify your identity and list products.
              </Text>
              {role === 'seller' && (
                <Text style={styles.selectedText}>Selected</Text>
              )}
            </Pressable>
          </View>

          <Text style={styles.disclaimer}>
            Seller accounts must complete identity verification and activate
            a subscription before publishing listings.
          </Text>

          <Pressable
            style={[styles.button, loading && styles.disabled]}
            onPress={handleRegister}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.buttonText}>Create account</Text>
            )}
          </Pressable>

          <View style={styles.bottom}>
            <Text style={styles.bottomText}>Already registered? </Text>
            <Pressable onPress={() => router.push('/(auth)/login')}>
              <Text style={styles.link}>Sign in</Text>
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
    maxWidth: 520,
    alignSelf: 'center',
    padding: 24,
    paddingTop: 18,
    paddingBottom: 45,
  },
  back: { color: theme.colors.orangeDark, fontSize: 12, fontWeight: '800' },
  brand: { fontSize: 26, fontWeight: '900', color: theme.colors.text, marginTop: 35 },
  orange: { color: theme.colors.orange },
  heading: { color: theme.colors.text, fontSize: 25, fontWeight: '900', marginTop: 24 },
  subtitle: { color: theme.colors.secondary, fontSize: 13, marginTop: 7, marginBottom: 20 },
  label: { color: theme.colors.text, fontSize: 12, fontWeight: '800', marginBottom: 8, marginTop: 16 },
  input: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 9,
    minHeight: 50,
    paddingHorizontal: 14,
    color: theme.colors.text,
    fontSize: 13,
  },
  roleContainer: { flexDirection: 'row', gap: 10, marginTop: 4 },
  roleCard: {
    flex: 1,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    minHeight: 125,
  },
  roleSelected: { borderColor: theme.colors.orange, backgroundColor: theme.colors.cream },
  roleTitle: { fontSize: 14, fontWeight: '900', color: theme.colors.text },
  roleTitleSelected: { color: theme.colors.orangeDark },
  roleDescription: { color: theme.colors.secondary, fontSize: 11, lineHeight: 17, marginTop: 8 },
  selectedText: { color: theme.colors.orangeDark, fontSize: 10, fontWeight: '900', marginTop: 9 },
  disclaimer: { color: theme.colors.secondary, fontSize: 10, lineHeight: 16, marginTop: 13 },
  button: {
    backgroundColor: theme.colors.orange,
    minHeight: 52,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 23,
  },
  disabled: { opacity: 0.65 },
  buttonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14 },
  bottom: { flexDirection: 'row', justifyContent: 'center', marginTop: 25, flexWrap: 'wrap' },
  bottomText: { color: theme.colors.secondary, fontSize: 12 },
  link: { color: theme.colors.orangeDark, fontSize: 12, fontWeight: '900' },
  errorBox: { backgroundColor: '#FCEBE8', padding: 12, borderRadius: 8, marginBottom: 8 },
  errorText: { color: theme.colors.danger, fontSize: 12, lineHeight: 18 },
  successBox: { backgroundColor: theme.colors.greenLight, padding: 12, borderRadius: 8, marginBottom: 8 },
  successText: { color: theme.colors.green, fontSize: 12, lineHeight: 18 },
});


