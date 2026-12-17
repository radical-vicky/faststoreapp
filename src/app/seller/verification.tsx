import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File as ExpoFile } from 'expo-file-system';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { theme } from '../../constants/theme';

const BUCKET = 'seller-verification-documents';

type DocumentImage = {
  uri: string;
  mimeType: string;
};

type VerificationStatus = 'pending' | 'approved' | 'rejected';

export default function SellerVerificationScreen() {
  const { session } = useAuth();
  const user = session?.user;

  const [front, setFront] = useState<DocumentImage | null>(null);
  const [back, setBack] = useState<DocumentImage | null>(null);
  const [selfie, setSelfie] = useState<DocumentImage | null>(null);

  const [fullName, setFullName] = useState('');
  const [idNumber, setIdNumber] = useState('');

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);

  const [profileName, setProfileName] = useState('');

  const loadVerification = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }

    try {
      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name, seller_verified, account_type')
        .eq('id', user.id)
        .maybeSingle();

      if (profile?.account_type !== 'seller') {
        Alert.alert(
          'Seller account required',
          'Please use a seller account to complete verification.'
        );
        router.replace('/(tabs)/profile');
        return;
      }

      setProfileName(profile?.full_name ?? '');
      setFullName(profile?.full_name ?? '');

      if (profile?.seller_verified) {
        setStatus('approved');
      } else {
        const { data } = await supabase
          .from('seller_verifications')
          .select('status, rejection_reason')
          .eq('seller_id', user.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (data) {
          setStatus(data.status as VerificationStatus);
          setRejectionReason(data.rejection_reason ?? null);
        }
      }
    } catch (error) {
      console.error('Seller verification load failed:', error);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadVerification();
  }, [loadVerification]);

  const chooseImage = async (
    setter: (value: DocumentImage | null) => void,
    _runOcr?: boolean,
    _side?: 'front' | 'back'
  ) => {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          'Permission required',
          'Allow photo access to select your national ID image.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.85,
      });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];

      const image = {
        uri: asset.uri,
        mimeType: asset.mimeType ?? 'image/jpeg',
      };

      setter(image);
    } catch (error) {
      console.error(error);
      Alert.alert('Error', 'Could not select the image.');
    }
  };

  const captureSelfie = async () => {
    try {
      const permission =
        await ImagePicker.requestCameraPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          'Camera permission required',
          'Allow camera access to take your verification selfie.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        cameraType: ImagePicker.CameraType.front,
        allowsEditing: true,
        quality: 0.85,
      });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];

      setSelfie({
        uri: asset.uri,
        mimeType: asset.mimeType ?? 'image/jpeg',
      });
    } catch (error) {
      console.error(error);
      Alert.alert('Camera error', 'Could not capture your selfie.');
    }
  };

  const uploadDocument = async (
    image: DocumentImage,
    path: string
  ): Promise<string> => {
    const localFile = new ExpoFile(image.uri);

    if (!localFile.exists) {
      throw new Error(
        'The selected image is no longer available. Please select it again.'
      );
    }

    if (!localFile.size || localFile.size <= 0) {
      throw new Error(
        'The selected image is empty. Please select it again.'
      );
    }

    const uriPath = image.uri.split('?')[0].toLowerCase();
    const extension = uriPath.split('.').pop() ?? '';

    const allowedMimeTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
    ];

    const declaredMime = (image.mimeType || '').toLowerCase();
    const fileMime = (localFile.type || '').toLowerCase();

    let contentType = '';

    if (allowedMimeTypes.includes(declaredMime)) {
      contentType = declaredMime;
    } else if (allowedMimeTypes.includes(fileMime)) {
      contentType = fileMime;
    } else if (extension === 'jpg' || extension === 'jpeg') {
      contentType = 'image/jpeg';
    } else if (extension === 'png') {
      contentType = 'image/png';
    } else if (extension === 'webp') {
      contentType = 'image/webp';
    }

    if (!contentType) {
      throw new Error(
        'Please select a JPEG, PNG or WebP image.'
      );
    }

    const imageBlob = localFile.slice(
      0,
      localFile.size,
      contentType
    );

    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, imageBlob, {
        contentType,
        upsert: false,
        cacheControl: '3600',
      });

    if (error) {
      throw error;
    }

    return path;
  };

  const submitVerification = async () => {
    if (!user) {
      Alert.alert('Sign in required', 'Please sign in again.');
      return;
    }

    if (!front || !back || !selfie) {
      Alert.alert(
        'Documents required',
        'Upload the front and back of your ID and take a selfie.'
      );
      return;
    }

    if (!fullName.trim()) {
      Alert.alert('Name required', 'Enter your full legal name.');
      return;
    }

    const cleanId = idNumber.replace(/\D/g, '');

    if (cleanId.length < 7 || cleanId.length > 9) {
      Alert.alert(
        'Invalid ID number',
        'Enter a valid Kenyan national ID number.'
      );
      return;
    }

    setSubmitting(true);

    const folder = `${user.id}/${Date.now()}`;

    try {
      const frontPath = await uploadDocument(front, `${folder}/id-front`);
      const backPath = await uploadDocument(back, `${folder}/id-back`);
      const selfiePath = await uploadDocument(selfie, `${folder}/selfie`);

      const { error } = await supabase
        .from('seller_verifications')
        .insert({
          seller_id: user.id,
          status: 'pending',
          id_front_path: frontPath,
          id_back_path: backPath,
          selfie_path: selfiePath,
          confirmed_full_name: fullName.trim(),
          id_number_last4: cleanId.slice(-4),
          ocr_front_matched: false,
          ocr_back_matched: false,
        });

      if (error) throw error;

      setStatus('pending');
      setRejectionReason(null);

      Alert.alert(
        'Application submitted',
        'Your documents have been submitted securely. Your seller account remains unverified until the identity checks are completed.'
      );
    } catch (error: any) {
      console.error('Verification submission failed:', error);

      Alert.alert(
        'Submission failed',
        error?.message ??
          'We could not submit your verification. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const documentCard = (
    index: number,
    title: string,
    description: string,
    image: DocumentImage | null,
    action: () => void,
    actionText: string,
    icon: keyof typeof Ionicons.glyphMap
  ) => (
    <View style={styles.documentCard}>
      <View style={styles.documentHeaderRow}>
        <View style={styles.documentStep}>
          <Text style={styles.documentStepText}>{index}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.documentTitle}>{title}</Text>
        </View>
        {image && (
          <View style={styles.doneBadge}>
            <Ionicons name="checkmark" size={11} color={theme.colors.green} />
            <Text style={styles.doneBadgeText}>Ready</Text>
          </View>
        )}
      </View>

      <Text style={styles.documentDescription}>{description}</Text>

      {image ? (
        <Image source={{ uri: image.uri }} style={styles.preview} resizeMode="contain" />
      ) : (
        <View style={styles.placeholder}>
          <Ionicons name={icon} size={30} color={theme.colors.muted} />
          <Text style={styles.placeholderText}>No image selected</Text>
        </View>
      )}

      <Pressable style={styles.secondaryButton} onPress={action}>
        <Ionicons
          name={image ? 'refresh-outline' : 'camera-outline'}
          size={15}
          color={theme.colors.orangeDark}
        />
        <Text style={styles.secondaryButtonText}>
          {image ? `Replace ${actionText.toLowerCase()}` : actionText}
        </Text>
      </Pressable>
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.center} edges={['top']}>
        <ActivityIndicator color={theme.colors.orange} size="large" />
        <Text style={styles.footerNote}>Loading verification...</Text>
      </SafeAreaView>
    );
  }

  if (status === 'approved') {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.statusContent}>
          <View style={styles.statusIconWrapGreen}>
            <Ionicons name="shield-checkmark" size={40} color={theme.colors.green} />
          </View>
          <Text style={styles.successTitle}>Seller account verified</Text>
          <Text style={styles.statusDescription}>
            Your seller verification is approved. You can continue to your
            seller subscription and start listing products.
          </Text>

          <Pressable
            style={styles.primaryButton}
            onPress={() => router.replace('/seller/subscription')}
          >
            <Text style={styles.primaryButtonText}>Continue</Text>
            <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (status === 'pending') {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.statusContent}>
          <View style={styles.statusIconWrapOrange}>
            <Ionicons name="hourglass-outline" size={40} color={theme.colors.orangeDark} />
          </View>
          <Text style={styles.statusTitle}>Verification submitted</Text>
          <Text style={styles.statusDescription}>
            Your documents have been received. Your seller account is not
            verified yet. We will update your status when the identity review
            is complete.
          </Text>

          <Pressable
            style={styles.secondaryButtonLarge}
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace('/(tabs)/profile' as any)
            }
          >
            <Text style={styles.secondaryButtonText}>Go back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace('/(tabs)/profile' as any)
          }
          style={styles.backButton}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
          <Text style={styles.back}>Back</Text>
        </Pressable>
        <Text style={styles.kicker}>SELLER VERIFICATION</Text>
        <Text style={styles.heading}>Verify your seller account</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.description}>
          Submit your national ID and a selfie. Your documents are stored
          privately and are only accessible to authorized verification
          processes.
        </Text>

        {status === 'rejected' && (
          <View style={styles.warningBox}>
            <View style={styles.warningHeader}>
              <Ionicons name="alert-circle" size={16} color={theme.colors.danger} />
              <Text style={styles.warningTitle}>Previous application rejected</Text>
            </View>
            {!!rejectionReason && (
              <Text style={styles.warningDescription}>{rejectionReason}</Text>
            )}
            <Text style={styles.warningDescription}>
              You can submit a new application with clearer documents.
            </Text>
          </View>
        )}

        {documentCard(
          1,
          'National ID front',
          'Place the front of your ID in good light and make sure all text is readable.',
          front,
          () => chooseImage(setFront, true, 'front'),
          'Choose ID front',
          'card-outline'
        )}

        {documentCard(
          2,
          'National ID back',
          'Upload a clear image of the back of your ID.',
          back,
          () => chooseImage(setBack, true, 'back'),
          'Choose ID back',
          'card-outline'
        )}

        {documentCard(
          3,
          'Live selfie',
          'Take a clear selfie of yourself. Avoid sunglasses and face coverings.',
          selfie,
          captureSelfie,
          'Take selfie',
          'person-circle-outline'
        )}

        {/* Details card */}
        <View style={styles.documentCard}>
          <View style={styles.documentHeaderRow}>
            <View style={styles.documentStep}>
              <Text style={styles.documentStepText}>4</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.documentTitle}>Confirm your details</Text>
            </View>
          </View>

          <Text style={styles.documentDescription}>
            Enter your details exactly as they appear on your national ID.
          </Text>

          <Text style={styles.inputLabel}>Full legal name</Text>
          <TextInput
            value={fullName}
            onChangeText={(value) => {
              setFullName(value);
            }}
            placeholder="Name as shown on your ID"
            placeholderTextColor={theme.colors.muted}
            style={styles.input}
            autoCapitalize="words"
          />

          <Text style={styles.inputLabel}>National ID number</Text>
          <TextInput
            value={idNumber}
            onChangeText={(value) => {
              setIdNumber(value.replace(/\D/g, '').slice(0, 9));
            }}
            placeholder="Enter your ID number"
            placeholderTextColor={theme.colors.muted}
            keyboardType="number-pad"
            style={styles.input}
            secureTextEntry
          />

          <View style={styles.privacyRow}>
            <Ionicons name="shield-checkmark-outline" size={14} color={theme.colors.green} />
            <Text style={styles.privacyNote}>
              Your ID number is protected. Only the last four digits are retained in your verification record.
            </Text>
          </View>
        </View>

        {/* What happens next */}
        <View style={styles.warningBox}>
          <View style={styles.warningHeader}>
            <Ionicons name="information-circle-outline" size={16} color={theme.colors.orangeDark} />
            <Text style={styles.warningTitle}>What happens next</Text>
          </View>
          <Text style={styles.warningDescription}>
            Submit clear photos of your national ID and a selfie. We will
            review your information and update your verification status here.
          </Text>
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Sticky CTA */}
      <View style={styles.bottomBar}>
        <Pressable
          style={[styles.primaryButton, submitting && styles.disabledButton]}
          onPress={submitVerification}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="cloud-upload-outline" size={17} color="#FFFFFF" />
              <Text style={styles.primaryButtonText}>Submit verification</Text>
            </>
          )}
        </Pressable>
        <Text style={styles.footerNote}>
          Your information is used only for seller identity verification.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
    gap: 12,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 40,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  statusContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
  },

  /* Header */
  header: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
    ...theme.shadow.card,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingRight: 8,
  },
  back: { color: theme.colors.text, fontSize: 13, fontWeight: '800' },
  kicker: {
    color: theme.colors.orangeDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.5,
    marginTop: 6,
    marginBottom: 2,
  },
  heading: {
    color: theme.colors.text,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  description: {
    color: theme.colors.secondary,
    fontSize: 12.5,
    lineHeight: 19,
    marginBottom: 16,
  },

  /* Status screens */
  statusIconWrapGreen: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.greenLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  statusIconWrapOrange: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  successTitle: {
    color: theme.colors.green,
    fontSize: 22,
    fontWeight: '900',
    marginBottom: 12,
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  statusTitle: {
    color: theme.colors.text,
    fontSize: 22,
    fontWeight: '900',
    marginBottom: 12,
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  statusDescription: {
    color: theme.colors.secondary,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 340,
  },

  /* Document cards */
  documentCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: 16,
    marginBottom: 14,
    ...theme.shadow.card,
  },
  documentHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  documentStep: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  documentStepText: {
    color: theme.colors.orangeDark,
    fontSize: 12,
    fontWeight: '900',
  },
  documentTitle: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 15,
    letterSpacing: -0.2,
  },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: theme.colors.greenLight,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: theme.radius.pill,
  },
  doneBadgeText: {
    color: theme.colors.green,
    fontSize: 9.5,
    fontWeight: '800',
  },
  documentDescription: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },

  preview: {
    width: '100%',
    height: 190,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.imageBg,
    marginBottom: 12,
  },
  placeholder: {
    height: 130,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.imageBg,
    marginBottom: 12,
    gap: 8,
  },
  placeholderText: {
    color: theme.colors.muted,
    fontSize: 12,
  },

  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 46,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.orangeSoft,
    paddingHorizontal: 16,
  },
  secondaryButtonLarge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 50,
    borderRadius: theme.radius.pill,
    borderWidth: 1.5,
    borderColor: theme.colors.orange,
    paddingHorizontal: 26,
    marginTop: 24,
  },
  secondaryButtonText: {
    color: theme.colors.orangeDark,
    fontWeight: '900',
    fontSize: 12.5,
  },

  /* Form fields inside details card */
  inputLabel: {
    color: theme.colors.text,
    fontWeight: '800',
    fontSize: 11,
    marginBottom: 8,
    marginTop: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    minHeight: 52,
    borderRadius: theme.radius.lg,
    paddingHorizontal: 16,
    backgroundColor: theme.colors.elevatedHigh,
    color: theme.colors.text,
    fontSize: 14.5,
  },

  privacyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 12,
    padding: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.greenLight,
  },
  privacyNote: {
    flex: 1,
    color: theme.colors.secondary,
    fontSize: 11,
    lineHeight: 16,
  },

  /* Warning boxes */
  warningBox: {
    backgroundColor: theme.colors.orangeSoft,
    borderRadius: theme.radius.lg,
    padding: 14,
    marginBottom: 14,
  },
  warningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  warningTitle: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 13,
    flex: 1,
  },
  warningDescription: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 17,
  },

  /* Sticky CTA */
  bottomBar: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.hairline,
    ...theme.shadow.sticky,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 54,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.orange,
    paddingHorizontal: 16,
    ...theme.shadow.card,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 13.5,
  },
  disabledButton: { opacity: 0.6 },
  footerNote: {
    color: theme.colors.muted,
    fontSize: 10.5,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 15,
  },
});