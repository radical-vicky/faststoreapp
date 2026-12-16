import { useCallback, useEffect, useState } from 'react';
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
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { consumePendingListingLocation } from '../../lib/listing-location-selection';
import { theme } from '../../constants/theme';
import { uploadToCloudinary } from '../../lib/cloudinary';

type Category = { id: string; name: string };
type SelectedMedia = ImagePicker.ImagePickerAsset;

function notify(title: string, message: string) {
  if (Platform.OS === 'web') {
    window.alert(`${title}\n\n${message}`);
  } else {
    Alert.alert(title, message);
  }
}

export default function SellScreen() {
  const { session, isLoading: authLoading } = useAuth();

  const params = useLocalSearchParams<{
    pickedLatitude?: string;
    pickedLongitude?: string;
  }>();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [verified, setVerified] = useState(false);
  const [isSeller, setIsSeller] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [subscriptionActive, setSubscriptionActive] = useState(false);
  const [subscriptionExpiry, setSubscriptionExpiry] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [media, setMedia] = useState<SelectedMedia[]>([]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [condition, setCondition] = useState('new');
  const [quantity, setQuantity] = useState('1');
  const [county, setCounty] = useState('');
  const [town, setTown] = useState('');
  const [specificLocation, setSpecificLocation] = useState('');
  const [locationLatitude, setLocationLatitude] = useState<number | null>(null);
  const [locationLongitude, setLocationLongitude] = useState<number | null>(null);
  const [fulfillmentMethod, setFulfillmentMethod] = useState<'delivery' | 'pickup' | 'both'>('both');
  const [negotiable, setNegotiable] = useState(false);

  const loadScreen = useCallback(async () => {
    try {
      if (authLoading) return;

      const user = session?.user;

      if (!user) {
        setIsSeller(false);
        setIsAdmin(false);
        setVerified(false);
        setSubscriptionActive(false);
        setSubscriptionExpiry(null);
        setLoading(false);
        router.replace('/(auth)/login' as Href);
        return;
      }

      const [profileResult, categoryResult, subscriptionResult] =
        await Promise.all([
          supabase
            .from('profiles')
            .select('account_type,seller_verified')
            .eq('id', user.id)
            .single(),

          supabase
            .from('categories')
            .select('id,name')
            .eq('is_active', true)
            .order('sort_order', { ascending: true }),

          supabase
            .from('seller_subscriptions')
            .select('status,starts_at,expires_at')
            .eq('seller_id', user.id)
            .maybeSingle(),
        ]);

      if (profileResult.error) throw profileResult.error;
      if (categoryResult.error) throw categoryResult.error;
      if (subscriptionResult.error) throw subscriptionResult.error;

      const subscription = subscriptionResult.data;
      const now = Date.now();

      const active =
        subscription?.status === 'active' &&
        !!subscription.expires_at &&
        new Date(subscription.expires_at).getTime() > now &&
        (!subscription.starts_at ||
          new Date(subscription.starts_at).getTime() <= now);

      setIsAdmin(profileResult.data.account_type === 'admin');
      setIsSeller(profileResult.data.account_type === 'seller');
      setVerified(profileResult.data.seller_verified === true);
      setSubscriptionActive(active);
      setSubscriptionExpiry(subscription?.expires_at || null);
      setCategories(categoryResult.data || []);
    } catch (error: any) {
      console.error('Sell screen loading error:', error);
      notify('Unable to open Sell', error.message || 'Please try again.');
    } finally {
      setLoading(false);
    }
  }, [authLoading, session]);

  useEffect(() => {
    loadScreen();
  }, [loadScreen]);

  useEffect(() => {
    const lat = params.pickedLatitude;
    const lng = params.pickedLongitude;

    if (typeof lat === 'string' && typeof lng === 'string') {
      const parsedLat = Number(lat);
      const parsedLng = Number(lng);

      if (
        Number.isFinite(parsedLat) &&
        Number.isFinite(parsedLng) &&
        parsedLat >= -90 &&
        parsedLat <= 90 &&
        parsedLng >= -180 &&
        parsedLng <= 180
      ) {
        setLocationLatitude(parsedLat);
        setLocationLongitude(parsedLng);
      }
    }
  }, [params.pickedLatitude, params.pickedLongitude]);

  useFocusEffect(
    useCallback(() => {
      const selectedLocation = consumePendingListingLocation();

      if (selectedLocation) {
        setLocationLatitude(selectedLocation.latitude);
        setLocationLongitude(selectedLocation.longitude);
      }
    }, [])
  );

  const chooseMedia = async () => {
    if (media.length >= 8) {
      notify('Media limit', 'You can add up to 8 photos or videos.');
      return;
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      notify('Permission required', 'Allow photo library access to select product media.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: true,
      selectionLimit: 8 - media.length,
      quality: 0.85,
    });

    if (!result.canceled) {
      setMedia((current) => [...current, ...result.assets].slice(0, 8));
    }
  };

  const removeMedia = (index: number) => {
    setMedia((current) => current.filter((_, i) => i !== index));
  };

  const submitListing = async () => {
    if (!isAdmin && !isSeller) {
      notify('Seller account required', 'Please use a seller account to publish a listing.');
      return;
    }

    if (!isAdmin && !verified) {
      notify('Verification required', 'Your seller identity must be verified before you can submit listings.');
      return;
    }

    if (!isAdmin && !subscriptionActive) {
      notify(
        'Subscription required',
        'Activate your KSh 1,000 seller subscription for 30 days before submitting products.',
      );
      router.push('/seller/subscription' as Href);
      return;
    }

    if (!title.trim() || title.trim().length < 3) {
      notify('Product title', 'Enter a title with at least 3 characters.');
      return;
    }

    if (!selectedCategory) {
      notify('Category required', 'Choose a product category.');
      return;
    }

    if (!description.trim()) {
      notify('Description required', 'Describe your product.');
      return;
    }

    const numericPrice = Number(price);
    const numericQuantity = Number(quantity);

    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      notify('Invalid price', 'Enter a valid product price.');
      return;
    }

    if (!Number.isInteger(numericQuantity) || numericQuantity < 1) {
      notify('Invalid quantity', 'Enter a quantity of at least 1.');
      return;
    }

    if (!county.trim() || !town.trim()) {
      notify('Location required', 'Enter your county and town.');
      return;
    }

    setSubmitting(true);

    try {
      const user = session?.user;

      if (!user) {
        throw new Error('Your session has expired. Please sign in again.');
      }

      const { data: listing, error: listingError } = await supabase
        .from('listings')
        .insert({
          seller_id: user.id,
          category_id: selectedCategory,
          title: title.trim(),
          description: description.trim(),
          price: numericPrice,
          currency: 'KES',
          item_condition: condition,
          quantity: numericQuantity,
          negotiable,
          county: county.trim(),
          town: town.trim(),
          specific_location: specificLocation.trim() || null,
          location_latitude: locationLatitude,
          location_longitude: locationLongitude,
          fulfillment_method: fulfillmentMethod,
          status: 'pending',
        })
        .select('id')
        .single();

      if (listingError) throw listingError;

      if (media.length > 0) {
        const uploadedMedia = [];

        for (let index = 0; index < media.length; index++) {
          const uploaded = await uploadToCloudinary(media[index]);

          uploadedMedia.push({
            listing_id: listing.id,
            media_type: uploaded.resourceType === 'video' ? 'video' : 'image',
            media_url: uploaded.url,
            sort_order: index,
          });
        }

        const { error: mediaError } = await supabase
          .from('listing_media')
          .insert(uploadedMedia);

        if (mediaError) throw mediaError;
      }

      notify(
        'Listing submitted',
        'Your product has been submitted for admin approval. It will appear in the marketplace after approval.',
      );

      setTitle('');
      setDescription('');
      setPrice('');
      setQuantity('1');
      setCounty('');
      setTown('');
      setSpecificLocation('');
      setLocationLatitude(null);
      setLocationLongitude(null);
      setFulfillmentMethod('both');
      setSelectedCategory('');
      setMedia([]);
      setNegotiable(false);
      setCondition('new');

      router.replace('/(tabs)' as Href);
    } catch (error: any) {
      console.error('Listing submission error:', error);
      notify(
        'Could not submit listing',
        error.message || 'Please check your connection and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={theme.colors.orange} />
        <Text style={styles.helper}>Preparing your selling account...</Text>
      </SafeAreaView>
    );
  }

  if (!isAdmin && (!isSeller || !verified || !subscriptionActive)) {
    const restrictionTitle = !isSeller
      ? 'Open a seller account'
      : !verified
        ? 'Verify your seller account'
        : 'Activate your seller subscription';

    const restrictionMessage = !isSeller
      ? 'You need a seller account to list products on Fast Store.'
      : !verified
        ? 'Complete seller identity verification before submitting products to Fast Store.'
        : 'Your seller account needs an active KSh 1,000 subscription for 30 days before you can list products.';

    const restrictionAction = !isSeller
      ? 'Go to account'
      : !verified
        ? 'Continue verification'
        : 'View subscription';

    const restrictionRoute = !isSeller
      ? '/(tabs)/profile'
      : !verified
        ? '/seller/verification'
        : '/seller/subscription';

    return (
      <SafeAreaView style={styles.center}>
        <View style={styles.restrictedIcon}>
          <Text style={styles.restrictedIconText}>FS</Text>
        </View>

        <Text style={styles.restrictedTitle}>{restrictionTitle}</Text>

        <Text style={styles.helper}>
          {restrictionMessage}
          {subscriptionExpiry && subscriptionActive
            ? ` Your subscription expires on ${new Date(subscriptionExpiry).toLocaleDateString('en-KE')}.`
            : ''}
        </Text>

        <Pressable
          style={styles.primaryButton}
          onPress={() => router.push(restrictionRoute as Href)}
        >
          <Text style={styles.primaryButtonText}>{restrictionAction}</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Dark SnapTube header */}
      <View style={styles.headerStrip}>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>SELL ON FAST STORE</Text>
          <Text style={styles.heading}>List a product</Text>
          <Text style={styles.subtitle}>Reach customers across Kenya.</Text>
        </View>
        <View style={styles.headerMark}>
          <Text style={styles.headerMarkText}>FS</Text>
        </View>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.approvalNotice}>
          <Text style={styles.approvalTitle}>Listing review</Text>
          <Text style={styles.approvalText}>
            Every new product is reviewed by our team before appearing publicly.
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Product photos and videos</Text>
        <Text style={styles.helperLeft}>
          Add up to 8 photos or videos. Clear product photos help buyers.
        </Text>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.mediaList}
        >
          {media.map((item, index) => (
            <View key={`${item.uri}-${index}`} style={styles.mediaItem}>
              <Image source={{ uri: item.uri }} style={styles.mediaImage} contentFit="cover" />
              <Pressable style={styles.removeMedia} onPress={() => removeMedia(index)}>
                <Text style={styles.removeMediaText}>×</Text>
              </Pressable>
              {item.type === 'video' && (
                <View style={styles.mediaType}>
                  <Text style={styles.mediaTypeText}>VIDEO</Text>
                </View>
              )}
            </View>
          ))}

          {media.length < 8 && (
            <Pressable style={styles.addMedia} onPress={chooseMedia}>
              <Text style={styles.addMediaPlus}>+</Text>
              <Text style={styles.addMediaText}>Add media</Text>
            </Pressable>
          )}
        </ScrollView>

        <Text style={styles.sectionTitle}>Product information</Text>

        <Text style={styles.label}>Product title *</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Samsung Galaxy A55"
          placeholderTextColor={theme.colors.muted}
          style={styles.input}
          maxLength={100}
        />

        <Text style={styles.label}>Category *</Text>
        <View style={styles.categoryGrid}>
          {categories.map((category) => {
            const active = selectedCategory === category.id;
            return (
              <Pressable
                key={category.id}
                onPress={() => setSelectedCategory(category.id)}
                style={[styles.categoryOption, active && styles.categoryOptionActive]}
              >
                <Text style={[styles.categoryOptionText, active && styles.categoryOptionTextActive]}>
                  {category.name}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Description *</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Describe the product, its features and condition..."
          placeholderTextColor={theme.colors.muted}
          style={[styles.input, styles.descriptionInput]}
          multiline
          textAlignVertical="top"
          maxLength={3000}
        />

        <Text style={styles.label}>Price (KSh) *</Text>
        <TextInput
          value={price}
          onChangeText={setPrice}
          placeholder="Enter your price"
          placeholderTextColor={theme.colors.muted}
          style={styles.input}
          keyboardType="decimal-pad"
        />

        <Text style={styles.label}>Product condition *</Text>
        <View style={styles.conditionRow}>
          {[
            { value: 'new', label: 'Brand new' },
            { value: 'like_new', label: 'Like new' },
            { value: 'used', label: 'Used' },
            { value: 'refurbished', label: 'Refurbished' },
          ].map((item) => {
            const active = condition === item.value;
            return (
              <Pressable
                key={item.value}
                onPress={() => setCondition(item.value)}
                style={[styles.conditionOption, active && styles.conditionOptionActive]}
              >
                <Text style={[styles.conditionText, active && styles.conditionTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Quantity available *</Text>
        <TextInput
          value={quantity}
          onChangeText={setQuantity}
          placeholder="1"
          placeholderTextColor={theme.colors.muted}
          style={styles.input}
          keyboardType="number-pad"
        />

        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={styles.labelNoMargin}>Price negotiable</Text>
            <Text style={styles.helperLeft}>Allow buyers to negotiate the price.</Text>
          </View>
          <Switch
            value={negotiable}
            onValueChange={setNegotiable}
            trackColor={{ false: theme.colors.border, true: theme.colors.orange }}
            thumbColor="#FFFFFF"
          />
        </View>

        <Text style={styles.sectionTitle}>Product location</Text>

        <Text style={styles.label}>County *</Text>
        <TextInput
          value={county}
          onChangeText={setCounty}
          placeholder="e.g. Nairobi"
          placeholderTextColor={theme.colors.muted}
          style={styles.input}
        />

        <Text style={styles.label}>Town *</Text>
        <TextInput
          value={town}
          onChangeText={setTown}
          placeholder="e.g. Westlands"
          placeholderTextColor={theme.colors.muted}
          style={styles.input}
        />

        <Text style={styles.label}>Specific location</Text>
        <TextInput
          value={specificLocation}
          onChangeText={setSpecificLocation}
          placeholder="Estate, street or nearby landmark (optional)"
          placeholderTextColor={theme.colors.muted}
          style={styles.input}
        />

        <View style={styles.mapLocationPanel}>
          <View style={{ flex: 1 }}>
            <Text style={styles.mapLocationTitle}>Approximate map location</Text>
            <Text style={styles.mapLocationDescription}>
              {locationLatitude !== null && locationLongitude !== null
                ? 'Map location selected. Your exact home address is not required.'
                : 'Choose the general area where buyers can collect or receive the product.'}
            </Text>
          </View>

          <Pressable
            style={styles.mapLocationButton}
            onPress={() =>
              router.push({
                pathname: '/seller/location-picker',
                params: {
                  latitude: locationLatitude === null ? '' : String(locationLatitude),
                  longitude: locationLongitude === null ? '' : String(locationLongitude),
                },
              } as Href)
            }
          >
            <Text style={styles.mapLocationButtonText}>
              {locationLatitude !== null ? 'Change map location' : 'Choose on map'}
            </Text>
          </Pressable>
        </View>

        {locationLatitude !== null && locationLongitude !== null && (
          <Text style={styles.coordinatesText}>
            Selected coordinates: {locationLatitude.toFixed(5)}, {locationLongitude.toFixed(5)}
          </Text>
        )}

        <Text style={styles.sectionTitle}>Delivery and collection</Text>
        <Text style={styles.helperLeft}>
          Choose how buyers can receive this product.
        </Text>

        <View style={styles.fulfillmentOptions}>
          {([
            { value: 'both', label: 'Delivery and pickup' },
            { value: 'delivery', label: 'Delivery only' },
            { value: 'pickup', label: 'Pickup only' },
          ] as const).map((option) => {
            const active = fulfillmentMethod === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => setFulfillmentMethod(option.value)}
                style={[styles.fulfillmentOption, active && styles.fulfillmentOptionActive]}
              >
                <Text
                  style={[
                    styles.fulfillmentOptionText,
                    active && styles.fulfillmentOptionTextActive,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.bottomNotice}>
          <Text style={styles.bottomNoticeTitle}>Buyer payments</Text>
          <Text style={styles.bottomNoticeText}>
            Buyers contact you directly to arrange payment. Fast Store does not collect product payments.
          </Text>
        </View>

        <Pressable
          style={[styles.primaryButton, submitting && styles.disabledButton]}
          disabled={submitting}
          onPress={submitListing}
        >
          {submitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryButtonText}>Submit product for approval</Text>
          )}
        </Pressable>

        <Text style={styles.footerText}>
          Your listing will become visible after admin approval.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  container: { flex: 1 },
  headerStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  eyebrow: {
    color: theme.colors.orange,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  heading: {
    color: theme.colors.text,
    fontSize: 24,
    fontWeight: '900',
    marginTop: 4,
    letterSpacing: -0.6,
  },
  subtitle: { color: theme.colors.secondary, fontSize: 12, marginTop: 4 },
  headerMark: {
    height: 48,
    width: 48,
    backgroundColor: theme.colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerMarkText: { color: '#FFFFFF', fontWeight: '900', fontSize: 17 },
  content: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 60,
    maxWidth: 850,
    width: '100%',
    alignSelf: 'center',
  },
  center: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  approvalNotice: {
    padding: 14,
    backgroundColor: theme.colors.orangeTint,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 8,
  },
  approvalTitle: { color: theme.colors.orange, fontSize: 13, fontWeight: '900' },
  approvalText: {
    color: theme.colors.secondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 5,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
    marginTop: 22,
    marginBottom: 12,
  },
  helper: {
    color: theme.colors.secondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 19,
  },
  helperLeft: { color: theme.colors.secondary, fontSize: 11, lineHeight: 18, marginTop: 3 },
  mediaList: { gap: 10, paddingVertical: 12 },
  mediaItem: {
    width: 104,
    height: 104,
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: theme.colors.imageBg,
  },
  mediaImage: { width: '100%', height: '100%' },
  removeMedia: {
    position: 'absolute',
    top: 5,
    right: 5,
    height: 24,
    width: 24,
    borderRadius: theme.radius.circle,
    backgroundColor: theme.colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeMediaText: { color: '#FFFFFF', fontSize: 18, lineHeight: 20 },
  mediaType: {
    position: 'absolute',
    bottom: 5,
    left: 5,
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  mediaTypeText: { color: '#FFFFFF', fontSize: 8, fontWeight: '900' },
  addMedia: {
    width: 104,
    height: 104,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: theme.colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
  },
  addMediaPlus: { color: theme.colors.orange, fontSize: 29, fontWeight: '400' },
  addMediaText: {
    color: theme.colors.orange,
    fontSize: 10,
    fontWeight: '800',
    marginTop: 3,
  },
  label: {
    color: theme.colors.text,
    fontSize: 11,
    fontWeight: '800',
    marginTop: 16,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  labelNoMargin: { color: theme.colors.text, fontSize: 12, fontWeight: '800' },
  input: {
    minHeight: 48,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 13,
    color: theme.colors.text,
    fontSize: 13,
    borderRadius: theme.radius.md,
  },
  descriptionInput: { minHeight: 120, paddingTop: 12 },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryOption: {
    paddingHorizontal: 13,
    paddingVertical: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
  },
  categoryOptionActive: {
    backgroundColor: theme.colors.orange,
    borderColor: theme.colors.orange,
  },
  categoryOptionText: { color: theme.colors.secondary, fontSize: 11, fontWeight: '800' },
  categoryOptionTextActive: { color: '#FFFFFF' },
  conditionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  conditionOption: {
    paddingHorizontal: 11,
    paddingVertical: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
  },
  conditionOptionActive: {
    borderColor: theme.colors.orange,
    backgroundColor: theme.colors.orangeTint,
  },
  conditionText: { color: theme.colors.secondary, fontSize: 10, fontWeight: '800' },
  conditionTextActive: { color: theme.colors.orange },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  switchText: { flex: 1 },
  mapLocationPanel: {
    marginTop: 15,
    padding: 14,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.hairline,
    gap: 12,
  },
  mapLocationTitle: { color: theme.colors.text, fontSize: 13, fontWeight: '900' },
  mapLocationDescription: {
    color: theme.colors.secondary,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 5,
  },
  mapLocationButton: {
    backgroundColor: theme.colors.orange,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    borderRadius: theme.radius.md,
  },
  mapLocationButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  coordinatesText: { color: theme.colors.green, fontSize: 11, marginTop: 8 },
  fulfillmentOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  fulfillmentOption: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
  },
  fulfillmentOptionActive: {
    backgroundColor: theme.colors.orangeTint,
    borderColor: theme.colors.orange,
  },
  fulfillmentOptionText: { color: theme.colors.secondary, fontSize: 11, fontWeight: '800' },
  fulfillmentOptionTextActive: { color: theme.colors.orange },
  bottomNotice: {
    backgroundColor: theme.colors.orangeTint,
    padding: 14,
    marginTop: 24,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.orange,
  },
  bottomNoticeTitle: { color: theme.colors.orange, fontWeight: '900', fontSize: 12 },
  bottomNoticeText: {
    color: theme.colors.secondary,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 5,
  },
  primaryButton: {
    backgroundColor: theme.colors.orange,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
    paddingHorizontal: 16,
    borderRadius: theme.radius.md,
  },
  primaryButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  disabledButton: { opacity: 0.65 },
  footerText: {
    color: theme.colors.muted,
    textAlign: 'center',
    fontSize: 10,
    marginTop: 12,
  },
  restrictedIcon: {
    width: 64,
    height: 64,
    backgroundColor: theme.colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  restrictedIconText: { color: '#FFFFFF', fontSize: 23, fontWeight: '900' },
  restrictedTitle: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
  },
});