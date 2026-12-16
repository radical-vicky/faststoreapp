import { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View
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

  if (loading) return <SafeAreaView style={styles.center}><ActivityIndicator color={theme.colors.orange}/></SafeAreaView>;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/profile' as Href)}>
          <Text style={styles.back}>‹  My account</Text>
        </Pressable>
        <Text style={styles.title}>Personal information</Text>
        <Text style={styles.subtitle}>Update the details shown on your Fast Store account.</Text>

        <Pressable onPress={choosePhoto} style={styles.avatarArea}>
          {(asset?.uri || avatar) ? (
            <Image source={{ uri: asset?.uri || avatar }} style={styles.avatar}/>
          ) : (
            <View style={styles.avatarPlaceholder}><Text style={styles.initial}>{name.slice(0,1).toUpperCase() || 'F'}</Text></View>
          )}
          <Text style={styles.photoLink}>Change profile photo</Text>
        </Pressable>

        <Text style={styles.label}>Full name</Text>
        <TextInput value={name} onChangeText={setName} style={styles.input} placeholder="Your full name" placeholderTextColor={theme.colors.muted}/>
        <Text style={styles.label}>Email address</Text>
        <TextInput value={session?.user?.email || ''} editable={false} style={[styles.input,styles.readonly]}/>
        <Text style={styles.hint}>Your sign-in email cannot be changed here.</Text>
        <Text style={styles.label}>Phone number</Text>
        <TextInput value={phone} onChangeText={setPhone} style={styles.input} placeholder="e.g. 07XXXXXXXX" keyboardType="phone-pad" placeholderTextColor={theme.colors.muted}/>

        <Pressable disabled={saving} onPress={save} style={[styles.primary,saving && {opacity:0.6}]}>
          {saving ? <ActivityIndicator color="#fff"/> : <Text style={styles.primaryText}>Save changes</Text>}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:theme.colors.background},
  center:{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:theme.colors.background},
  container:{padding:20,paddingBottom:45,width:'100%',maxWidth:680,alignSelf:'center'},
  back:{fontSize:13,fontWeight:'700',color:theme.colors.secondary,paddingVertical:12},
  title:{fontSize:25,fontWeight:'900',color:theme.colors.text},
  subtitle:{fontSize:12,color:theme.colors.secondary,marginTop:6,marginBottom:20},
  avatarArea:{alignItems:'center',marginVertical:12,marginBottom:25},
  avatar:{width:100,height:100,borderRadius:50,backgroundColor:theme.colors.cream},
  avatarPlaceholder:{width:100,height:100,borderRadius:50,backgroundColor:theme.colors.cream,alignItems:'center',justifyContent:'center'},
  initial:{fontSize:35,fontWeight:'900',color:theme.colors.orangeDark},
  photoLink:{fontSize:12,fontWeight:'800',color:theme.colors.orangeDark,marginTop:10},
  label:{fontSize:12,fontWeight:'800',color:theme.colors.text,marginTop:15,marginBottom:7},
  input:{minHeight:48,borderWidth:1,borderColor:theme.colors.border,borderRadius:7,paddingHorizontal:13,backgroundColor:theme.colors.surface,color:theme.colors.text,fontSize:13},
  readonly:{backgroundColor:theme.colors.cream},
  hint:{fontSize:10,color:theme.colors.secondary,marginTop:5},
  primary:{minHeight:50,backgroundColor:theme.colors.orange,borderRadius:7,alignItems:'center',justifyContent:'center',marginTop:25},
  primaryText:{fontSize:13,fontWeight:'900',color:'#fff'},
});

