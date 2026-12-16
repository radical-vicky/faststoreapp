import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View, RefreshControl
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { useAuth } from '../../lib/auth-context';
import { supabase } from '../../lib/supabase';
import { theme } from '../../constants/theme';

type Request={id:string;subject:string;message:string;status:string;admin_response:string|null;created_at:string};
function notify(title:string,body:string) {
  if (Platform.OS==='web') window.alert(`${title}\n\n${body}`);
  else Alert.alert(title,body);
}

export default function HelpSupportScreen() {
  const {session}=useAuth();
  const [subject,setSubject]=useState('');
  const [message,setMessage]=useState('');
  const [items,setItems]=useState<Request[]>([]);
  const [loading,setLoading]=useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [sending,setSending]=useState(false);

  const load=useCallback(async(refresh=false)=>{
    if (!session?.user?.id) {setLoading(false);return;}
    if(refresh)setRefreshing(true);else setLoading(true);
    const {data,error}=await supabase.from('support_requests')
      .select('id,subject,message,status,admin_response,created_at')
      .eq('user_id',session.user.id).order('created_at',{ascending:false});
    if(error)notify('Unable to load requests',error.message);
    else setItems((data||[]) as Request[]);
    setLoading(false);setRefreshing(false);
  },[session?.user?.id]);

  useEffect(()=>{void load();},[load]);

  async function submit() {
    if(subject.trim().length<3){notify('Subject required','Enter a subject of at least 3 characters.');return;}
    if(message.trim().length<10){notify('More details needed','Describe your issue in at least 10 characters.');return;}
    if(!session?.user?.id)return;
    setSending(true);
    const {error}=await supabase.from('support_requests').insert({
      user_id:session.user.id,subject:subject.trim(),message:message.trim()
    });
    setSending(false);
    if(error){notify('Unable to submit request',error.message);return;}
    setSubject('');setMessage('');
    notify('Request submitted','Your support request has been received.');
    await load(true);
  }

  const statusLabel=(s:string)=>s==='in_progress'?'In progress':s==='resolved'?'Resolved':s==='closed'?'Closed':'Open';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={()=>load(true)}/>}>
        <Pressable onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)/profile' as Href)}>
          <Text style={styles.back}>‹  My account</Text>
        </Pressable>
        <Text style={styles.title}>Help and support</Text>
        <Text style={styles.subtitle}>Send a question or report a problem with your Fast Store account.</Text>

        <View style={styles.form}>
          <Text style={styles.label}>Subject</Text>
          <TextInput value={subject} onChangeText={setSubject} style={styles.input} placeholder="What do you need help with?" placeholderTextColor={theme.colors.muted}/>
          <Text style={styles.label}>How can we help?</Text>
          <TextInput value={message} onChangeText={setMessage} multiline textAlignVertical="top" style={[styles.input,styles.multiline]} placeholder="Describe the issue. Do not include your password or payment PIN." placeholderTextColor={theme.colors.muted}/>
          <Pressable disabled={sending} onPress={submit} style={[styles.primary,sending&&{opacity:0.6}]}>
            {sending?<ActivityIndicator color="#fff"/>:<Text style={styles.primaryText}>Submit support request</Text>}
          </Pressable>
        </View>

        <Text style={styles.section}>Your support requests</Text>
        {loading?<ActivityIndicator color={theme.colors.orange}/>:
          items.length===0?<Text style={styles.empty}>You have not submitted any support requests.</Text>:
          items.map(item=>(
            <View key={item.id} style={styles.card}>
              <View style={styles.statusRow}>
                <Text style={styles.subject}>{item.subject}</Text>
                <Text style={styles.status}>{statusLabel(item.status)}</Text>
              </View>
              <Text style={styles.body}>{item.message}</Text>
              {!!item.admin_response&&<View style={styles.response}><Text style={styles.responseTitle}>Fast Store response</Text><Text style={styles.body}>{item.admin_response}</Text></View>}
              <Text style={styles.date}>{new Date(item.created_at).toLocaleString()}</Text>
            </View>
          ))
        }
      </ScrollView>
    </SafeAreaView>
  );
}

const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:theme.colors.background},
  container:{padding:20,paddingBottom:45,width:'100%',maxWidth:760,alignSelf:'center'},
  back:{fontSize:13,fontWeight:'700',color:theme.colors.secondary,paddingVertical:12},
  title:{fontSize:25,fontWeight:'900',color:theme.colors.text},
  subtitle:{fontSize:12,lineHeight:18,color:theme.colors.secondary,marginTop:6,marginBottom:18},
  form:{backgroundColor:theme.colors.surface,borderWidth:1,borderColor:theme.colors.border,borderRadius:9,padding:15},
  label:{fontSize:12,fontWeight:'800',color:theme.colors.text,marginBottom:7,marginTop:8},
  input:{minHeight:46,borderWidth:1,borderColor:theme.colors.border,borderRadius:7,paddingHorizontal:12,color:theme.colors.text,backgroundColor:theme.colors.background,fontSize:12},
  multiline:{minHeight:120,paddingTop:12},
  primary:{minHeight:48,backgroundColor:theme.colors.orange,borderRadius:7,alignItems:'center',justifyContent:'center',marginTop:15},
  primaryText:{fontSize:12,fontWeight:'900',color:'#fff'},
  section:{fontSize:15,fontWeight:'900',color:theme.colors.text,marginTop:25,marginBottom:12},
  empty:{fontSize:12,color:theme.colors.secondary,padding:15},
  card:{backgroundColor:theme.colors.surface,borderWidth:1,borderColor:theme.colors.border,borderRadius:8,padding:14,marginBottom:9},
  statusRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10},
  subject:{fontSize:13,fontWeight:'900',color:theme.colors.text,flex:1},
  status:{fontSize:10,fontWeight:'900',color:theme.colors.green},
  body:{fontSize:11,lineHeight:18,color:theme.colors.secondary,marginTop:8},
  response:{marginTop:12,padding:10,backgroundColor:theme.colors.cream,borderRadius:6},
  responseTitle:{fontSize:10,fontWeight:'900',color:theme.colors.orangeDark},
  date:{fontSize:9,color:theme.colors.muted,marginTop:10},
});
