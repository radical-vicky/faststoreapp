import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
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
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

const conditions = [
  { value: 'new', label: 'Brand new' },
  { value: 'like_new', label: 'Like new' },
  { value: 'used', label: 'Used' },
  { value: 'refurbished', label: 'Refurbished' },
];

const fulfillmentOptions = [
  { value: 'both' as const, label: 'Delivery & pickup' },
  { value: 'delivery' as const, label: 'Delivery only' },
  { value: 'pickup' as const, label: 'Pickup only' },
];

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

  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [moreDetailsOpen, setMoreDetailsOpen] = useState(false);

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
      <SafeAreaView style={styles.center} edges={['top']}>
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

    const restrictionIcon = !isSeller
      ? 'storefront-outline'
      : !verified
        ? 'shield-checkmark-outline'
        : 'card-outline';

    return (
      <SafeAreaView style={styles.restrictedSafe} edges={['top']}>
        <View style={styles.restrictedContent}>
          <View style={styles.restrictedIcon}>
            <Ionicons name={restrictionIcon as any} size={32} color={theme.colors.orangeDark} />
          </View>

          <Text style={styles.restrictedTitle}>{restrictionTitle}</Text>

          <Text style={styles.restrictedHelper}>
            {restrictionMessage}
            {subscriptionExpiry && subscriptionActive
              ? ` Your subscription expires on ${new Date(subscriptionExpiry).toLocaleDateString('en-KE')}.`
              : ''}
          </Text>

          <Pressable
            style={styles.restrictedButton}
            onPress={() => router.push(restrictionRoute as Href)}
          >
            <Text style={styles.restrictedButtonText}>{restrictionAction}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const selectedCategoryName =
    categories.find((c) => c.id === selectedCategory)?.name || 'Select Category';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => router.push('/(tabs)' as Href)}
          style={styles.backButton}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Add New Item</Text>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Upload block */}
          <Pressable style={styles.uploadBlock} onPress={chooseMedia}>
            <Ionicons
              name="cloud-upload-outline"
              size={30}
              color={theme.colors.secondary}
            />
            <Text style={styles.uploadTitle}>Upload Photos</Text>
            <Text style={styles.uploadHint}>(JPG, PNG, WebP)</Text>
          </Pressable>

          {/* Uploaded media previews */}
          {media.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.mediaStrip}
            >
              {media.map((item, index) => (
                <View key={`${item.uri}-${index}`} style={styles.mediaItem}>
                  <Image source={{ uri: item.uri }} style={styles.mediaImage} />
                  <Pressable
                    style={styles.removeMedia}
                    onPress={() => removeMedia(index)}
                    hitSlop={8}
                  >
                    <Ionicons name="close" size={14} color="#FFFFFF" />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          )}

          {/* Item Title */}
          <Text style={styles.label}>Item Title</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Sofa Set"
            placeholderTextColor={theme.colors.muted}
            style={styles.input}
            maxLength={100}
          />

          {/* Category dropdown */}
          <Text style={styles.label}>Category</Text>
          <Pressable
            style={styles.dropdown}
            onPress={() => setCategoryMenuOpen((v) => !v)}
          >
            <Text
              style={[
                styles.dropdownText,
                !selectedCategory && styles.dropdownPlaceholder,
              ]}
              numberOfLines={1}
            >
              {selectedCategoryName}
            </Text>
            <Ionicons
              name={categoryMenuOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.colors.muted}
            />
          </Pressable>

          {categoryMenuOpen && (
            <View style={styles.dropdownMenu}>
              {categories.map((category) => {
                const active = selectedCategory === category.id;
                return (
                  <Pressable
                    key={category.id}
                    onPress={() => {
                      setSelectedCategory(category.id);
                      setCategoryMenuOpen(false);
                    }}
                    style={[
                      styles.dropdownOption,
                      active && styles.dropdownOptionActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dropdownOptionText,
                        active && styles.dropdownOptionTextActive,
                      ]}
                    >
                      {category.name}
                    </Text>
                    {active && (
                      <Ionicons
                        name="checkmark"
                        size={16}
                        color={theme.colors.orangeDark}
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}

          {/* Price */}
          <Text style={styles.label}>Price (KSh)</Text>
          <TextInput
            value={price}
            onChangeText={setPrice}
            placeholder="Enter Price"
            placeholderTextColor={theme.colors.muted}
            style={styles.input}
            keyboardType="decimal-pad"
          />

          {/* More details — collapsible */}
          <Pressable
            style={styles.moreDetailsToggle}
            onPress={() => setMoreDetailsOpen((v) => !v)}
          >
            <Text style={styles.moreDetailsText}>
              {moreDetailsOpen ? 'Hide details' : 'More details (required)'}
            </Text>
            <Ionicons
              name={moreDetailsOpen ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={theme.colors.orangeDark}
            />
          </Pressable>

          {moreDetailsOpen && (
            <>
              {/* Description */}
              <Text style={styles.label}>Description</Text>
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

              {/* Condition */}
              <Text style={styles.label}>Condition</Text>
              <View style={styles.chipGrid}>
                {conditions.map((item) => {
                  const active = condition === item.value;
                  return (
                    <Pressable
                      key={item.value}
                      onPress={() => setCondition(item.value)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text
                        style={[styles.chipText, active && styles.chipTextActive]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Quantity + negotiable */}
              <View style={styles.row}>
                <View style={styles.rowField}>
                  <Text style={styles.label}>Quantity</Text>
                  <TextInput
                    value={quantity}
                    onChangeText={setQuantity}
                    placeholder="1"
                    placeholderTextColor={theme.colors.muted}
                    style={styles.input}
                    keyboardType="number-pad"
                  />
                </View>

                <View style={styles.rowField}>
                  <Text style={styles.label}>Negotiable</Text>
                  <View style={styles.switchWrap}>
                    <Switch
                      value={negotiable}
                      onValueChange={setNegotiable}
                      trackColor={{ false: theme.colors.border, true: theme.colors.orange }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                </View>
              </View>

              {/* Location */}
              <Text style={styles.label}>County</Text>
              <TextInput
                value={county}
                onChangeText={setCounty}
                placeholder="e.g. Nairobi"
                placeholderTextColor={theme.colors.muted}
                style={styles.input}
              />

              <Text style={styles.label}>Town</Text>
              <TextInput
                value={town}
                onChangeText={setTown}
                placeholder="e.g. Westlands"
                placeholderTextColor={theme.colors.muted}
                style={styles.input}
              />

              <Text style={styles.label}>Specific location (optional)</Text>
              <TextInput
                value={specificLocation}
                onChangeText={setSpecificLocation}
                placeholder="Estate, street or nearby landmark"
                placeholderTextColor={theme.colors.muted}
                style={styles.input}
              />

              <Pressable
                style={styles.mapButton}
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
                <Ionicons
                  name="map-outline"
                  size={16}
                  color={locationLatitude !== null ? theme.colors.green : theme.colors.orangeDark}
                />
                <Text
                  style={[
                    styles.mapButtonText,
                    locationLatitude !== null && { color: theme.colors.green },
                  ]}
                >
                  {locationLatitude !== null
                    ? `Location set (${locationLatitude.toFixed(4)}, ${locationLongitude?.toFixed(4)})`
                    : 'Choose on map'}
                </Text>
              </Pressable>

              {/* Fulfilment */}
              <Text style={styles.label}>Delivery and collection</Text>
              <View style={styles.chipGrid}>
                {fulfillmentOptions.map((option) => {
                  const active = fulfillmentMethod === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      onPress={() => setFulfillmentMethod(option.value)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text
                        style={[styles.chipText, active && styles.chipTextActive]}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}

          {/* Publish button */}
          <Pressable
            style={[styles.publishButton, submitting && styles.disabledButton]}
            disabled={submitting}
            onPress={submitListing}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.publishButtonText}>Publish Listing</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  flex: { flex: 1 },

  /* Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
  },

  content: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 60,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },

  /* Upload block */
  uploadBlock: {
    minHeight: 150,
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginBottom: 16,
  },
  uploadTitle: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
    marginTop: 6,
  },
  uploadHint: {
    color: theme.colors.muted,
    fontSize: 11,
  },

  mediaStrip: { gap: 8, paddingBottom: 16 },
  mediaItem: {
    width: 90,
    height: 90,
    borderRadius: theme.radius.md,
    overflow: 'hidden',
    backgroundColor: theme.colors.imageBg,
    position: 'relative',
  },
  mediaImage: { width: '100%', height: '100%' },
  removeMedia: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Labels + inputs */
  label: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 6,
    marginTop: 14,
  },
  input: {
    minHeight: 50,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 14,
    color: theme.colors.text,
    fontSize: 14,
  },
  descriptionInput: {
    minHeight: 100,
    paddingTop: 12,
    paddingBottom: 12,
  },

  /* Category dropdown */
  dropdown: {
    minHeight: 50,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdownText: {
    flex: 1,
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  dropdownPlaceholder: {
    color: theme.colors.muted,
    fontWeight: '500',
  },
  dropdownMenu: {
    marginTop: 6,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.hairline,
  },
  dropdownOptionActive: { backgroundColor: theme.colors.orangeSoft },
  dropdownOptionText: {
    color: theme.colors.text,
    fontSize: 13.5,
    fontWeight: '600',
  },
  dropdownOptionTextActive: {
    color: theme.colors.orangeDark,
    fontWeight: '800',
  },

  /* More details toggle */
  moreDetailsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.orangeSoft,
  },
  moreDetailsText: {
    color: theme.colors.orangeDark,
    fontSize: 12.5,
    fontWeight: '800',
  },

  /* Chip grid */
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.elevatedHigh,
  },
  chipActive: { backgroundColor: theme.colors.orange },
  chipText: {
    color: theme.colors.secondary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  chipTextActive: { color: '#FFFFFF', fontWeight: '800' },

  /* Row */
  row: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 4,
  },
  rowField: { flex: 1 },
  switchWrap: {
    minHeight: 50,
    justifyContent: 'center',
    paddingLeft: 4,
  },

  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.orangeSoft,
  },
  mapButtonText: {
    color: theme.colors.orangeDark,
    fontSize: 12.5,
    fontWeight: '800',
  },

  /* Publish button */
  publishButton: {
    minHeight: 54,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  publishButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  disabledButton: { opacity: 0.6 },

  /* Loading + restricted */
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
    padding: 28,
  },
  helper: {
    color: theme.colors.secondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 12,
  },
  restrictedSafe: { flex: 1, backgroundColor: theme.colors.background },
  restrictedContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  restrictedIcon: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: theme.colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  restrictedTitle: {
    color: theme.colors.text,
    fontSize: 21,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  restrictedHelper: {
    color: theme.colors.secondary,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 360,
  },
  restrictedButton: {
    backgroundColor: theme.colors.orange,
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: theme.radius.pill,
    marginTop: 24,
  },
  restrictedButtonText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '900',
  },
});