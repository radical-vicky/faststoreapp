import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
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

const BRAND_ICON = require('../../../assets/images/splash-icon.png');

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
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Top row */}
          <View style={styles.topRow}>
            <Pressable
              onPress={() =>
                router.canGoBack()
                  ? router.back()
                  : router.replace('/(auth)/login' as any)
              }
              style={styles.backLink}
              accessibilityLabel="Back to sign in"
            >
              <Ionicons name="chevron-back" size={16} color={theme.colors.orangeDark} />
              <Text style={styles.back}>Back to sign in</Text>
            </Pressable>
          </View>

          {/* Hero */}
          <View style={styles.hero}>
            <View style={styles.heroDeco} />
            <View style={styles.heroDeco2} />

            <View style={styles.brandImageWrap}>
              <Image
                source={BRAND_ICON}
                style={styles.brandImage}
                resizeMode="cover"
              />
            </View>

            <Text style={styles.brand}>
              Fast<Text style={styles.orange}> Store</Text>
            </Text>
            <Text style={styles.heading}>Reset your password</Text>
            <Text style={styles.subtitle}>
              Enter your account email address to request a password reset link.
            </Text>
          </View>

          {/* Error */}
          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color={theme.colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {/* Success */}
          {success ? (
            <View style={styles.successBox}>
              <Ionicons name="checkmark-circle" size={16} color={theme.colors.green} />
              <Text style={styles.successText}>{success}</Text>
            </View>
          ) : null}

          {/* Form card */}
          <View style={styles.formCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionIconChip}>
                <Ionicons name="mail-outline" size={15} color={theme.colors.orangeDark} />
              </View>
              <Text style={styles.sectionTitle}>Account email</Text>
            </View>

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

            <View style={styles.helperRow}>
              <Ionicons name="information-circle-outline" size={13} color={theme.colors.muted} />
              <Text style={styles.helperText}>
                For security, we do not confirm whether an account exists. If it does, you will receive an email.
              </Text>
            </View>
          </View>

          {/* CTA */}
          <Pressable
            style={[styles.button, loading && styles.disabled]}
            onPress={handleReset}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Text style={styles.buttonText}>Send reset link</Text>
                <View style={styles.buttonArrow}>
                  <Ionicons name="arrow-forward" size={15} color={theme.colors.orangeDark} />
                </View>
              </>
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

  container: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 45,
    flexGrow: 1,
    justifyContent: 'center',
  },

  /* Top row */
  topRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    marginBottom: 12,
  },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  back: {
    color: theme.colors.orangeDark,
    fontSize: 12.5,
    fontWeight: '800',
  },

  /* Hero */
  hero: {
    alignItems: 'center',
    backgroundColor: theme.colors.orangeSoft,
    borderRadius: theme.radius.xl,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 22,
    marginBottom: 18,
    overflow: 'hidden',
    position: 'relative',
  },
  heroDeco: {
    position: 'absolute',
    top: -50,
    right: -50,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(255,122,26,0.10)',
  },
  heroDeco2: {
    position: 'absolute',
    bottom: -60,
    left: -30,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(255,122,26,0.07)',
  },
  brandImageWrap: {
    width: 84,
    height: 84,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#3A2415',
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 7 },
    elevation: 5,
  },
  brandImage: {
    width: '100%',
    height: '100%',
  },
  brand: {
    fontSize: 24,
    fontWeight: '900',
    color: theme.colors.text,
    marginTop: 14,
    letterSpacing: -0.6,
  },
  orange: { color: theme.colors.orange },
  heading: {
    color: theme.colors.text,
    fontSize: 19,
    fontWeight: '900',
    marginTop: 12,
    letterSpacing: -0.4,
  },
  subtitle: {
    color: theme.colors.secondary,
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 6,
    textAlign: 'center',
  },

  /* Banners */
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FFEDEC',
    padding: 12,
    borderRadius: theme.radius.md,
    marginBottom: 14,
  },
  errorText: {
    flex: 1,
    color: theme.colors.danger,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: theme.colors.greenLight,
    padding: 12,
    borderRadius: theme.radius.md,
    marginBottom: 14,
  },
  successText: {
    flex: 1,
    color: theme.colors.green,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },

  /* Form card */
  formCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: 16,
    ...theme.shadow.card,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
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

  label: {
    color: theme.colors.text,
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 8,
    marginTop: 14,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    backgroundColor: theme.colors.elevatedHigh,
    borderRadius: theme.radius.lg,
    minHeight: 54,
    paddingHorizontal: 16,
    color: theme.colors.text,
    fontSize: 14,
  },

  helperRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 12,
  },
  helperText: {
    flex: 1,
    color: theme.colors.muted,
    fontSize: 11,
    lineHeight: 16,
  },

  /* CTA */
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: theme.colors.orange,
    minHeight: 54,
    borderRadius: theme.radius.pill,
    marginTop: 20,
    paddingHorizontal: 20,
    ...theme.shadow.card,
  },
  disabled: { opacity: 0.65 },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 14,
  },
  buttonArrow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});