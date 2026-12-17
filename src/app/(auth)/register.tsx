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

import { router, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth, type AccountRole } from '../../lib/auth-context';
import { isSupabaseConfigured } from '../../lib/supabase';
import { theme } from '../../constants/theme';

const BRAND_ICON = require('../../../assets/images/splash-icon.png');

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

  const passwordStrength =
    password.length === 0
      ? 0
      : password.length < 8
        ? 1
        : password.length < 12
          ? 2
          : 3;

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
          {/* Top row — Continue browsing */}
          <View style={styles.topRow}>
            <Pressable
              onPress={() => router.replace('/(tabs)' as Href)}
              style={styles.guestLink}
              accessibilityLabel="Continue browsing as a guest"
            >
              <Ionicons name="arrow-back" size={14} color={theme.colors.orangeDark} />
              <Text style={styles.back}>Continue browsing</Text>
            </Pressable>
          </View>

          {/* Brand block — same as Login */}
          <View style={styles.brandBlock}>
            <View style={styles.brandImageWrap}>
              <Image
                source={BRAND_ICON}
                style={styles.brandImage}
                resizeMode="cover"
              />
            </View>

            <Text style={styles.brand}>
              Fast<Text style={styles.brandOrange}> Store</Text>
            </Text>

            <Text style={styles.heading}>Create Account</Text>
            <Text style={styles.subtitle}>Join our growing community</Text>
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

          {/* Inputs — same style as Login's inputWrap */}
          <View style={styles.inputGroup}>
            <View style={styles.inputWrap}>
              <Ionicons name="person-outline" size={18} color={theme.colors.muted} style={styles.inputIcon} />
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Full Name"
                placeholderTextColor={theme.colors.muted}
                autoCapitalize="words"
                style={styles.input}
                returnKeyType="next"
              />
            </View>

            <View style={styles.inputWrap}>
              <Ionicons name="mail-outline" size={18} color={theme.colors.muted} style={styles.inputIcon} />
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="Email Address"
                placeholderTextColor={theme.colors.muted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
                returnKeyType="next"
              />
            </View>

            <View style={styles.inputWrap}>
              <Ionicons name="lock-closed-outline" size={18} color={theme.colors.muted} style={styles.inputIcon} />
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Password"
                placeholderTextColor={theme.colors.muted}
                secureTextEntry
                style={styles.input}
                returnKeyType="done"
                onSubmitEditing={handleRegister}
              />
            </View>

            {password.length > 0 && (
              <View style={styles.strengthRow}>
                {[0, 1, 2].map((i) => (
                  <View
                    key={i}
                    style={[
                      styles.strengthBar,
                      i < passwordStrength && {
                        backgroundColor:
                          passwordStrength === 1
                            ? theme.colors.danger
                            : passwordStrength === 2
                              ? theme.colors.star
                              : theme.colors.green,
                      },
                    ]}
                  />
                ))}
                <Text style={styles.strengthText}>
                  {passwordStrength === 1
                    ? 'Too short'
                    : passwordStrength === 2
                      ? 'Good'
                      : 'Strong'}
                </Text>
              </View>
            )}
          </View>

          {/* Account type — reference asks for a choice */}
          <Text style={styles.roleLabel}>Choose your account type</Text>
          <View style={styles.roleContainer}>
            <Pressable
              onPress={() => setRole('buyer')}
              style={[styles.roleCard, role === 'buyer' && styles.roleSelected]}
            >
              <View style={styles.roleHeaderRow}>
                <View
                  style={[
                    styles.roleIconChip,
                    role === 'buyer' && styles.roleIconChipSelected,
                  ]}
                >
                  <Ionicons
                    name="cart-outline"
                    size={18}
                    color={role === 'buyer' ? theme.colors.orangeDark : theme.colors.secondary}
                  />
                </View>
                {role === 'buyer' && (
                  <View style={styles.selectedBadge}>
                    <Ionicons name="checkmark-circle" size={12} color={theme.colors.orangeDark} />
                    <Text style={styles.selectedText}>Selected</Text>
                  </View>
                )}
              </View>

              <Text style={[styles.roleTitle, role === 'buyer' && styles.roleTitleSelected]}>
                Buyer
              </Text>
              <Text style={styles.roleDescription}>
                Browse products and contact sellers.
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setRole('seller')}
              style={[styles.roleCard, role === 'seller' && styles.roleSelected]}
            >
              <View style={styles.roleHeaderRow}>
                <View
                  style={[
                    styles.roleIconChip,
                    role === 'seller' && styles.roleIconChipSelected,
                  ]}
                >
                  <Ionicons
                    name="storefront-outline"
                    size={18}
                    color={role === 'seller' ? theme.colors.orangeDark : theme.colors.secondary}
                  />
                </View>
                {role === 'seller' && (
                  <View style={styles.selectedBadge}>
                    <Ionicons name="checkmark-circle" size={12} color={theme.colors.orangeDark} />
                    <Text style={styles.selectedText}>Selected</Text>
                  </View>
                )}
              </View>

              <Text style={[styles.roleTitle, role === 'seller' && styles.roleTitleSelected]}>
                Seller
              </Text>
              <Text style={styles.roleDescription}>
                Prepare to verify your identity and list products.
              </Text>
            </Pressable>
          </View>

          <View style={styles.disclaimerPanel}>
            <Ionicons name="information-circle-outline" size={14} color={theme.colors.orangeDark} />
            <Text style={styles.disclaimer}>
              Seller accounts must complete identity verification and activate a subscription before publishing listings.
            </Text>
          </View>

          {/* Sign Up CTA — same pill shape as Login's Login button */}
          <Pressable
            style={[styles.signUpButton, loading && styles.disabled]}
            onPress={handleRegister}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.signUpButtonText}>Sign Up</Text>
            )}
          </Pressable>

          {/* Bottom — Already have an account? Login */}
          <View style={styles.bottom}>
            <Text style={styles.bottomText}>Already have an account? </Text>
            <Pressable onPress={() => router.push('/(auth)/login')}>
              <Text style={styles.link}>Login</Text>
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
    flexGrow: 1,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 32,
    justifyContent: 'center',
  },

  /* Top row */
  topRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: 6,
  },
  guestLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  back: {
    color: theme.colors.orangeDark,
    fontSize: 12,
    fontWeight: '800',
  },

  /* Brand block — identical structure to Login */
  brandBlock: { alignItems: 'center', marginBottom: 22 },
  brandImageWrap: {
    width: 96,
    height: 96,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#3A2415',
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  brandImage: {
    width: '100%',
    height: '100%',
  },
  brand: {
    fontSize: 26,
    fontWeight: '900',
    color: theme.colors.text,
    marginTop: 14,
    letterSpacing: -0.6,
  },
  brandOrange: { color: theme.colors.orange },
  heading: {
    fontSize: 22,
    fontWeight: '900',
    color: theme.colors.text,
    marginTop: 12,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13,
    color: theme.colors.secondary,
    marginTop: 4,
  },

  /* Error / success */
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#FFEDEC',
    padding: 12,
    borderRadius: theme.radius.md,
    marginBottom: 12,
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
    marginBottom: 12,
  },
  successText: {
    flex: 1,
    color: theme.colors.green,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
  },

  /* Inputs — same visual as Login */
  inputGroup: { gap: 12 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    paddingHorizontal: 14,
    minHeight: 54,
    borderWidth: 1,
    borderColor: theme.colors.hairline,
  },
  inputIcon: { marginRight: 10 },
  input: {
    flex: 1,
    color: theme.colors.text,
    fontSize: 14.5,
    paddingVertical: 12,
  },

  /* Password strength */
  strengthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  strengthBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.elevatedHigh,
  },
  strengthText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: theme.colors.secondary,
    marginLeft: 6,
  },

  /* Role selection */
  roleLabel: {
    color: theme.colors.text,
    fontSize: 11,
    fontWeight: '800',
    marginTop: 18,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  roleContainer: { flexDirection: 'row', gap: 10 },
  roleCard: {
    flex: 1,
    padding: 12,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.hairline,
    minHeight: 150,
  },
  roleSelected: {
    backgroundColor: theme.colors.orangeTint,
    borderWidth: 1.5,
    borderColor: theme.colors.orange,
  },
  roleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  roleIconChip: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: theme.colors.elevatedHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleIconChipSelected: {
    backgroundColor: theme.colors.orangeSoft,
  },
  selectedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  selectedText: {
    color: theme.colors.orangeDark,
    fontSize: 9.5,
    fontWeight: '900',
  },
  roleTitle: { fontSize: 14, fontWeight: '900', color: theme.colors.text },
  roleTitleSelected: { color: theme.colors.orangeDark },
  roleDescription: {
    color: theme.colors.secondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },

  /* Disclaimer */
  disclaimerPanel: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 12,
    padding: 12,
    backgroundColor: theme.colors.orangeSoft,
    borderRadius: theme.radius.md,
  },
  disclaimer: {
    flex: 1,
    color: theme.colors.secondary,
    fontSize: 10.5,
    lineHeight: 16,
  },

  /* Sign Up CTA */
  signUpButton: {
    minHeight: 54,
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
    ...theme.shadow.card,
  },
  signUpButtonText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '900',
  },
  disabled: { opacity: 0.65 },

  /* Bottom */
  bottom: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 22,
    flexWrap: 'wrap',
  },
  bottomText: {
    color: theme.colors.secondary,
    fontSize: 12.5,
  },
  link: {
    color: theme.colors.orangeDark,
    fontSize: 12.5,
    fontWeight: '900',
  },
});