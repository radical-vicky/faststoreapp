import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Platform, Pressable, ScrollView,
  StyleSheet, Text, View, RefreshControl
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { theme } from '../../constants/theme';

type Notice = {
  id:string; type:string; title:string; body:string;
  data:Record<string,any>; read_at:string|null; created_at:string;
};

export default function NotificationsScreen() {
  const { session } = useAuth();
  const [items,setItems] = useState<Notice[]>([]);
  const [loading,setLoading] = useState(true);
  const [refreshing,setRefreshing] = useState(false);

  const load = useCallback(async (refresh=false) => {
    if (!session?.user?.id) { setItems([]); setLoading(false); return; }
    if (refresh) setRefreshing(true); else setLoading(true);
    const {data,error} = await supabase.from('notifications')
      .select('id,type,title,body,data,read_at,created_at')
      .eq('user_id',session.user.id)
      .order('created_at',{ascending:false})
      .limit(100);
    if (error) {
      if (Platform.OS === 'web') window.alert(error.message);
      else Alert.alert('Notifications',error.message);
    } else setItems((data || []) as Notice[]);
    setLoading(false);
    setRefreshing(false);
  },[session?.user?.id]);

  useEffect(() => { void load(); },[load]);

  useEffect(() => {
    if (!session?.user?.id) return;
    const channel = supabase.channel(`fast-store-notifications-${session.user.id}`)
      .on('postgres_changes',{
        event:'INSERT',schema:'public',table:'notifications',
        filter:`user_id=eq.${session.user.id}`,
      },() => { void load(true); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  },[session?.user?.id,load]);

  async function markRead(item:Notice) {
    if (item.read_at) return;
    const now = new Date().toISOString();
    const {error} = await supabase.from('notifications')
      .update({read_at:now}).eq('id',item.id).eq('user_id',session?.user?.id);
    if (error) {
      if (Platform.OS === 'web') window.alert(error.message);
      else Alert.alert('Unable to update',error.message);
      return;
    }
    setItems(old=>old.map(x=>x.id===item.id?{...x,read_at:now}:x));
  }

  async function markAllRead() {
    const {error} = await supabase.from('notifications')
      .update({read_at:new Date().toISOString()})
      .eq('user_id',session?.user?.id).is('read_at',null);
    if (error) {
      if (Platform.OS === 'web') window.alert(error.message);
      else Alert.alert('Unable to update',error.message);
    } else void load(true);
  }

  const unread = items.filter(x=>!x.read_at).length;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>load(true)}/>}>
        <Pressable onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)/profile' as Href)}>
          <Text style={styles.back}>‹  My account</Text>
        </Pressable>
        <View style={styles.heading}>
          <View><Text style={styles.title}>Notifications</Text><Text style={styles.subtitle}>{unread} unread updates</Text></View>
          {unread>0 && <Pressable onPress={markAllRead}><Text style={styles.markAll}>Mark all read</Text></Pressable>}
        </View>
        {loading ? <ActivityIndicator color={theme.colors.orange} style={{marginTop:35}}/> :
          items.length===0 ? (
            <View style={styles.empty}><Text style={styles.emptyTitle}>You're all caught up</Text><Text style={styles.muted}>Product reviews, messages and subscription updates will appear here.</Text></View>
          ) : items.map(item=>(
            <Pressable key={item.id} onPress={()=>markRead(item)} style={[styles.card,!item.read_at&&styles.unread]}>
              <View style={styles.row}>
                <Text style={styles.noticeTitle}>{item.title}</Text>
                {!item.read_at&&<View style={styles.dot}/>}
              </View>
              <Text style={styles.body}>{item.body}</Text>
              <Text style={styles.date}>{new Date(item.created_at).toLocaleString()}</Text>
            </Pressable>
          ))
        }
      </ScrollView>
    </SafeAreaView>
  );
}

const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:theme.colors.background},
  container:{padding:20,paddingBottom:45,width:'100%',maxWidth:850,alignSelf:'center'},
  back:{fontSize:13,fontWeight:'700',color:theme.colors.secondary,paddingVertical:12},
  heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:18},
  title:{fontSize:25,fontWeight:'900',color:theme.colors.text},
  subtitle:{fontSize:12,color:theme.colors.secondary,marginTop:5},
  markAll:{fontSize:11,fontWeight:'800',color:theme.colors.orangeDark},
  card:{padding:15,backgroundColor:theme.colors.surface,borderWidth:1,borderColor:theme.colors.border,borderRadius:9,marginBottom:9},
  unread:{borderColor:theme.colors.orange,backgroundColor:'#FFFAF4'},
  row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  noticeTitle:{fontSize:13,fontWeight:'900',color:theme.colors.text,flex:1},
  dot:{width:8,height:8,borderRadius:4,backgroundColor:theme.colors.orange,marginLeft:10},
  body:{fontSize:12,lineHeight:19,color:theme.colors.secondary,marginTop:7},
  date:{fontSize:10,color:theme.colors.muted,marginTop:9},
  empty:{marginTop:25,padding:24,backgroundColor:theme.colors.surface,borderRadius:9,alignItems:'center'},
  emptyTitle:{fontSize:16,fontWeight:'900',color:theme.colors.text,marginBottom:7},
  muted:{fontSize:12,lineHeight:18,color:theme.colors.secondary,textAlign:'center'},
});
