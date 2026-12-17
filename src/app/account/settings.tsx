import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { theme } from '../../constants/theme';

const PREF_KEY = 'fast-store-preferences-v1';

function notify(title: string, body: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${body}`);
  else Alert.alert(title, body);
}

export default function SettingsScreen() {
  const { session } = useAuth();
  const [updates, setUpdates] = useState(true);
  const [messageAlerts, setMessageAlerts] = useState(true);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(PREF_KEY).then(raw => {
      if (!alive) return;
      if (raw) {
        try {
          const p = JSON.parse(raw);
          setUpdates(p.updates !== false);
          setMessageAlerts(p.messageAlerts !== false);
        } catch {}
      }
      setLoading(false);
    }).catch(() => setLoading(false));
    return () => { alive = false; };
  }, []);

  async function savePreferences(nextUpdates = updates, nextMessages = messageAlerts) {
    setUpdates(nextUpdates);
    setMessageAlerts(nextMessages);
    try {
      await AsyncStorage.setItem(PREF_KEY, JSON.stringify({
        updates: nextUpdates,
        messageAlerts: nextMessages,
      }));
    } catch (error: any) {
      notify('Settings not saved', error.message || 'Please try again.');
    }
  }

  async function changePassword() {
    if (!session?.user) return;
    if (password.length < 8) { notify('Password too short', 'Use at least 8 characters.'); return; }
    if (password !== confirm) { notify('Passwords do not match', 'Enter the same new password twice.'); return; }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) notify('Unable to change password', error.message);
    else {
      setPassword('');
      setConfirm('');
      notify('Password updated', 'Your sign-in password has been changed.');
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center} edges={['top']}>
        <ActivityIndicator size="large" color={theme.colors.orange} />
        <Text style={styles.loadingText}>Loading settings...</Text>
      </SafeAreaView>
    );
  }

  const passwordStrength = password.length === 0
    ? 0
    : password.length < 8
      ? 1
      : password.length < 12
        ? 2
        : 3;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace('/(tabs)/profile' as Href)
          }
          style={styles.backButton}
          accessibilityLabel="Back to My account"
        >
          <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
          <Text style={styles.back}>My account</Text>
        </Pressable>
        <Text style={styles.kicker}>ACCOUNT</Text>
        <Text style={styles.title}>Settings</Text>
        <Text style={styles.subtitle}>
          Manage your account security and app preferences.
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Device notifications card */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionIconChip}>
              <Ionicons name="notifications-outline" size={15} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.sectionTitle}>Notifications on this device</Text>
          </View>

          <View style={styles.settingRow}>
            <View style={styles.settingIconWrap}>
              <Ionicons name="megaphone-outline" size={16} color={theme.colors.orangeDark} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.label}>Account updates</Text>
              <Text style={styles.hint}>Product reviews and subscription updates</Text>
            </View>
            <Switch
              value={updates}
              onValueChange={v => savePreferences(v, messageAlerts)}
              trackColor={{ false: theme.colors.border, true: theme.colors.orange }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.settingDivider} />

          <View style={styles.settingRow}>
            <View style={styles.settingIconWrap}>
              <Ionicons name="chatbubbles-outline" size={16} color={theme.colors.orangeDark} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.label}>Message alerts</Text>
              <Text style={styles.hint}>Alerts when buyers or sellers message you</Text>
            </View>
            <Switch
              value={messageAlerts}
              onValueChange={v => savePreferences(updates, v)}
              trackColor={{ false: theme.colors.border, true: theme.colors.orange }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={styles.notePanel}>
            <Ionicons name="information-circle-outline" size={15} color={theme.colors.orangeDark} />
            <Text style={styles.note}>
              These preferences are stored on this device. Your notification history remains available in Notifications.
            </Text>
          </View>
        </View>

        {/* Password card */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionIconChip}>
              <Ionicons name="lock-closed-outline" size={15} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.sectionTitle}>Change password</Text>
          </View>

          <Text style={styles.label}>New password</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            style={styles.input}
            placeholder="At least 8 characters"
            placeholderTextColor={theme.colors.muted}
          />

          {password.length > 0 && (
            <View style={styles.strengthRow}>
              {[0, 1, 2].map(i => (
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

          <Text style={styles.label}>Confirm new password</Text>
          <TextInput
            value={confirm}
            onChangeText={setConfirm}
            secureTextEntry
            autoCapitalize="none"
            style={styles.input}
            placeholder="Enter password again"
            placeholderTextColor={theme.colors.muted}
          />

          {confirm.length > 0 && (
            <View style={styles.matchRow}>
              <Ionicons
                name={confirm === password ? 'checkmark-circle' : 'close-circle'}
                size={13}
                color={confirm === password ? theme.colors.green : theme.colors.danger}
              />
              <Text
                style={[
                  styles.matchText,
                  { color: confirm === password ? theme.colors.green : theme.colors.danger },
                ]}
              >
                {confirm === password ? 'Passwords match' : 'Passwords do not match'}
              </Text>
            </View>
          )}

          <Pressable
            disabled={saving}
            onPress={changePassword}
            style={[styles.primary, saving && { opacity: 0.6 }]}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="key-outline" size={16} color="#FFFFFF" />
                <Text style={styles.primaryText}>Update password</Text>
              </>
            )}
          </Pressable>

          <View style={styles.securityNoteWrap}>
            <Ionicons name="shield-checkmark-outline" size={14} color={theme.colors.green} />
            <Text style={styles.securityNote}>
              Your password is updated securely through Supabase Authentication. Fast Store does not store your password in the profile table.
            </Text>
          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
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
    color: theme.colors.secondary,
    marginTop: 4,
    lineHeight: 17,
  },

  container: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 45,
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },

  /* Section card */
  sectionCard: {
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
    marginBottom: 10,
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

  /* Settings rows */
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 10,
  },
  settingIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingDivider: {
    height: 1,
    backgroundColor: theme.colors.hairline,
  },
  copy: { flex: 1, paddingRight: 6 },
  label: {
    fontSize: 12.5,
    fontWeight: '800',
    color: theme.colors.text,
    marginBottom: 3,
  },
  hint: {
    fontSize: 11,
    color: theme.colors.secondary,
    lineHeight: 16,
  },

  /* Note panel */
  notePanel: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 8,
    padding: 12,
    backgroundColor: theme.colors.orangeSoft,
    borderRadius: theme.radius.md,
  },
  note: {
    flex: 1,
    fontSize: 11,
    color: theme.colors.secondary,
    lineHeight: 16,
  },

  /* Inputs */
  input: {
    minHeight: 52,
    borderRadius: theme.radius.lg,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.elevatedHigh,
    color: theme.colors.text,
    fontSize: 14,
    marginBottom: 12,
  },

  /* Password strength */
  strengthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: -4,
    marginBottom: 14,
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
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: -4,
    marginBottom: 12,
  },
  matchText: {
    fontSize: 11,
    fontWeight: '700',
  },

  /* Primary CTA */
  primary: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
    marginTop: 6,
    ...theme.shadow.card,
  },
  primaryText: {
    fontSize: 13.5,
    fontWeight: '900',
    color: '#FFFFFF',
  },

  /* Security note */
  securityNoteWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 12,
    padding: 12,
    backgroundColor: theme.colors.greenLight,
    borderRadius: theme.radius.md,
  },
  securityNote: {
    flex: 1,
    fontSize: 11,
    color: theme.colors.secondary,
    lineHeight: 16,
  },
});