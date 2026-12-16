import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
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
    <View style={styles.container}>
      <Text style={styles.brand}>
        Fast<Text style={styles.orange}> Store</Text>
      </Text>

      {errorMessage ? (
        <>
          <Text style={styles.heading}>Confirmation unsuccessful</Text>
          <Text style={styles.description}>{errorMessage}</Text>

          <Pressable
            style={styles.button}
            onPress={() => router.replace('/(auth)/login' as Href)}
          >
            <Text style={styles.buttonText}>Go to sign in</Text>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator
            size="large"
            color={theme.colors.orange}
          />
          <Text style={styles.heading}>Confirming your email</Text>
          <Text style={styles.description}>{message}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  brand: {
    fontSize: 30,
    fontWeight: '900',
    color: theme.colors.text,
    marginBottom: 35,
  },
  orange: {
    color: theme.colors.orange,
  },
  heading: {
    fontSize: 21,
    fontWeight: '900',
    color: theme.colors.text,
    textAlign: 'center',
    marginTop: 22,
  },
  description: {
    fontSize: 14,
    lineHeight: 22,
    color: theme.colors.secondary,
    textAlign: 'center',
    marginTop: 12,
    maxWidth: 420,
  },
  button: {
    backgroundColor: theme.colors.orange,
    borderRadius: 9,
    minHeight: 50,
    paddingHorizontal: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 25,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
});