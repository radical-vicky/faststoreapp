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
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { isSupabaseConfigured } from '../../lib/supabase';
import { theme } from '../../constants/theme';

const BRAND_ICON = require('../../../assets/images/splash-icon.png');

export default function LoginScreen() {
  const { signIn } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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

  const handleContinueWithPhone = () => {
    setError('Phone sign-in is coming soon. Create an account to continue.');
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
          {/* Brand mark — raw image, corners clipped */}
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

            <Text style={styles.heading}>Welcome Back</Text>
            <Text style={styles.subtitle}>Sign in to continue</Text>
          </View>

          {/* Error */}
          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color={theme.colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {/* Inputs */}
          <View style={styles.inputGroup}>
            <View style={styles.inputWrap}>
              <Ionicons name="mail-outline" size={18} color={theme.colors.muted} style={styles.inputIcon} />
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="Phone Number or Email"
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
                secureTextEntry={!showPassword}
                style={styles.input}
                returnKeyType="done"
                onSubmitEditing={handleLogin}
              />
              <Pressable
                onPress={() => setShowPassword((v) => !v)}
                style={styles.eyeButton}
                hitSlop={10}
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={18}
                  color={theme.colors.muted}
                />
              </Pressable>
            </View>
          </View>

          <Pressable
            style={[styles.loginButton, loading && styles.disabled]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.loginButtonText}>Login</Text>
            )}
          </Pressable>

          <Pressable
            style={styles.forgotButton}
            onPress={() => router.push('/(auth)/forgot-password')}
          >
            <Text style={styles.forgotText}>Forgot Password?</Text>
          </Pressable>

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>OR</Text>
            <View style={styles.dividerLine} />
          </View>

          <Pressable style={styles.phoneButton} onPress={handleContinueWithPhone}>
            <Ionicons name="call-outline" size={16} color={theme.colors.orangeDark} />
            <Text style={styles.phoneButtonText}>Continue with Phone</Text>
          </Pressable>

          <Pressable
            style={styles.createButton}
            onPress={() => router.push('/(auth)/register')}
          >
            <Text style={styles.createButtonText}>Create Account</Text>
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
    flexGrow: 1,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 32,
    justifyContent: 'center',
  },

  brandBlock: { alignItems: 'center', marginBottom: 26 },

  /* Raw image with corners clipped. If the PNG's corners are black,
     the borderRadius + overflow:hidden crops them out of view. */
  brandImageWrap: {
    width: 96,
    height: 96,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF', // fallback behind the image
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
  eyeButton: { padding: 4 },

  loginButton: {
    minHeight: 54,
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
    ...theme.shadow.card,
  },
  loginButtonText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '900',
  },
  disabled: { opacity: 0.65 },

  forgotButton: {
    alignSelf: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  forgotText: {
    color: theme.colors.orangeDark,
    fontSize: 12.5,
    fontWeight: '800',
  },

  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 14,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: theme.colors.hairline,
  },
  dividerText: {
    color: theme.colors.muted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    marginHorizontal: 12,
  },

  phoneButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 52,
    backgroundColor: theme.colors.surface,
    borderWidth: 1.5,
    borderColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
  },
  phoneButtonText: {
    color: theme.colors.orangeDark,
    fontSize: 13.5,
    fontWeight: '900',
  },

  createButton: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  createButtonText: {
    color: theme.colors.orangeDark,
    fontSize: 13.5,
    fontWeight: '900',
  },
});