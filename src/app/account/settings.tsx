import { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Platform, Pressable, ScrollView,
  StyleSheet, Switch, Text, TextInput, View
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/auth-context';
import { theme } from '../../constants/theme';

const PREF_KEY='fast-store-preferences-v1';
function notify(title:string,body:string) {
  if (Platform.OS==='web') window.alert(`${title}\n\n${body}`);
  else Alert.alert(title,body);
}

export default function SettingsScreen() {
  const {session}=useAuth();
  const [updates,setUpdates]=useState(true);
  const [messageAlerts,setMessageAlerts]=useState(true);
  const [password,setPassword]=useState('');
  const [confirm,setConfirm]=useState('');
  const [saving,setSaving]=useState(false);
  const [loading,setLoading]=useState(true);

  useEffect(()=>{
    let alive=true;
    AsyncStorage.getItem(PREF_KEY).then(raw=>{
      if (!alive) return;
      if (raw) {
        try {
          const p=JSON.parse(raw);
          setUpdates(p.updates!==false);
          setMessageAlerts(p.messageAlerts!==false);
        } catch {}
      }
      setLoading(false);
    }).catch(()=>setLoading(false));
    return ()=>{alive=false;};
  },[]);

  async function savePreferences(nextUpdates=updates,nextMessages=messageAlerts) {
    setUpdates(nextUpdates);
    setMessageAlerts(nextMessages);
    try {
      await AsyncStorage.setItem(PREF_KEY,JSON.stringify({
        updates:nextUpdates,messageAlerts:nextMessages
      }));
    } catch (error:any) {
      notify('Settings not saved',error.message||'Please try again.');
    }
  }

  async function changePassword() {
    if (!session?.user) return;
    if (password.length<8) { notify('Password too short','Use at least 8 characters.'); return; }
    if (password!==confirm) { notify('Passwords do not match','Enter the same new password twice.'); return; }
    setSaving(true);
    const {error}=await supabase.auth.updateUser({password});
    setSaving(false);
    if (error) notify('Unable to change password',error.message);
    else {
      setPassword(''); setConfirm('');
      notify('Password updated','Your sign-in password has been changed.');
    }
  }

  if (loading) return <SafeAreaView style={styles.center}><ActivityIndicator color={theme.colors.orange}/></SafeAreaView>;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)/profile' as Href)}>
          <Text style={styles.back}>‹  My account</Text>
        </Pressable>
        <Text style={styles.title}>Settings</Text>
        <Text style={styles.subtitle}>Manage your account security and app preferences.</Text>

        <Text style={styles.section}>Notifications on this device</Text>
        <View style={styles.row}>
          <View style={styles.copy}><Text style={styles.label}>Account updates</Text><Text style={styles.hint}>Product reviews and subscription updates</Text></View>
          <Switch value={updates} onValueChange={v=>savePreferences(v,messageAlerts)} trackColor={{true:theme.colors.orange}}/>
        </View>
        <View style={styles.row}>
          <View style={styles.copy}><Text style={styles.label}>Message alerts</Text><Text style={styles.hint}>Alerts when buyers or sellers message you</Text></View>
          <Switch value={messageAlerts} onValueChange={v=>savePreferences(updates,v)} trackColor={{true:theme.colors.orange}}/>
        </View>
        <Text style={styles.note}>These preferences are stored on this device. Your notification history remains available in Notifications.</Text>

        <Text style={styles.section}>Change password</Text>
        <Text style={styles.label}>New password</Text>
        <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" style={styles.input} placeholder="At least 8 characters" placeholderTextColor={theme.colors.muted}/>
        <Text style={styles.label}>Confirm new password</Text>
        <TextInput value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" style={styles.input} placeholder="Enter password again" placeholderTextColor={theme.colors.muted}/>
        <Pressable disabled={saving} onPress={changePassword} style={[styles.primary,saving&&{opacity:0.6}]}>
          {saving?<ActivityIndicator color="#fff"/>:<Text style={styles.primaryText}>Update password</Text>}
        </Pressable>
        <Text style={styles.securityNote}>Your password is updated securely through Supabase Authentication. Fast Store does not store your password in the profile table.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:theme.colors.background},
  center:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:theme.colors.background},
  container:{padding:20,paddingBottom:45,width:'100%',maxWidth:680,alignSelf:'center'},
  back:{fontSize:13,fontWeight:'700',color:theme.colors.secondary,paddingVertical:12},
  title:{fontSize:25,fontWeight:'900',color:theme.colors.text},
  subtitle:{fontSize:12,color:theme.colors.secondary,marginTop:6,marginBottom:20},
  section:{fontSize:15,fontWeight:'900',color:theme.colors.text,marginTop:24,marginBottom:12},
  row:{flexDirection:'row',alignItems:'center',paddingVertical:13,borderBottomWidth:1,borderBottomColor:theme.colors.border},
  copy:{flex:1,paddingRight:10},
  label:{fontSize:12,fontWeight:'800',color:theme.colors.text,marginBottom:7},
  hint:{fontSize:11,color:theme.colors.secondary,lineHeight:17},
  note:{fontSize:10,color:theme.colors.secondary,lineHeight:16,marginTop:10},
  input:{minHeight:48,borderWidth:1,borderColor:theme.colors.border,borderRadius:7,paddingHorizontal:13,backgroundColor:theme.colors.surface,color:theme.colors.text,marginBottom:13},
  primary:{minHeight:50,backgroundColor:theme.colors.orange,borderRadius:7,alignItems:'center',justifyContent:'center',marginTop:8},
  primaryText:{fontSize:13,fontWeight:'900',color:'#fff'},
  securityNote:{fontSize:10,color:theme.colors.secondary,lineHeight:16,marginTop:12},
});
