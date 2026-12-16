import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Platform, Pressable, ScrollView,
  StyleSheet, Text, View, RefreshControl
} from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { theme } from '../../constants/theme';

type Status = 'active' | 'pending' | 'rejected' | 'draft' | 'sold' | 'archived';
type Product = {
  id: string;
  title: string;
  price: number;
  currency: string;
  quantity: number;
  status: Status;
  rejection_reason: string | null;
  town: string;
  county: string;
  created_at: string;
  listing_media: { id: string; media_url: string; media_type: string; sort_order: number }[];
};

const filters: { label: string; value: Status | 'all' }[] = [
  { label: 'All', value: 'all' },
  { label: 'Active', value: 'active' },
  { label: 'Pending', value: 'pending' },
  { label: 'Rejected', value: 'rejected' },
  { label: 'Drafts', value: 'draft' },
  { label: 'Sold', value: 'sold' },
  { label: 'Archived', value: 'archived' },
];

const statusLabel: Record<Status, string> = {
  active: 'Published',
  pending: 'Under review',
  rejected: 'Rejected',
  draft: 'Draft',
  sold: 'Sold',
  archived: 'Archived',
};

function notify(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n\n${message}`);
  else Alert.alert(title, message);
}

export default function SellerProductsScreen() {
  const { session } = useAuth();
  const [items, setItems] = useState<Product[]>([]);
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (!session?.user?.id) {
      setItems([]);
      setLoading(false);
      return;
    }
    if (refresh) setRefreshing(true);
    else setLoading(true);

    const { data, error } = await supabase
      .from('listings')
      .select(`
        id,title,price,currency,quantity,status,rejection_reason,
        town,county,created_at,
        listing_media(id,media_url,media_type,sort_order)
      `)
      .eq('seller_id', session.user.id)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('My Products load failed:', error);
      notify('Unable to load products', error.message);
    } else {
      setItems((data || []).map((item: any) => ({
        ...item,
        listing_media: [...(item.listing_media || [])].sort(
          (a: any, b: any) => a.sort_order - b.sort_order
        ),
      })));
    }
    setLoading(false);
    setRefreshing(false);
  }, [session?.user?.id]);

  useEffect(() => { load(); }, [load]);

  const perform = async (item: Product, action: string) => {
    const messages: Record<string, string> = {
      archive: 'Remove this published product from public sale?',
      sold: 'Mark this product as sold?',
      delete: 'Permanently remove this product? Existing order history will be preserved. Removal is blocked while an order is pending or accepted.',
      resubmit: 'Send this corrected product for admin review?',
    };

    const execute = async () => {
      setBusyId(item.id);
      const { data, error } = await supabase.rpc('manage_fast_store_listing', {
        p_listing_id: item.id,
        p_action: action,
        p_changes: {},
      });
      setBusyId(null);

      if (error) {
        notify('Action unsuccessful', error.message);
        return;
      }
      notify('Product updated', action === 'delete'
        ? 'The listing has been removed. Existing order history has been preserved.'
        : `Product status: ${data?.status || 'updated'}.`);
      await load(true);
    };

    if (Platform.OS === 'web') {
      if (window.confirm(messages[action] || 'Continue?')) await execute();
    } else {
      Alert.alert('Confirm action', messages[action] || 'Continue?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', onPress: () => { void execute(); } },
      ]);
    }
  };

  const visible = filter === 'all'
    ? items
    : items.filter(item => item.status === filter);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={theme.colors.orange} size="large" />
        <Text style={styles.muted}>Loading your products...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />
        }
      >
        <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile')}>
          <Text style={styles.back}>‹  My account</Text>
        </Pressable>
        <Text style={styles.title}>My Products</Text>
        <Text style={styles.subtitle}>Manage your listings and track their approval status.</Text>

        <View style={styles.summary}>
          {(['active','pending','rejected'] as Status[]).map(status => (
            <Pressable key={status} style={styles.summaryItem} onPress={() => setFilter(status)}>
              <Text style={styles.summaryNumber}>{items.filter(x => x.status === status).length}</Text>
              <Text style={styles.summaryLabel}>{statusLabel[status]}</Text>
            </Pressable>
          ))}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {filters.map(f => (
            <Pressable key={f.value} onPress={() => setFilter(f.value)}
              style={[styles.filter, filter === f.value && styles.filterActive]}>
              <Text style={[styles.filterText, filter === f.value && styles.filterTextActive]}>{f.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {visible.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No products here yet</Text>
            <Text style={styles.muted}>Products you create will appear here with their current status.</Text>
            <Pressable style={styles.primary} onPress={() => router.push('/(tabs)/sell' as Href)}>
              <Text style={styles.primaryText}>Add a product</Text>
            </Pressable>
          </View>
        ) : visible.map(item => {
          const first = item.listing_media?.[0];
          return (
            <View key={item.id} style={styles.card}>
              <View style={styles.productRow}>
                {first ? (
                  <Image source={{ uri: first.media_url }} style={styles.image} contentFit="cover" />
                ) : (
                  <View style={[styles.image, styles.noImage]}><Text style={styles.muted}>No image</Text></View>
                )}
                <View style={styles.productDetails}>
                  <Text style={styles.productTitle} numberOfLines={2}>{item.title}</Text>
                  <Text style={styles.price}>{item.currency} {Number(item.price).toLocaleString('en-KE')}</Text>
                  <Text style={styles.meta}>{item.quantity} available · {item.town}, {item.county}</Text>
                  <Text style={styles.status}>{statusLabel[item.status]}</Text>
                </View>
              </View>

              {item.status === 'rejected' && !!item.rejection_reason && (
                <View style={styles.rejection}>
                  <Text style={styles.rejectionTitle}>Admin feedback</Text>
                  <Text style={styles.rejectionText}>{item.rejection_reason}</Text>
                </View>
              )}

              <View style={styles.actions}>
                {['draft','pending','active','rejected'].includes(item.status) && (
                  <Pressable style={styles.action} onPress={() => router.push(`/seller/products/${item.id}` as Href)}>
                    <Text style={styles.actionText}>Edit</Text>
                  </Pressable>
                )}
                {item.status === 'active' && (
                  <>
                    <Pressable style={styles.action} disabled={busyId === item.id} onPress={() => perform(item,'sold')}>
                      <Text style={styles.actionText}>Mark sold</Text>
                    </Pressable>
                    <Pressable style={styles.action} disabled={busyId === item.id} onPress={() => perform(item,'archive')}>
                      <Text style={styles.actionText}>Archive</Text>
                    </Pressable>
                  </>
                )}
                {item.status === 'rejected' && (
                  <Pressable style={styles.action} disabled={busyId === item.id} onPress={() => perform(item,'resubmit')}>
                    <Text style={styles.actionText}>Resubmit</Text>
                  </Pressable>
                )}
                {['draft','pending','sold','archived'].includes(item.status) && (
                  <Pressable style={styles.deleteAction} disabled={busyId === item.id} onPress={() => perform(item,'delete')}>
                    <Text style={styles.deleteText}>Delete</Text>
                  </Pressable>
                )}
                {busyId === item.id && <ActivityIndicator color={theme.colors.orange} />}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:theme.colors.background},
  center:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:theme.colors.background},
  container:{padding:18,paddingBottom:45,width:'100%',maxWidth:900,alignSelf:'center'},
  back:{color:theme.colors.secondary,fontSize:13,fontWeight:'700',paddingVertical:12},
  title:{fontSize:25,fontWeight:'900',color:theme.colors.text},
  subtitle:{fontSize:12,lineHeight:19,color:theme.colors.secondary,marginTop:6,marginBottom:18},
  summary:{flexDirection:'row',backgroundColor:theme.colors.surface,borderWidth:1,borderColor:theme.colors.border,borderRadius:10,padding:15,marginBottom:18},
  summaryItem:{flex:1,alignItems:'center'},
  summaryNumber:{fontSize:20,fontWeight:'900',color:theme.colors.text},
  summaryLabel:{fontSize:10,color:theme.colors.secondary,marginTop:4},
  filters:{gap:8,paddingBottom:15},
  filter:{paddingHorizontal:13,paddingVertical:9,borderRadius:7,borderWidth:1,borderColor:theme.colors.border,backgroundColor:theme.colors.surface},
  filterActive:{backgroundColor:theme.colors.orange,borderColor:theme.colors.orange},
  filterText:{fontSize:11,fontWeight:'700',color:theme.colors.secondary},
  filterTextActive:{color:'#FFFFFF'},
  card:{backgroundColor:theme.colors.surface,borderWidth:1,borderColor:theme.colors.border,borderRadius:10,padding:13,marginBottom:12},
  productRow:{flexDirection:'row',gap:12},
  image:{width:100,height:100,borderRadius:7,backgroundColor:theme.colors.cream},
  noImage:{alignItems:'center',justifyContent:'center'},
  productDetails:{flex:1,justifyContent:'center'},
  productTitle:{fontSize:14,fontWeight:'800',color:theme.colors.text},
  price:{fontSize:15,fontWeight:'900',color:theme.colors.orange,marginTop:6},
  meta:{fontSize:10,color:theme.colors.secondary,marginTop:5},
  status:{fontSize:10,fontWeight:'900',color:theme.colors.green,marginTop:7},
  rejection:{backgroundColor:'#FFF1E8',padding:11,borderRadius:7,marginTop:12},
  rejectionTitle:{fontSize:11,fontWeight:'900',color:theme.colors.orangeDark},
  rejectionText:{fontSize:11,lineHeight:17,color:theme.colors.text,marginTop:4},
  actions:{flexDirection:'row',flexWrap:'wrap',gap:8,borderTopWidth:1,borderTopColor:theme.colors.border,marginTop:13,paddingTop:12,alignItems:'center'},
  action:{paddingHorizontal:13,paddingVertical:9,borderRadius:6,backgroundColor:theme.colors.cream},
  actionText:{fontSize:11,fontWeight:'800',color:theme.colors.orangeDark},
  deleteAction:{paddingHorizontal:12,paddingVertical:9},
  deleteText:{fontSize:11,fontWeight:'800',color:theme.colors.danger},
  empty:{backgroundColor:theme.colors.surface,borderWidth:1,borderColor:theme.colors.border,padding:22,borderRadius:10,alignItems:'center',marginTop:10},
  emptyTitle:{fontSize:16,fontWeight:'900',color:theme.colors.text,marginBottom:7},
  muted:{fontSize:12,color:theme.colors.secondary,textAlign:'center',lineHeight:18},
  primary:{backgroundColor:theme.colors.orange,paddingHorizontal:20,paddingVertical:13,borderRadius:7,marginTop:17},
  primaryText:{color:'#FFFFFF',fontSize:12,fontWeight:'900'},
});
