import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Text,
  StyleSheet,
  View,
} from 'react-native';

import { router, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { theme } from '../../constants/theme';

const options = [
  { title: 'Personal information', description: 'Manage your account details', icon: 'person-outline' as const },
  { title: 'M-Pesa receiving number', description: 'Set where buyers send your payments', icon: 'phone-portrait-outline' as const },
  { title: 'Seller verification', description: 'Verify your identity to sell', icon: 'shield-checkmark-outline' as const },
  { title: 'Seller subscription', description: 'Manage your seller plan', icon: 'card-outline' as const },
  { title: 'My Products', description: 'Manage your product listings', icon: 'pricetags-outline' as const },
  { title: 'Messages', description: 'Conversations with buyers and sellers', icon: 'chatbubbles-outline' as const },
  { title: 'Notifications', description: 'Manage your updates', icon: 'notifications-outline' as const },
  { title: 'Settings', description: 'Security and app preferences', icon: 'settings-outline' as const },
  { title: 'Help and support', description: 'Get assistance with Fast Store', icon: 'help-buoy-outline' as const },
];

export default function ProfileScreen() {
  const { session, isLoading, signOut } = useAuth();
  const [databaseRole, setDatabaseRole] = useState<string | null>(null);
  const [roleLoading, setRoleLoading] = useState(false);

  const user = session?.user;
  const name =
    user?.user_metadata?.full_name ||
    user?.email?.split('@')[0] ||
    'Fast Store user';

  useEffect(() => {
    let active = true;

    const loadRole = async () => {
      if (!user) {
        setDatabaseRole(null);
        return;
      }

      setRoleLoading(true);

      const { data, error } = await supabase
        .from('profiles')
        .select('account_type')
        .eq('id', user.id)
        .maybeSingle();

      if (active) {
        if (error) {
          console.error('Profile role lookup failed:', error);
          setDatabaseRole(null);
        } else {
          setDatabaseRole(data?.account_type ?? 'buyer');
        }

        setRoleLoading(false);
      }
    };

    loadRole();

    return () => {
      active = false;
    };
  }, [user?.id]);

  const role = databaseRole || user?.user_metadata?.account_type || 'buyer';
  const isAdmin = databaseRole === 'admin';

  const handleSignOut = async () => {
    try {
      await signOut();
      router.replace('/(tabs)' as Href);
    } catch (error: any) {
      const message = error?.message || 'Unable to sign out.';
      if (Platform.OS === 'web') {
        window.alert(message);
      } else {
        Alert.alert('Fast Store', message);
      }
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loading}>
          <ActivityIndicator color={theme.colors.orange} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Header strip */}
      <View style={styles.header}>
        <Text style={styles.title}>My account</Text>
        <Text style={styles.subtitle}>
          Manage your Fast Store account and seller services.
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Profile hero card */}
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {user ? name.slice(0, 1).toUpperCase() : 'FS'}
            </Text>
          </View>

          <View style={styles.profileDetails}>
            <Text style={styles.name} numberOfLines={1}>
              {user ? name : 'Welcome to Fast Store'}
            </Text>
            <Text style={styles.email} numberOfLines={1}>
              {user ? user.email : 'Sign in to manage your account'}
            </Text>
            {user && (
              <View style={styles.rolePill}>
                <Text style={styles.roleText}>
                  {roleLoading ? 'CHECKING...' : `${String(role).toUpperCase()} ACCOUNT`}
                </Text>
              </View>
            )}
          </View>
        </View>

        {!user ? (
          <View style={styles.authBox}>
            <Text style={styles.authTitle}>Access your account</Text>
            <Text style={styles.authDescription}>
              Sign in or create an account to manage your marketplace activity.
            </Text>

            <Pressable
              style={styles.primaryButton}
              onPress={() => router.push('/(auth)/login')}
            >
              <Text style={styles.primaryButtonText}>Sign in</Text>
            </Pressable>

            <Pressable
              style={styles.secondaryButton}
              onPress={() => router.push('/(auth)/register')}
            >
              <Text style={styles.secondaryButtonText}>Create account</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {isAdmin && (
              <View style={styles.adminPanel}>
                <View style={styles.adminHeaderRow}>
                  <Ionicons name="shield-half-outline" size={18} color={theme.colors.orange} />
                  <Text style={styles.adminTitle}>Administration</Text>
                </View>
                <Text style={styles.adminDescription}>
                  Review seller applications and manage Fast Store.
                </Text>
                <Pressable
                  style={styles.adminButton}
                  onPress={() => router.push('/admin' as Href)}
                >
                  <Text style={styles.adminButtonText}>Open Admin Dashboard</Text>
                </Pressable>
              </View>
            )}

            <Text style={styles.sectionTitle}>Account services</Text>

            {options
              .filter((item) => item.title !== 'M-Pesa receiving number' || role === 'seller' || role === 'admin')
              .map((item) => (
                <Pressable
                  key={item.title}
                  style={styles.option}
                  onPress={() => {
                    if (item.title === 'Personal information') {
                      router.push('/account/personal-information' as Href);
                    } else if (item.title === 'M-Pesa receiving number') {
                      router.push('/account/mpesa-payment' as Href);
                    } else if (item.title === 'Seller verification') {
                      router.push('/seller/verification' as Href);
                    } else if (item.title === 'Seller subscription') {
                      router.push('/seller/subscription' as Href);
                    } else if (item.title === 'My Products') {
                      router.push('/seller/products' as Href);
                    } else if (item.title === 'Messages') {
                      router.push('/messages' as Href);
                    } else if (item.title === 'Notifications') {
                      router.push('/account/notifications' as Href);
                    } else if (item.title === 'Settings') {
                      router.push('/account/settings' as Href);
                    } else if (item.title === 'Help and support') {
                      router.push('/account/support' as Href);
                    }
                  }}
                >
                  <View style={styles.iconTile}>
                    <Ionicons name={item.icon} size={18} color={theme.colors.orange} />
                  </View>

                  <View style={styles.optionDetails}>
                    <Text style={styles.optionTitle}>{item.title}</Text>
                    <Text style={styles.optionDescription} numberOfLines={1}>
                      {item.description}
                    </Text>
                  </View>

                  <Ionicons name="chevron-forward" size={18} color={theme.colors.muted} />
                </Pressable>
              ))}

            <Pressable style={styles.signOutButton} onPress={handleSignOut}>
              <Text style={styles.signOutText}>Sign out</Text>
            </Pressable>
          </>
        )}

        <Text style={styles.version}>FAST STORE · VERSION 1.0.0</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  title: { fontSize: 24, fontWeight: '900', color: theme.colors.text, letterSpacing: -0.6 },
  subtitle: { color: theme.colors.secondary, fontSize: 12, marginTop: 4 },
  container: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 60,
    width: '100%',
    maxWidth: 900,
    alignSelf: 'center',
  },
  profileCard: {
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.hairline,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    ...theme.shadow.card,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: theme.radius.circle,
    backgroundColor: theme.colors.orange,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  profileDetails: { marginLeft: 14, flex: 1 },
  name: { color: theme.colors.text, fontSize: 15, fontWeight: '900' },
  email: { color: theme.colors.secondary, fontSize: 11, marginTop: 4 },
  rolePill: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.orangeSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
    marginTop: 7,
  },
  roleText: { color: theme.colors.orangeDark, fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
  authBox: {
    padding: 18,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.hairline,
    ...theme.shadow.card,
  },
  authTitle: { fontSize: 16, color: theme.colors.text, fontWeight: '900' },
  authDescription: { fontSize: 12, color: theme.colors.secondary, lineHeight: 18, marginTop: 8 },
  primaryButton: {
    backgroundColor: theme.colors.orange,
    padding: 14,
    alignItems: 'center',
    marginTop: 18,
    borderRadius: theme.radius.md,
  },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13 },
  secondaryButton: {
    borderColor: theme.colors.orange,
    borderWidth: 1,
    padding: 13,
    alignItems: 'center',
    marginTop: 10,
    borderRadius: theme.radius.md,
  },
  secondaryButtonText: { color: theme.colors.orange, fontWeight: '900', fontSize: 13 },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: theme.colors.text,
    marginBottom: 12,
    marginTop: 4,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.hairline,
    padding: 12,
    marginBottom: 9,
    ...theme.shadow.card,
  },
  iconTile: {
    width: 40,
    height: 40,
    backgroundColor: theme.colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  optionDetails: { flex: 1 },
  optionTitle: { color: theme.colors.text, fontSize: 13, fontWeight: '800' },
  optionDescription: { color: theme.colors.secondary, fontSize: 11, marginTop: 3 },
  signOutButton: {
    borderWidth: 1,
    borderColor: theme.colors.danger,
    padding: 14,
    alignItems: 'center',
    marginTop: 18,
    borderRadius: theme.radius.md,
  },
  signOutText: { color: theme.colors.danger, fontSize: 13, fontWeight: '900' },
  version: {
    textAlign: 'center',
    fontSize: 9,
    fontWeight: '800',
    color: theme.colors.muted,
    marginTop: 26,
    letterSpacing: 1,
  },
  adminPanel: {
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.orange,
    padding: 16,
    marginBottom: 20,
    ...theme.shadow.card,
  },
  adminHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  adminTitle: { fontSize: 15, fontWeight: '900', color: theme.colors.text },
  adminDescription: { fontSize: 12, color: theme.colors.secondary, marginTop: 6, lineHeight: 18 },
  adminButton: {
    backgroundColor: theme.colors.orange,
    padding: 13,
    alignItems: 'center',
    marginTop: 14,
    borderRadius: theme.radius.md,
  },
  adminButtonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13 },
});