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
  { title: 'Personal information', description: 'Manage your account details', icon: 'person-outline' as const, tint: '#E8F1FF', accent: '#2F6FED' },
  { title: 'M-Pesa receiving number', description: 'Set where buyers send your payments', icon: 'phone-portrait-outline' as const, tint: '#EAF7EF', accent: '#12A150' },
  { title: 'Seller verification', description: 'Verify your identity to sell', icon: 'shield-checkmark-outline' as const, tint: '#FFF1E6', accent: '#D95E00' },
  { title: 'Seller subscription', description: 'Manage your seller plan', icon: 'card-outline' as const, tint: '#EEF0FF', accent: '#4B4FD6' },
  { title: 'My Products', description: 'Manage your product listings', icon: 'pricetags-outline' as const, tint: '#FDECF3', accent: '#C2255C' },
  { title: 'Messages', description: 'Conversations with buyers and sellers', icon: 'chatbubbles-outline' as const, tint: '#E9F6FB', accent: '#0E7C99' },
  { title: 'Notifications', description: 'Manage your updates', icon: 'notifications-outline' as const, tint: '#FFF6E0', accent: '#B7791F' },
  { title: 'Settings', description: 'Security and app preferences', icon: 'settings-outline' as const, tint: '#F1F1F5', accent: '#5C5C66' },
  { title: 'Help and support', description: 'Get assistance with Fast Store', icon: 'help-buoy-outline' as const, tint: '#EAF7EF', accent: '#12A150' },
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
  const roleLabel = roleLoading ? 'CHECKING...' : `${String(role).toUpperCase()} ACCOUNT`;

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
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.kicker}>ACCOUNT</Text>
        <Text style={styles.title}>My account</Text>
        <Text style={styles.subtitle}>
          Manage your Fast Store account and seller services.
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Profile hero */}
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
                <Ionicons
                  name={isAdmin ? 'shield-checkmark' : role === 'seller' ? 'storefront' : 'person'}
                  size={10}
                  color={theme.colors.orangeDark}
                />
                <Text style={styles.roleText}>{roleLabel}</Text>
              </View>
            )}
          </View>
        </View>

        {!user ? (
          <View style={styles.authBox}>
            <View style={styles.authIconWrap}>
              <Ionicons name="lock-closed-outline" size={26} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.authTitle}>Access your account</Text>
            <Text style={styles.authDescription}>
              Sign in or create an account to manage your marketplace activity.
            </Text>

            <Pressable
              style={styles.primaryButton}
              onPress={() => router.push('/(auth)/login')}
            >
              <Text style={styles.primaryButtonText}>Sign in</Text>
              <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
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
                  <View style={styles.adminIconWrap}>
                    <Ionicons name="shield-half-outline" size={18} color={theme.colors.orangeDark} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.adminTitle}>Administration</Text>
                    <Text style={styles.adminDescription}>
                      Review seller applications and manage Fast Store.
                    </Text>
                  </View>
                </View>
                <Pressable
                  style={styles.adminButton}
                  onPress={() => router.push('/admin' as Href)}
                >
                  <Text style={styles.adminButtonText}>Open Admin Dashboard</Text>
                  <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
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
                  <View style={[styles.iconTile, { backgroundColor: item.tint }]}>
                    <Ionicons name={item.icon} size={19} color={item.accent} />
                  </View>

                  <View style={styles.optionDetails}>
                    <Text style={styles.optionTitle}>{item.title}</Text>
                    <Text style={styles.optionDescription} numberOfLines={1}>
                      {item.description}
                    </Text>
                  </View>

                  <Ionicons name="chevron-forward" size={18} color={theme.colors.textDim} />
                </Pressable>
              ))}

            <Pressable style={styles.signOutButton} onPress={handleSignOut}>
              <Ionicons name="log-out-outline" size={16} color={theme.colors.danger} />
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

  /* Header */
  header: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
    ...theme.shadow.card,
  },
  kicker: {
    color: theme.colors.orangeDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
    marginBottom: 2,
  },
  title: { fontSize: 26, fontWeight: '900', color: theme.colors.text, letterSpacing: -0.7 },
  subtitle: { color: theme.colors.secondary, fontSize: 12, marginTop: 4 },

  /* Layout */
  container: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 60,
    width: '100%',
    maxWidth: 900,
    alignSelf: 'center',
  },

  /* Profile hero */
  profileCard: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.xl,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    ...theme.shadow.card,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: theme.radius.circle,
    backgroundColor: theme.colors.orange,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: theme.colors.orange,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  avatarText: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  profileDetails: { marginLeft: 14, flex: 1 },
  name: { color: theme.colors.text, fontSize: 16, fontWeight: '900', letterSpacing: -0.2 },
  email: { color: theme.colors.secondary, fontSize: 11.5, marginTop: 4 },
  rolePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.orangeSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: theme.radius.pill,
    marginTop: 8,
  },
  roleText: { color: theme.colors.orangeDark, fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },

  /* Auth box */
  authBox: {
    padding: 22,
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.xl,
    alignItems: 'center',
    ...theme.shadow.card,
  },
  authIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  authTitle: { fontSize: 17, color: theme.colors.text, fontWeight: '900', textAlign: 'center' },
  authDescription: {
    fontSize: 12,
    color: theme.colors.secondary,
    lineHeight: 18,
    marginTop: 8,
    textAlign: 'center',
  },
  primaryButton: {
    backgroundColor: theme.colors.orange,
    paddingVertical: 13,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 20,
    borderRadius: theme.radius.pill,
    alignSelf: 'stretch',
    ...theme.shadow.card,
  },
  primaryButtonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13 },
  secondaryButton: {
    borderColor: theme.colors.orange,
    borderWidth: 1.5,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    borderRadius: theme.radius.pill,
    alignSelf: 'stretch',
  },
  secondaryButtonText: { color: theme.colors.orangeDark, fontWeight: '900', fontSize: 13 },

  /* Section */
  sectionTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: theme.colors.text,
    marginBottom: 12,
    marginTop: 4,
    letterSpacing: -0.2,
  },

  /* Options */
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.md,
    padding: 12,
    marginBottom: 10,
    ...theme.shadow.card,
  },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  optionDetails: { flex: 1 },
  optionTitle: { color: theme.colors.text, fontSize: 13.5, fontWeight: '800' },
  optionDescription: { color: theme.colors.secondary, fontSize: 11, marginTop: 3 },

  /* Sign out */
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderColor: theme.colors.danger,
    paddingVertical: 13,
    marginTop: 18,
    borderRadius: theme.radius.pill,
    backgroundColor: '#FFF5F5',
  },
  signOutText: { color: theme.colors.danger, fontSize: 13, fontWeight: '900' },

  /* Version */
  version: {
    textAlign: 'center',
    fontSize: 9,
    fontWeight: '800',
    color: theme.colors.muted,
    marginTop: 26,
    letterSpacing: 1,
  },

  /* Admin panel */
  adminPanel: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radius.lg,
    padding: 16,
    marginBottom: 20,
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.orange,
    ...theme.shadow.card,
  },
  adminHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  adminIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminTitle: { fontSize: 15, fontWeight: '900', color: theme.colors.text },
  adminDescription: { fontSize: 12, color: theme.colors.secondary, marginTop: 4, lineHeight: 17 },
  adminButton: {
    backgroundColor: theme.colors.orange,
    paddingVertical: 13,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 16,
    borderRadius: theme.radius.pill,
  },
  adminButtonText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13 },
});