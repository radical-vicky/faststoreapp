import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { uploadToCloudinary } from '../../lib/cloudinary';
import { theme } from '../../constants/theme';

function notify(title: string, body: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${body}`);
  else Alert.alert(title, body);
}

export default function PersonalInformationScreen() {
  const { session } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [avatar, setAvatar] = useState('');
  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    async function load() {
      if (!session?.user?.id) {
        setLoading(false);
        return;
      }
      const { data, error } = await supabase.from('profiles')
        .select('full_name,phone,avatar_url')
        .eq('id', session.user.id)
        .maybeSingle();

      if (!alive) return;
      if (error) notify('Unable to load profile', error.message);
      else {
        setName(data?.full_name || session.user.user_metadata?.full_name || '');
        setPhone(data?.phone || '');
        setAvatar(data?.avatar_url || '');
      }
      setLoading(false);
    }
    void load();
    return () => { alive = false; };
  }, [session?.user?.id]);

  async function choosePhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      notify('Permission required', 'Allow photo access to choose a profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]) setAsset(result.assets[0]);
  }

  async function save() {
    if (!session?.user?.id) {
      notify('Sign in required', 'Please sign in again before saving your information.');
      return;
    }

    const cleanName = name.trim();
    const cleanPhone = phone.trim();

    if (cleanName.length < 2) {
      notify('Name required', 'Enter your full name.');
      return;
    }

    setSaving(true);

    try {
      let avatarUrl = avatar;

      if (asset) {
        const uploaded = await uploadToCloudinary(asset);
        avatarUrl = uploaded.url;
      }

      const { data, error } = await supabase
        .from('profiles')
        .update({
          full_name: cleanName,
          phone: cleanPhone || null,
          avatar_url: avatarUrl || null,
        })
        .eq('id', session.user.id)
        .select('full_name,phone,avatar_url')
        .single();

      if (error) throw error;

      if (!data) {
        throw new Error('Your profile was not updated. Please try again.');
      }

      setName(data.full_name || cleanName);
      setPhone(data.phone || '');
      setAvatar(data.avatar_url || '');
      setAsset(null);

      const { error: metadataError } = await supabase.auth.updateUser({
        data: { full_name: cleanName },
      });

      if (metadataError) {
        console.warn('Auth profile metadata sync failed:', metadataError.message);
      }

      notify(
        'Saved successfully',
        'Your full name, phone number and profile information have been saved.'
      );
    } catch (error: any) {
      notify(
        'Unable to save profile',
        error?.message || 'Please try again.'
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center} edges={['top']}>
        <ActivityIndicator size="large" color={theme.colors.orange} />
        <Text style={styles.loadingText}>Loading your profile...</Text>
      </SafeAreaView>
    );
  }

  const hasPhoto = !!(asset?.uri || avatar);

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
        <Text style={styles.title}>Personal information</Text>
        <Text style={styles.subtitle}>
          Update the details shown on your Fast Store account.
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Avatar card */}
        <View style={styles.avatarCard}>
          <Pressable onPress={choosePhoto} style={styles.avatarArea}>
            <View style={styles.avatarWrap}>
              {hasPhoto ? (
                <Image
                  source={{ uri: asset?.uri || avatar }}
                  style={styles.avatar}
                  contentFit="cover"
                  transition={200}
                />
              ) : (
                <View style={styles.avatarPlaceholder}>
                  <Text style={styles.initial}>
                    {name.slice(0, 1).toUpperCase() || 'F'}
                  </Text>
                </View>
              )}
              <View style={styles.cameraBadge}>
                <Ionicons name="camera" size={14} color="#FFFFFF" />
              </View>
            </View>
            <Text style={styles.photoLink}>Change profile photo</Text>
          </Pressable>
        </View>

        {/* Details card */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionIconChip}>
              <Ionicons name="person-outline" size={15} color={theme.colors.orangeDark} />
            </View>
            <Text style={styles.sectionTitle}>Account details</Text>
          </View>

          <Text style={styles.label}>Full name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            style={styles.input}
            placeholder="Your full name"
            placeholderTextColor={theme.colors.muted}
          />

          <Text style={styles.label}>Email address</Text>
          <View style={styles.readonlyRow}>
            <TextInput
              value={session?.user?.email || ''}
              editable={false}
              style={[styles.input, styles.readonly]}
            />
            <View style={styles.lockBadge}>
              <Ionicons name="lock-closed" size={12} color={theme.colors.muted} />
            </View>
          </View>
          <Text style={styles.hint}>
            Your sign-in email cannot be changed here.
          </Text>

          <Text style={styles.label}>Phone number</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            style={styles.input}
            placeholder="e.g. 07XXXXXXXX"
            keyboardType="phone-pad"
            placeholderTextColor={theme.colors.muted}
          />
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Sticky bottom CTA */}
      <View style={styles.bottomBar}>
        <Pressable
          disabled={saving}
          onPress={save}
          style={[styles.primary, saving && styles.primaryDisabled]}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Ionicons name="checkmark-circle-outline" size={17} color="#FFFFFF" />
              <Text style={styles.primaryText}>Save changes</Text>
            </>
          )}
        </Pressable>
      </View>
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
    paddingBottom: 30,
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },

  /* Avatar card */
  avatarCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: 20,
    marginBottom: 16,
    alignItems: 'center',
    ...theme.shadow.card,
  },
  avatarArea: { alignItems: 'center' },
  avatarWrap: { position: 'relative' },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.orangeSoft,
  },
  avatarPlaceholder: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    fontSize: 34,
    fontWeight: '900',
    color: theme.colors.orangeDark,
  },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: theme.colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: theme.colors.surface,
    shadowColor: theme.colors.orange,
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  photoLink: {
    fontSize: 12.5,
    fontWeight: '800',
    color: theme.colors.orangeDark,
    marginTop: 12,
  },

  /* Section card */
  sectionCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: 16,
    ...theme.shadow.card,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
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

  /* Fields */
  label: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.text,
    marginTop: 14,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    minHeight: 52,
    borderRadius: theme.radius.lg,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.elevatedHigh,
    color: theme.colors.text,
    fontSize: 14,
  },
  readonlyRow: { position: 'relative' },
  readonly: {
    backgroundColor: theme.colors.background,
    color: theme.colors.secondary,
    paddingRight: 40,
  },
  lockBadge: {
    position: 'absolute',
    right: 14,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  hint: {
    fontSize: 10.5,
    color: theme.colors.secondary,
    marginTop: 6,
    lineHeight: 15,
  },

  /* Sticky bottom CTA */
  bottomBar: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.hairline,
    ...theme.shadow.sticky,
  },
  primary: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.orange,
    borderRadius: theme.radius.pill,
    ...theme.shadow.card,
  },
  primaryDisabled: { opacity: 0.6 },
  primaryText: {
    fontSize: 13.5,
    fontWeight: '900',
    color: '#FFFFFF',
  },
});