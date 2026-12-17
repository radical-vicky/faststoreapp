import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { theme } from '../../constants/theme';

export default function AuthCallbackScreen() {
  const params = useLocalSearchParams<{
    code?: string | string[];
    error?: string | string[];
    error_description?: string | string[];
    token_hash?: string | string[];
    type?: string | string[];
  }>();

  const [message, setMessage] = useState('Confirming your email address...');
  const [errorMessage, setErrorMessage] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const first = (value?: string | string[]) =>
      Array.isArray(value) ? value[0] : value;

    const completeConfirmation = async () => {
      try {
        const urlError = first(params.error);
        const urlDescription = first(params.error_description);

        if (urlError) {
          throw new Error(
            urlDescription || urlError.replace(/\+/g, ' '),
          );
        }

        const code = first(params.code);
        const tokenHash = first(params.token_hash);
        const otpType = first(params.type) || 'signup';

        if (code) {
          const { error } =
            await supabase.auth.exchangeCodeForSession(code);

          if (error) throw error;
        } else if (tokenHash) {
          const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: otpType as any,
          });

          if (error) throw error;
        } else {
          throw new Error(
            'The confirmation link is incomplete or has expired. Request a new confirmation email and try again.',
          );
        }

        setMessage('Your email has been confirmed. Opening Fast Store...');

        router.replace('/(tabs)' as Href);
      } catch (error: any) {
        console.error('Email confirmation failed:', error);
        setErrorMessage(
          error?.message || 'We could not confirm your email address.',
        );
      }
    };

    void completeConfirmation();
  }, [params]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.container}>
        {/* Brand */}
        <View style={styles.brandRow}>
          <View style={styles.logoBadge}>
            <Ionicons name="bag-handle" size={26} color={theme.colors.orangeDark} />
          </View>
          <Text style={styles.brand}>
            Fast<Text style={styles.orange}> Store</Text>
          </Text>
        </View>

        {/* State card */}
        <View style={styles.card}>
          {errorMessage ? (
            <>
              <View style={styles.iconWrapError}>
                <Ionicons name="close-circle" size={44} color={theme.colors.danger} />
              </View>

              <Text style={styles.heading}>Confirmation unsuccessful</Text>
              <Text style={styles.description}>{errorMessage}</Text>

              <Pressable
                style={styles.button}
                onPress={() => router.replace('/(auth)/login' as Href)}
              >
                <Text style={styles.buttonText}>Go to sign in</Text>
                <View style={styles.buttonArrow}>
                  <Ionicons name="arrow-forward" size={15} color={theme.colors.orangeDark} />
                </View>
              </Pressable>

              <View style={styles.helperRow}>
                <Ionicons name="information-circle-outline" size={13} color={theme.colors.muted} />
                <Text style={styles.helperText}>
                  You can request a new confirmation email from the sign-in screen.
                </Text>
              </View>
            </>
          ) : (
            <>
              <View style={styles.iconWrapLoading}>
                <ActivityIndicator size="large" color={theme.colors.orange} />
              </View>

              <Text style={styles.heading}>Confirming your email</Text>
              <Text style={styles.description}>{message}</Text>

              <View style={styles.progressDots}>
                <View style={[styles.progressDot, styles.progressDotActive]} />
                <View style={styles.progressDot} />
                <View style={styles.progressDot} />
              </View>
            </>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 28,
  },

  /* Brand */
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 24,
  },
  logoBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: theme.colors.orange,
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  brand: {
    fontSize: 24,
    fontWeight: '900',
    color: theme.colors.text,
    letterSpacing: -0.6,
  },
  orange: { color: theme.colors.orange },

  /* Card */
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    paddingHorizontal: 22,
    paddingVertical: 26,
    alignItems: 'center',
    ...theme.shadow.card,
  },

  /* Icon area */
  iconWrapError: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#FFEDEC',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  iconWrapLoading: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },

  heading: {
    fontSize: 18,
    fontWeight: '900',
    color: theme.colors.text,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  description: {
    fontSize: 13,
    lineHeight: 20,
    color: theme.colors.secondary,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 340,
  },

  /* Button */
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
    minHeight: 52,
    paddingHorizontal: 24,
    marginTop: 22,
    ...theme.shadow.card,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 13.5,
  },
  buttonArrow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Helper */
  helperRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 16,
    maxWidth: 300,
  },
  helperText: {
    flex: 1,
    color: theme.colors.muted,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'left',
  },

  /* Progress dots (loading state) */
  progressDots: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 20,
  },
  progressDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.elevatedHigh,
  },
  progressDotActive: {
    backgroundColor: theme.colors.orange,
    width: 20,
  },
});